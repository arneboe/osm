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
#ifndef CONTROL_OBJECTACCESS_H
#define CONTROL_OBJECTACCESS_H

#include <memory>
#include <stdexcept>

#include <QJsonArray>
#include <QJsonObject>
#include <QMetaMethod>
#include <QMetaProperty>
#include <QPair>
#include <QVariant>
#include <QVector>

#include "shared/source_shared.h"

class SourceList;

namespace control {

//! error which is reported to the client
class Error : public std::runtime_error
{
public:
    explicit Error(const QString &text) : std::runtime_error(text.toStdString()) {}
};

/**
 * Reads, writes and calls properties and methods of QObjects by name, with JSON values.
 */
class ObjectAccess
{
public:
    explicit ObjectAccess(std::shared_ptr<SourceList> sourceList);

    QJsonObject describe(const QObject *object) const;
    QJsonObject get(const QObject *object, const QJsonArray &names) const;
    //! returns the values after writing: OSM may round or refuse a value
    QJsonObject set(QObject *object, const QJsonObject &values) const;
    //! throws the errors of set(), but writes nothing
    void check(const QObject *object, const QJsonObject &values) const;
    QJsonValue  invoke(QObject *object, const QString &method, const QJsonArray &arguments) const;

    //! finds a source in the list, including groups and equalizers
    Shared::Source findSource(const QUuid &uuid) const;
    //! list of sources inside a group or an equalizer, otherwise nullptr
    static SourceList *subList(const Shared::Source &source);

private:
    using Writes = QVector<QPair<QMetaProperty, QVariant>>;
    Writes             prepare(const QObject *object, const QJsonObject &values) const;
    static bool        isCallable(const QMetaMethod &method);
    static QJsonValue  toJson(const QVariant &value);
    QVariant           fromJson(const QJsonValue &value, int type, bool *ok) const;
    Shared::Source     findSource(SourceList *list, const QUuid &uuid) const;

    std::shared_ptr<SourceList> m_sourceList;
};

} // namespace control

#endif // CONTROL_OBJECTACCESS_H
