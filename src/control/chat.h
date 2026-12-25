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
#ifndef CONTROL_CHAT_H
#define CONTROL_CHAT_H

#include <QAbstractListModel>
#include <QColor>
#include <QFont>
#include <QJsonArray>
#include <QJsonObject>
#include <QProcess>
#include <QTimer>
#include <QVariantList>
#include <QVariantMap>

class Settings;

namespace control {

/**
 * Messages of a chat: role (user, claude, tool, note, error) and text.
 * Consecutive tools share one row, one line each.
 */
class ChatItems : public QAbstractListModel
{
    Q_OBJECT

public:
    enum Role { RoleRole = Qt::UserRole + 1, TextRole };
    using QAbstractListModel::QAbstractListModel;

    int rowCount(const QModelIndex &parent = {}) const override;
    QVariant data(const QModelIndex &index, int role) const override;
    QHash<int, QByteArray> roleNames() const override;

    void clear();
    void append(const QJsonArray &items);
    //! the answer which is being written, complete text so far
    void setStreamed(const QString &text);
    //! no more text will come for this answer
    void endStream();

private:
    static constexpr int MAX_ROWS = 300;

    struct Item {
        QString role, text;
    };

    void add(const Item &item);
    void setText(int row, const QString &text);

    QVector<Item> m_items;
    int m_streamRow = -1;
};

/**
 * Chat with Claude inside of OSM.
 *
 * Everything about Claude is done by bridge/src/chat/host.ts, a separate program. This class starts it when the
 * panel is opened for the first time, and exchanges one JSON object per line with it.
 *
 * Not reachable through the control interface: otherwise Claude could write messages in the name of the user.
 */
class Chat : public QObject
{
    Q_OBJECT

    Q_PROPERTY(bool visible READ isVisible WRITE setVisible NOTIFY visibleChanged)
    Q_PROPERTY(int width READ width WRITE setWidth NOTIFY widthChanged)
    Q_PROPERTY(QAbstractItemModel *items READ items CONSTANT)
    //! chats which can be continued, last used first: id, title
    Q_PROPERTY(QVariantList chats READ chats NOTIFY chatsChanged)
    Q_PROPERTY(QString chatId READ chatId NOTIFY chatsChanged)
    Q_PROPERTY(bool busy READ isBusy NOTIFY stateChanged)
    Q_PROPERTY(QString statusText READ statusText NOTIFY stateChanged)
    //! question of Claude, empty if there is none: id, title, detail, always, questions
    Q_PROPERTY(QVariantMap question READ question NOTIFY questionChanged)
    //! address of the current chat if it is open in VS Code with Remote Control, otherwise empty
    Q_PROPERTY(QString liveUrl READ liveUrl NOTIFY liveUrlChanged)
    Q_PROPERTY(bool useLive READ useLive WRITE setUseLive NOTIFY liveUrlChanged)

public:
    explicit Chat(Settings *settings, QObject *parent = nullptr);
    ~Chat() override;

    bool isVisible() const;
    void setVisible(bool visible);
    int width() const;
    void setWidth(int width);
    QAbstractItemModel *items();
    QVariantList chats() const;
    QString chatId() const;
    bool isBusy() const;
    QString statusText() const;
    QVariantMap question() const;
    QString liveUrl() const;
    bool useLive() const;
    void setUseLive(bool use);

    //! an empty id starts a new chat
    Q_INVOKABLE void choose(const QString &id);
    Q_INVOKABLE void refreshChats();
    Q_INVOKABLE void send(const QString &text);
    Q_INVOKABLE void stop();
    //! markdown of an answer as rich text, with the font of the panel and space between the paragraphs
    Q_INVOKABLE QString formatted(const QString &markdown, const QFont &font, const QColor &linkColor) const;
    Q_INVOKABLE void answer(bool allow, bool always = false, const QVariantMap &answers = {});

signals:
    void visibleChanged();
    void widthChanged();
    void chatsChanged();
    void stateChanged();
    void questionChanged();
    void liveUrlChanged();
    //! the message could not be sent, the user gets the text back
    void refused(const QString &text);

private:
    void open(const QString &id);
    bool start();
    static QString hostProgram();
    static QString repository();
    void updateLiveUrl();
    struct Live {
        QString chatId, url;
    };
    //! chats which are open in VS Code with Remote Control, the last used first
    static QVector<Live> liveChats();
    void command(const QString &name, QJsonObject values = {});
    void onReadyRead();
    void onEnded(const QString &reason);
    void handle(const QJsonObject &event);
    void setState(bool busy, const QString &text);
    void setChatId(const QString &id);
    void showError(const QString &text);

    Settings    *m_settings;
    QProcess     m_process;
    ChatItems    m_items;
    QVariantList m_chats;
    QString      m_chatId;
    bool         m_opened = false;      //!< a chat was chosen, by the user or at the start
    bool         m_chosen = false;      //!< by the user, so it is not changed automatically any more
    bool         m_busy   = false;
    QString      m_statusText;
    QVariantList m_questions;
    QString      m_liveUrl;
    int          m_liveMisses = 0;
    QTimer       m_liveTimer;
};

} // namespace control

#endif // CONTROL_CHAT_H
