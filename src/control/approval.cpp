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
#include "control/approval.h"

#include <algorithm>

namespace control {

void NeedsApproval::require(const QStringList &actions, const QStringList &approved)
{
    auto allowed = std::all_of(actions.begin(), actions.end(), [&approved](const QString & action) {
        return approved.contains(action);
    });
    if (!allowed) {
        throw NeedsApproval(actions);
    }
}

Approval::Approval(QObject *parent) : QObject(parent)
{
    m_timer.setSingleShot(true);
    connect(&m_timer, &QTimer::timeout, this, [this]() {
        finish(Answer::Missing);
    });
}

QVariantMap Approval::question() const
{
    if (m_questions.isEmpty()) {
        return {};
    }
    const auto &question = m_questions.head();
    return {{"id", question.id}, {"actions", question.actions}, {"reason", question.reason}};
}

void Approval::ask(QObject *asker, const QStringList &actions, const QString &reason, std::function<void(Answer)> done)
{
    m_questions.enqueue({++m_lastId, asker, actions, reason, std::move(done)});
    if (m_questions.size() == 1) {
        showNext();
    }
}

void Approval::withdraw(QObject *asker)
{
    auto shown = m_questions.isEmpty() ? 0 : m_questions.head().id;
    m_questions.erase(std::remove_if(m_questions.begin(), m_questions.end(), [asker](const Question & question) {
        return question.asker == asker;
    }), m_questions.end());
    if (shown != (m_questions.isEmpty() ? 0 : m_questions.head().id)) {
        showNext();
    }
}

void Approval::answer(int id, bool allowed)
{
    if (!m_questions.isEmpty() && m_questions.head().id == id) {
        finish(allowed ? Answer::Allowed : Answer::Refused);
    }
}

void Approval::finish(Answer answer)
{
    auto question = m_questions.dequeue();
    showNext();
    question.done(answer);
}

void Approval::showNext()
{
    m_timer.stop();
    if (!m_questions.isEmpty()) {
        m_timer.start(TIMEOUT);
    }
    emit changed();
}

} // namespace control
