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
#ifndef CONTROL_WEBPAGE_H
#define CONTROL_WEBPAGE_H

#include <memory>

#include <QQuickItem>

namespace control {

/**
 * Shows a web page with the browser component of Windows (WebView2).
 *
 * The page is a window of its own, which lies above everything drawn by QML at this place. So the item has to be
 * hidden while a dialog or a list is open there. Built without the WebView2 SDK, "available" is false.
 */
class WebPage : public QQuickItem
{
    Q_OBJECT

    //! an empty address closes the page
    Q_PROPERTY(QString url READ url WRITE setUrl NOTIFY urlChanged)
    Q_PROPERTY(QString error READ error NOTIFY errorChanged)

public:
    explicit WebPage(QQuickItem *parent = nullptr);
    ~WebPage() override;

    static bool isAvailable();

    QString url() const;
    void setUrl(const QString &url);
    QString error() const;

    Q_INVOKABLE void reload();
    //! the keyboard goes to the page
    Q_INVOKABLE void focusPage();

    bool eventFilter(QObject *object, QEvent *event) override;

signals:
    void urlChanged();
    void errorChanged();
    //! Ctrl+J was pressed in the page. OSM itself does not get the keys which are pressed there
    void togglePressed();

protected:
    void itemChange(ItemChange change, const ItemChangeData &value) override;

private:
    struct Browser;

    void create();
    void updatePosition();
    void setError(const QString &error);

    QString m_url, m_error;
    QMetaObject::Connection m_frameConnection;
    std::shared_ptr<Browser> m_browser;     //!< shared with callbacks, which may come after the end of this item
};

} // namespace control

#endif // CONTROL_WEBPAGE_H
