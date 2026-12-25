/**
 *  OSM
 *  Copyright (C) 2026  Open Sound Meter contributors

 *  This program is free software: you can redistribute it and/or modify
 *  it under the terms of the GNU General Public License as published by
 *  the Free Software Foundation, either version 3 of the License, or
 *  (at your option) any later version.

 *  This program is distributed in the hope that it will be useful,
 *  but WITHOUT ANY WARRANTY; without even the implied warranty of
 *  MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 *  GNU General Public License for more details.

 *  You should have received a copy of the GNU General Public License
 *  along with this program.  If not, see <http://www.gnu.org/licenses/>.
 */
#include "control/webpage.h"

#include <QCoreApplication>
#include <QDesktopServices>
#include <QDir>
#include <QFileInfo>
#include <QPointer>
#include <QQuickWindow>
#include <QUrl>

#include "common/workingfolder.h"

#ifdef USE_WEBVIEW2
#include <windows.h>
#include <wrl.h>
#include <WebView2.h>
#endif

namespace control {

#ifdef USE_WEBVIEW2
using Microsoft::WRL::Callback;
using Microsoft::WRL::ComPtr;

struct WebPage::Browser {
    QPointer<WebPage> page;             //!< null as soon as nobody is interested any more
    HWND window = nullptr;
    ComPtr<ICoreWebView2Controller> controller;
    ComPtr<ICoreWebView2> view;
    RECT bounds {};
    bool visible = false;
    bool wantsFocus = false;

    ~Browser()
    {
        if (controller) {
            controller->Close();
        }
    }
};

static QString take(LPWSTR text)
{
    auto result = QString::fromWCharArray(text);
    CoTaskMemFree(text);
    return result;
}
#else
struct WebPage::Browser {};
#endif

WebPage::WebPage(QQuickItem *parent) : QQuickItem(parent)
{
    // not at the window: the overlay for popups takes the mouse events before that
    QCoreApplication::instance()->installEventFilter(this);
}

WebPage::~WebPage()
{
#ifdef USE_WEBVIEW2
    if (m_browser) {
        m_browser->page = nullptr;
    }
#endif
}

bool WebPage::isAvailable()
{
#ifdef USE_WEBVIEW2
    LPWSTR version = nullptr;
    auto found = SUCCEEDED(GetAvailableCoreWebView2BrowserVersionString(nullptr, &version)) && version;
    CoTaskMemFree(version);
    return found;
#else
    return false;
#endif
}

QString WebPage::url() const
{
    return m_url;
}

QString WebPage::error() const
{
    return m_error;
}

void WebPage::setError(const QString &error)
{
    if (error != m_error) {
        m_error = error;
        emit errorChanged();
    }
}

void WebPage::setUrl(const QString &url)
{
    if (url == m_url) {
        return;
    }
    m_url = url;
    emit urlChanged();
#ifdef USE_WEBVIEW2
    if (m_url.isEmpty()) {
        if (m_browser) {
            m_browser->page = nullptr;
        }
        m_browser.reset();
        setError({});
    } else if (m_browser && m_browser->view) {
        m_browser->view->Navigate(reinterpret_cast<LPCWSTR>(m_url.utf16()));
    }
#endif
    updatePosition();
}

void WebPage::reload()
{
#ifdef USE_WEBVIEW2
    if (m_browser && m_browser->view) {
        // back to the chat, even if the page has gone somewhere else
        m_browser->view->Navigate(reinterpret_cast<LPCWSTR>(m_url.utf16()));
        return;
    }
    if (m_browser) {
        m_browser->page = nullptr;
    }
    m_browser.reset();
    setError({});
    updatePosition();
#endif
}

void WebPage::focusPage()
{
#ifdef USE_WEBVIEW2
    if (!m_browser) {
        return;
    }
    if (m_browser->controller && m_browser->visible) {
        m_browser->controller->MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC);
    } else {
        m_browser->wantsFocus = true;
    }
#endif
}

void WebPage::itemChange(ItemChange change, const ItemChangeData &value)
{
    if (change == ItemSceneChange) {
        disconnect(m_frameConnection);
        if (value.window) {
            // once per frame in the GUI thread, so the page follows every change of the layout
            m_frameConnection = connect(value.window, &QQuickWindow::afterAnimating, this, &WebPage::updatePosition);
        }
    }
    QQuickItem::itemChange(change, value);
    if (change == ItemVisibleHasChanged) {
        updatePosition();
    }
}

bool WebPage::eventFilter(QObject *object, QEvent *event)
{
#ifdef USE_WEBVIEW2
    if (object == window() && m_browser && m_browser->controller) {
        if (event->type() == QEvent::MouseButtonPress && GetFocus() != m_browser->window) {
            // the user clicked into OSM: without this the keys would still go to the page
            SetFocus(m_browser->window);
        } else if (event->type() == QEvent::Move) {
            m_browser->controller->NotifyParentWindowPositionChanged();
        }
    }
#endif
    return QQuickItem::eventFilter(object, event);
}

void WebPage::updatePosition()
{
#ifdef USE_WEBVIEW2
    auto shown = isVisible() && window() && window()->isVisible() && !m_url.isEmpty();
    if (!m_browser) {
        if (shown && m_error.isEmpty()) {
            create();
        }
        return;
    }
    if (!m_browser->controller) {
        return;
    }
    if (shown) {
        auto scale = window()->devicePixelRatio();
        auto rect  = mapRectToScene(QRectF(0, 0, width(), height()));
        RECT bounds {qRound(rect.left() * scale), qRound(rect.top() * scale),
                     qRound(rect.right() * scale), qRound(rect.bottom() * scale)};
        if (!EqualRect(&bounds, &m_browser->bounds)) {
            m_browser->bounds = bounds;
            m_browser->controller->put_Bounds(bounds);
        }
    }
    if (shown != m_browser->visible) {
        m_browser->visible = shown;
        m_browser->controller->put_IsVisible(shown);
        if (!shown) {
            SetFocus(m_browser->window);
        } else if (m_browser->wantsFocus) {
            m_browser->wantsFocus = false;
            focusPage();
        }
    }
#endif
}

void WebPage::create()
{
#ifdef USE_WEBVIEW2
    auto browser = std::make_shared<Browser>();
    browser->page   = this;
    browser->window = reinterpret_cast<HWND>(window()->winId());
    m_browser = browser;

    auto failed = [browser](HRESULT result) {
        if (browser->page) {
            browser->page->setError(tr("The browser component of Windows does not start (%1).")
                                    .arg(static_cast<quint32>(result), 8, 16, QChar('0')));
        }
        return S_OK;
    };
    // keeps the login
    auto folder = QDir::toNativeSeparators(QFileInfo(workingfolder::controlFilePath()).absolutePath() + "/browser");

    auto result = CreateCoreWebView2EnvironmentWithOptions(nullptr, reinterpret_cast<LPCWSTR>(folder.utf16()), nullptr,
        Callback<ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler>(
            [browser, failed](HRESULT result, ICoreWebView2Environment *environment) -> HRESULT {
        if (FAILED(result) || !browser->page) {
            return failed(result);
        }
        return environment->CreateCoreWebView2Controller(browser->window,
            Callback<ICoreWebView2CreateCoreWebView2ControllerCompletedHandler>(
                [browser, failed](HRESULT result, ICoreWebView2Controller *controller) -> HRESULT {
            if (FAILED(result) || !browser->page) {
                if (controller) {
                    controller->Close();
                }
                return failed(result);
            }
            browser->controller = controller;
            controller->get_CoreWebView2(&browser->view);
            controller->put_IsVisible(FALSE);

            // the callbacks belong to the browser, so they must not keep it alive
            std::weak_ptr<Browser> weak = browser;
            EventRegistrationToken token;
            ComPtr<ICoreWebView2Settings> settings;
            browser->view->get_Settings(&settings);
            settings->put_AreDevToolsEnabled(FALSE);
            settings->put_IsStatusBarEnabled(FALSE);
            ComPtr<ICoreWebView2Settings3> settings3;
            if (SUCCEEDED(settings.As(&settings3))) {
                // print, find, downloads and so on. Copy and paste stay
                settings3->put_AreBrowserAcceleratorKeysEnabled(FALSE);
            }

            controller->add_AcceleratorKeyPressed(Callback<ICoreWebView2AcceleratorKeyPressedEventHandler>(
                [weak](ICoreWebView2Controller *, ICoreWebView2AcceleratorKeyPressedEventArgs *args) -> HRESULT {
                COREWEBVIEW2_KEY_EVENT_KIND kind;
                UINT key = 0;
                args->get_KeyEventKind(&kind);
                args->get_VirtualKey(&key);
                auto browser = weak.lock();
                if (browser && browser->page && kind == COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN && key == 'J'
                        && GetKeyState(VK_CONTROL) < 0) {
                    args->put_Handled(TRUE);
                    // not from inside of the browser's own call
                    QMetaObject::invokeMethod(browser->page, "togglePressed", Qt::QueuedConnection);
                }
                return S_OK;
            }).Get(), &token);

            browser->view->add_NewWindowRequested(Callback<ICoreWebView2NewWindowRequestedEventHandler>(
                [](ICoreWebView2 *, ICoreWebView2NewWindowRequestedEventArgs *args) -> HRESULT {
                LPWSTR uri = nullptr;
                args->get_Uri(&uri);
                args->put_Handled(TRUE);
                QUrl url(take(uri));
                if (url.scheme() == "https" || url.scheme() == "http") {
                    QDesktopServices::openUrl(url);
                }
                return S_OK;
            }).Get(), &token);

            browser->view->Navigate(reinterpret_cast<LPCWSTR>(browser->page->m_url.utf16()));
            browser->page->updatePosition();
            return S_OK;
        }).Get());
    }).Get());

    if (FAILED(result)) {
        failed(result);
    }
#endif
}

} // namespace control
