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
#include "control/chat.h"

#include <QCoreApplication>
#include <QDir>
#include <QFileInfo>
#include <QJsonDocument>
#include <QProcessEnvironment>
#include <QRegularExpression>
#include <QStandardPaths>
#include <QTextBlock>
#include <QTextCursor>
#include <QTextDocument>
#include <QTextTable>

#include "common/settings.h"
#include "common/workingfolder.h"
#include "control/webpage.h"

#ifdef Q_OS_WIN
#include <windows.h>
#endif

namespace control {

int ChatItems::rowCount(const QModelIndex &parent) const
{
    return parent.isValid() ? 0 : m_items.size();
}

QVariant ChatItems::data(const QModelIndex &index, int role) const
{
    if (!index.isValid() || index.row() >= m_items.size()) {
        return {};
    }
    auto &item = m_items[index.row()];
    return role == RoleRole ? item.role : role == TextRole ? item.text : QVariant();
}

QHash<int, QByteArray> ChatItems::roleNames() const
{
    return {{RoleRole, "role"}, {TextRole, "text"}};
}

void ChatItems::clear()
{
    beginResetModel();
    m_items.clear();
    m_streamRow = -1;
    endResetModel();
}

void ChatItems::append(const QJsonArray &items)
{
    for (const auto &value : items) {
        auto object = value.toObject();
        Item item {object["role"].toString(), object["text"].toString()};
        if (item.role == "claude" && m_streamRow >= 0) {
            setText(m_streamRow, item.text);
            endStream();
        } else if (item.role == "tool" && !m_items.isEmpty() && m_items.last().role == "tool") {
            setText(m_items.size() - 1, m_items.last().text + "\n" + item.text);
        } else {
            add(item);
        }
    }
}

void ChatItems::setStreamed(const QString &text)
{
    if (m_streamRow < 0) {
        add({"claude", text});
        m_streamRow = m_items.size() - 1;
    } else {
        setText(m_streamRow, text);
    }
}

void ChatItems::endStream()
{
    m_streamRow = -1;
}

void ChatItems::add(const Item &item)
{
    if (m_items.size() >= MAX_ROWS) {
        beginRemoveRows({}, 0, 0);
        m_items.removeFirst();
        m_streamRow = qMax(-1, m_streamRow - 1);
        endRemoveRows();
    }
    beginInsertRows({}, m_items.size(), m_items.size());
    m_items.append(item);
    endInsertRows();
}

void ChatItems::setText(int row, const QString &text)
{
    m_items[row].text = text;
    emit dataChanged(index(row), index(row), {TextRole});
}

Chat::Chat(Settings *settings, QObject *parent) : QObject(parent), m_settings(settings)
{
    m_chatId = m_settings->value("chatId").toString();
    connect(&m_process, &QProcess::readyReadStandardOutput, this, &Chat::onReadyRead);
    connect(&m_process, &QProcess::errorOccurred, this, [this](QProcess::ProcessError error) {
        if (error == QProcess::FailedToStart) {
            onEnded(m_process.errorString());
        }
    });
    connect(&m_process, QOverload<int, QProcess::ExitStatus>::of(&QProcess::finished), this, [this]() {
        onEnded(QString::fromUtf8(m_process.readAllStandardError()).right(1000).trimmed());
    });
    connect(&m_liveTimer, &QTimer::timeout, this, &Chat::updateLiveUrl);
    m_liveTimer.start(2000);
    if (isVisible()) {
        refreshChats();
        updateLiveUrl();
    }
}

Chat::~Chat()
{
    m_process.disconnect(this);
    if (m_process.state() != QProcess::NotRunning) {
        // the program ends Claude first, so that the chat is saved completely
        m_process.closeWriteChannel();
        if (!m_process.waitForFinished(5000)) {
            m_process.kill();
            m_process.waitForFinished(1000);
        }
    }
}

bool Chat::isVisible() const
{
    return m_settings->value("chatVisible", false).toBool();
}

void Chat::setVisible(bool visible)
{
    if (visible == isVisible()) {
        return;
    }
    m_settings->setValue("chatVisible", visible);
    emit visibleChanged();
    if (visible) {
        refreshChats();
        updateLiveUrl();
    }
}

int Chat::width() const
{
    return m_settings->value("chatWidth", 380).toInt();
}

void Chat::setWidth(int width)
{
    if (width != this->width()) {
        m_settings->setValue("chatWidth", width);
        emit widthChanged();
    }
}

QAbstractItemModel *Chat::items()
{
    return &m_items;
}

QVariantList Chat::chats() const
{
    return m_chats;
}

QString Chat::chatId() const
{
    return m_chatId;
}

bool Chat::isBusy() const
{
    return m_busy;
}

QString Chat::statusText() const
{
    return m_statusText;
}

QVariantMap Chat::question() const
{
    return m_questions.isEmpty() ? QVariantMap() : m_questions.first().toMap();
}

QString Chat::liveUrl() const
{
    return m_liveUrl;
}

bool Chat::useLive() const
{
    return m_settings->value("chatLive", true).toBool();
}

void Chat::setUseLive(bool use)
{
    if (use != useLive()) {
        m_settings->setValue("chatLive", use);
        m_liveMisses = 2; // at once
        updateLiveUrl();
        emit liveUrlChanged();
    }
}

void Chat::updateLiveUrl()
{
    if (!isVisible()) {
        return;
    }
    QString url;
    auto live = useLive() ? liveChats() : QVector<Live>();
    for (const auto &chat : qAsConst(live)) {
        if (chat.chatId == m_chatId) {
            url = chat.url;
        }
    }
    // the file could just be written: the page must not disappear while the user is typing
    if (url.isEmpty() && !m_liveUrl.isEmpty() && ++m_liveMisses < 3) {
        return;
    }
    m_liveMisses = 0;
    if (url.isEmpty() && !live.isEmpty() && m_opened && !m_chosen) {
        // the user works in VS Code with a different chat than last time
        open(live.first().chatId);
        return;
    }
    if (url != m_liveUrl) {
        m_liveUrl = url;
        emit liveUrlChanged();
    }
}

static bool isRunning(qint64 pid)
{
#ifdef Q_OS_WIN
    // the file stays behind if VS Code crashes
    auto process = OpenProcess(SYNCHRONIZE, FALSE, static_cast<DWORD>(pid));
    if (!process) {
        return GetLastError() == ERROR_ACCESS_DENIED;
    }
    auto running = WaitForSingleObject(process, 0) == WAIT_TIMEOUT;
    CloseHandle(process);
    return running;
#else
    Q_UNUSED(pid)
    return true;
#endif
}

QVector<Chat::Live> Chat::liveChats()
{
    static const auto available = WebPage::isAvailable();
    if (!available) {
        return {};
    }
    // Claude Code keeps one file for each running session. Its content is not documented, so nothing is assumed:
    // if something is missing, the chat is simply shown by OSM itself
    static const QRegularExpression valid("^session_[A-Za-z0-9]{8,64}$");
    auto config = qEnvironmentVariable("CLAUDE_CONFIG_DIR", QDir::homePath() + "/.claude");
    auto here   = QDir(qEnvironmentVariable("OSM_CHAT_FOLDER", repository()));
    QDir folder(config + "/sessions");
    QMultiMap<double, Live> found;
    for (const auto &name : folder.entryList({"*.json"}, QDir::Files)) {
        QFile file(folder.filePath(name));
        if (!file.open(QIODevice::ReadOnly)) {
            continue;
        }
        auto session = QJsonDocument::fromJson(file.readAll()).object();
        auto id = session["bridgeSessionId"].toString();
        if (valid.match(id).hasMatch() && QDir(session["cwd"].toString()) == here
                && isRunning(static_cast<qint64>(session["pid"].toDouble()))) {
            found.insert(-session["promptedAt"].toDouble(), {session["sessionId"].toString(),
                                                             "https://claude.ai/code/" + id});
        }
    }
    return found.values().toVector();
}

QString Chat::repository()
{
    // build.cmd puts the program into the folder app of the repository
    QDir folder(QCoreApplication::applicationDirPath());
    do {
        if (folder.exists("OpenSoundMeter.pro")) {
            return folder.absolutePath();
        }
    } while (folder.cdUp());
    // built into a different folder
    return qEnvironmentVariable("OSM_REPOSITORY");
}

QString Chat::hostProgram()
{
    return repository() + "/bridge/src/chat/host.ts";
}

void Chat::choose(const QString &id)
{
    m_chosen = true;
    open(id);
}

void Chat::open(const QString &id)
{
    if (!start()) {
        return;
    }
    m_opened = true;
    command("open", {{"id", id}});
}

void Chat::refreshChats()
{
    if (start()) {
        command("list");
    }
}

void Chat::send(const QString &text)
{
    if (text.trimmed().isEmpty()) {
        return;
    }
    auto wasRunning = m_process.state() != QProcess::NotRunning;
    if (!start()) {
        emit refused(text);
        return;
    }
    if (!wasRunning || !m_opened) {
        open(m_chatId);
    }
    m_chosen = true;
    command("send", {{"text", text}});
}

void Chat::stop()
{
    if (m_busy) {
        command("stop");
    }
}

void Chat::answer(bool allow, bool always, const QVariantMap &answers)
{
    if (m_questions.isEmpty()) {
        return;
    }
    QJsonObject values {{"id", question()["id"].toString()}, {"allow", allow}, {"always", always}};
    if (!answers.isEmpty()) {
        values["answers"] = QJsonObject::fromVariantMap(answers);
    }
    command("answer", values);
}

QString Chat::formatted(const QString &markdown, const QFont &font, const QColor &linkColor) const
{
    QTextDocument document;
    document.setDefaultFont(font);
    document.setMarkdown(markdown);

    QTextCursor cursor(&document);
    for (auto block = document.begin(); block.isValid(); block = block.next()) {
        cursor.setPosition(block.position());
        auto isCode = block.blockFormat().hasProperty(QTextFormat::BlockCodeFence)
                   || block.blockFormat().hasProperty(QTextFormat::BlockCodeLanguage);
        QTextBlockFormat space;
        space.setTopMargin(0);
        space.setBottomMargin(cursor.currentTable() || isCode ? 0 : block.textList() ? 3 : 8);
        cursor.mergeBlockFormat(space);

        if (block.blockFormat().headingLevel() > 0) {
            // there is no room for large headings
            cursor.select(QTextCursor::BlockUnderCursor);
            QTextCharFormat heading;
            heading.setProperty(QTextFormat::FontSizeAdjustment, 0);
            heading.setFontWeight(QFont::Bold);
            cursor.mergeCharFormat(heading);
        }
        QVector<QPair<int, int>> links;
        for (auto it = block.begin(); !it.atEnd(); ++it) {
            if (it.fragment().charFormat().isAnchor()) {
                links.append({it.fragment().position(), it.fragment().length()});
            }
        }
        for (const auto &link : qAsConst(links)) {
            cursor.setPosition(link.first);
            cursor.setPosition(link.first + link.second, QTextCursor::KeepAnchor);
            QTextCharFormat format;
            format.setForeground(linkColor);
            cursor.mergeCharFormat(format);
        }
    }
    for (auto frame : document.rootFrame()->childFrames()) {
        if (auto table = qobject_cast<QTextTable *>(frame)) {
            auto format = table->format();
            format.setCellPadding(3);
            format.setCellSpacing(0);
            format.setTopMargin(4);
            format.setBottomMargin(8);
            table->setFormat(format);
        }
    }
    return document.toHtml();
}

bool Chat::start()
{
    if (m_process.state() != QProcess::NotRunning) {
        return true;
    }
    auto host = hostProgram();
    if (!QFileInfo::exists(host)) {
        showError(tr("%1 was not found. OSM has to stay in the folder app of its repository.").arg(host));
        return false;
    }
    auto node = QStandardPaths::findExecutable("node");
    if (node.isEmpty()) {
        node = QStandardPaths::findExecutable("node", {"C:/Program Files/nodejs"});
    }
    if (node.isEmpty()) {
        showError(tr("Node.js was not found. The chat needs it."));
        return false;
    }
    auto environment = QProcessEnvironment::systemEnvironment();
    // Claude works with this OSM, even if a second one is running
    environment.insert("OSM_CONTROL_FILE", workingfolder::controlFilePath());
    m_process.setProcessEnvironment(environment);
    m_process.start(node, {host});
    return true;
}

void Chat::command(const QString &name, QJsonObject values)
{
    if (m_process.state() == QProcess::NotRunning) {
        return;
    }
    values["cmd"] = name;
    m_process.write(QJsonDocument(values).toJson(QJsonDocument::Compact) + "\n");
}

void Chat::onReadyRead()
{
    while (m_process.canReadLine()) {
        handle(QJsonDocument::fromJson(m_process.readLine()).object());
    }
}

void Chat::onEnded(const QString &reason)
{
    m_questions.clear();
    emit questionChanged();
    setState(false, {});
    showError(tr("The chat program has ended. It starts again with the next message.") + "\n" + reason);
}

void Chat::handle(const QJsonObject &event)
{
    auto name = event["event"].toString();
    if (name == "items") {
        if (event["reset"].toBool()) {
            m_items.clear();
        }
        m_items.append(event["items"].toArray());
    } else if (name == "delta") {
        m_items.setStreamed(event["text"].toString());
    } else if (name == "state") {
        setState(event["busy"].toBool(), event["text"].toString());
    } else if (name == "chats") {
        m_chats = event["chats"].toArray().toVariantList();
        emit chatsChanged();
        if (!m_opened) {
            // the chat from last time, otherwise the last one used anywhere
            auto known = false;
            for (const auto &chat : qAsConst(m_chats)) {
                known = known || chat.toMap()["id"].toString() == m_chatId;
            }
            open(known || m_chats.isEmpty() ? m_chatId : m_chats.first().toMap()["id"].toString());
        }
    } else if (name == "opened") {
        auto isNew = event["id"].toString() != m_chatId;
        setChatId(event["id"].toString());
        if (isNew && !m_chatId.isEmpty()) {
            command("list");
        }
    } else if (name == "ask") {
        m_questions.append(event.toVariantMap());
        emit questionChanged();
    } else if (name == "asked") {
        for (int i = m_questions.size() - 1; i >= 0; --i) {
            if (m_questions[i].toMap()["id"] == event["id"].toVariant()) {
                m_questions.removeAt(i);
            }
        }
        emit questionChanged();
    } else if (name == "refused") {
        emit refused(event["text"].toString());
    }
}

void Chat::setState(bool busy, const QString &text)
{
    if (!busy) {
        m_items.endStream();
    }
    m_busy = busy;
    m_statusText = text;
    emit stateChanged();
}

void Chat::setChatId(const QString &id)
{
    m_chatId = id;
    m_settings->setValue("chatId", id);
    emit chatsChanged();
    m_liveMisses = 2; // a different chat, no need to wait
    updateLiveUrl();
}

void Chat::showError(const QString &text)
{
    m_items.append({QJsonObject {{"role", "error"}, {"text", text.trimmed()}}});
}

} // namespace control
