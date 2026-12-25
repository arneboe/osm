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
#ifndef CONTROL_APPROVAL_H
#define CONTROL_APPROVAL_H

#include <functional>
#include <stdexcept>

#include <QObject>
#include <QQueue>
#include <QStringList>
#include <QTimer>
#include <QVariantMap>

namespace control {

//! Claude may do this, but only after the user has allowed exactly these actions
class NeedsApproval : public std::runtime_error
{
public:
    explicit NeedsApproval(const QStringList &actions) :
        std::runtime_error(("needs the permission of the user: " + actions.join("; ")).toStdString()), m_actions(actions) {}

    QStringList actions() const
    {
        return m_actions;
    }
    //! throws if one of the actions is not in the list of what the user has allowed
    static void require(const QStringList &actions, const QStringList &approved);

private:
    QStringList m_actions;
};

/**
 * Questions of Claude which only the user can answer, shown one after the other in a popup (qml/claude/ApprovalWindow.qml).
 *
 * A rule throws NeedsApproval with a description of the actions, with old and new values. The control server asks here
 * and repeats the request together with the actions which were allowed. If something has changed in the meantime, the
 * description is another one, and the user is asked again.
 */
class Approval : public QObject
{
    Q_OBJECT

    //! id, actions, reason. Empty if there is no question
    Q_PROPERTY(QVariantMap question READ question NOTIFY changed)

public:
    enum class Answer { Allowed, Refused, Missing };

    explicit Approval(QObject *parent = nullptr);

    QVariantMap question() const;
    void ask(QObject *asker, const QStringList &actions, const QString &reason, std::function<void(Answer)> done);
    //! nobody waits for the answer any more
    void withdraw(QObject *asker);

    //! for the user interface. The id makes sure that the answer belongs to the question which was visible
    Q_INVOKABLE void answer(int id, bool allowed);

signals:
    void changed();

private:
    static constexpr int TIMEOUT = 5 * 60 * 1000;   //!< ms

    struct Question {
        int         id = 0;
        QObject    *asker = nullptr;
        QStringList actions;
        QString     reason;
        std::function<void(Answer)> done;
    };

    void finish(Answer answer);
    void showNext();

    QQueue<Question> m_questions;
    QTimer           m_timer;
    int              m_lastId = 0;
};

} // namespace control

#endif // CONTROL_APPROVAL_H
