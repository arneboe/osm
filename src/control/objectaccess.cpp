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
#include "control/objectaccess.h"

#include <algorithm>
#include <array>
#include <cmath>

#include <QColor>
#include <QMetaProperty>
#include <QSet>
#include <QUrl>
#include <QUuid>

#include "source/equalizer.h"
#include "source/group.h"
#include "sourcelist.h"

namespace control {

ObjectAccess::ObjectAccess(std::shared_ptr<SourceList> sourceList) : m_sourceList(std::move(sourceList))
{
}

bool ObjectAccess::isCallable(const QMetaMethod &method)
{
    // methods of QObject itself (deleteLater) and destroy() would break the source list
    return method.access() == QMetaMethod::Public
           && (method.methodType() == QMetaMethod::Method || method.methodType() == QMetaMethod::Slot)
           && method.methodIndex() >= QObject::staticMetaObject.methodCount()
           && method.name() != "destroy";
}

QJsonObject ObjectAccess::describe(const QObject *object) const
{
    auto meta = object->metaObject();

    QJsonArray properties;
    for (int i = 0; i < meta->propertyCount(); ++i) {
        auto property = meta->property(i);
        QJsonObject item;
        item["name"]     = property.name();
        item["type"]     = property.typeName();
        item["writable"] = property.isWritable();
        item["value"]    = toJson(property.read(object));
        if (property.isEnumType()) {
            QJsonObject values;
            auto enumerator = property.enumerator();
            for (int k = 0; k < enumerator.keyCount(); ++k) {
                values[enumerator.key(k)] = enumerator.value(k);
            }
            item["values"] = values;
        }
        properties.append(item);
    }

    QJsonArray methods;
    for (int i = 0; i < meta->methodCount(); ++i) {
        auto method = meta->method(i);
        if (isCallable(method)) {
            methods.append(QString("%1 %2").arg(method.typeName(), QString::fromLatin1(method.methodSignature())));
        }
    }

    return {{"class", meta->className()}, {"properties", properties}, {"methods", methods}};
}

QJsonObject ObjectAccess::get(const QObject *object, const QJsonArray &names) const
{
    auto meta = object->metaObject();
    QJsonObject result;

    if (names.isEmpty()) {
        for (int i = 0; i < meta->propertyCount(); ++i) {
            auto property = meta->property(i);
            result[property.name()] = toJson(property.read(object));
        }
        return result;
    }

    for (const auto &name : names) {
        auto index = meta->indexOfProperty(name.toString().toLatin1().constData());
        if (index < 0) {
            throw Error("unknown property: " + name.toString());
        }
        result[name.toString()] = toJson(meta->property(index).read(object));
    }
    return result;
}

ObjectAccess::Writes ObjectAccess::prepare(const QObject *object, const QJsonObject &values) const
{
    auto meta = object->metaObject();
    Writes writes;
    for (auto it = values.begin(); it != values.end(); ++it) {
        auto index = meta->indexOfProperty(it.key().toLatin1().constData());
        if (index < 0) {
            throw Error("unknown property: " + it.key());
        }
        auto property = meta->property(index);
        if (!property.isWritable()) {
            throw Error("property is read only: " + it.key());
        }
        bool ok = false;
        QVariant value;
        if (property.isEnumType() && it.value().isString()) {
            value = property.enumerator().keyToValue(it.value().toString().toLatin1().constData(), &ok);
        } else {
            value = fromJson(it.value(), property.userType(), &ok);
        }
        if (!ok) {
            throw Error(QString("wrong value for %1, expected type %2").arg(it.key(), property.typeName()));
        }
        writes.append({property, value});
    }
    return writes;
}

void ObjectAccess::check(const QObject *object, const QJsonObject &values) const
{
    prepare(object, values);
}

QJsonObject ObjectAccess::set(QObject *object, const QJsonObject &values) const
{
    // check everything first, so that an error does not leave half of the values written
    QJsonArray names;
    for (const auto &write : prepare(object, values)) {
        if (!write.first.write(object, write.second)) {
            throw Error(QString("could not write %1").arg(write.first.name()));
        }
        names.append(write.first.name());
    }
    return names.isEmpty() ? QJsonObject{} : get(object, names);
}

QJsonValue ObjectAccess::invoke(QObject *object, const QString &name, const QJsonArray &arguments) const
{
    constexpr int maxArguments = 10;
    if (arguments.size() > maxArguments) {
        throw Error("too many arguments");
    }

    auto meta = object->metaObject();
    bool nameFound = false;
    for (int i = meta->methodCount() - 1; i >= 0; --i) {
        auto method = meta->method(i);
        if (method.name() != name.toLatin1() || !isCallable(method)) {
            continue;
        }
        nameFound = true;
        if (method.parameterCount() != arguments.size()) {
            continue;
        }

        bool ok = true;
        QVector<QVariant> values;
        auto typeNames = method.parameterTypes();
        std::array<QGenericArgument, maxArguments> generic;
        for (int a = 0; ok && a < arguments.size(); ++a) {
            values.append(fromJson(arguments[a], method.parameterType(a), &ok));
        }
        if (!ok) {
            continue;   // another overload may fit
        }
        for (int a = 0; a < values.size(); ++a) {
            bool isVariant = method.parameterType(a) == QMetaType::QVariant;
            generic[a] = QGenericArgument(typeNames[a].constData(),
                                          isVariant ? static_cast<const void *>(&values[a]) : values[a].constData());
        }

        QVariant result;
        QGenericReturnArgument returnArgument;
        auto returnType = method.returnType();
        if (returnType == QMetaType::QVariant) {
            returnArgument = QGenericReturnArgument("QVariant", &result);
        } else if (returnType != QMetaType::Void && returnType != QMetaType::UnknownType) {
            result = QVariant(returnType, nullptr);
            returnArgument = QGenericReturnArgument(method.typeName(), result.data());
        }

        if (!method.invoke(object, Qt::DirectConnection, returnArgument,
                           generic[0], generic[1], generic[2], generic[3], generic[4],
                           generic[5], generic[6], generic[7], generic[8], generic[9])) {
            throw Error("call failed: " + name);
        }
        return toJson(result);
    }
    throw Error((nameFound ? "arguments do not fit: " : "unknown method: ") + name);
}

SourceList *ObjectAccess::subList(const Shared::Source &source)
{
    if (auto group = std::dynamic_pointer_cast<Source::Group>(source)) {
        return group->sourceList();
    }
    if (auto equalizer = std::dynamic_pointer_cast<Source::Equalizer>(source)) {
        return equalizer->sourceList();
    }
    return nullptr;
}

Shared::Source ObjectAccess::findSource(const QUuid &uuid) const
{
    return findSource(m_sourceList.get(), uuid);
}

Shared::Source ObjectAccess::findSource(SourceList *list, const QUuid &uuid) const
{
    for (const auto &source : list->items()) {
        if (!source) {
            continue;
        }
        if (source.uuid() == uuid) {
            return source;
        }
        if (auto sub = subList(source)) {
            if (auto found = findSource(sub, uuid)) {
                return found;
            }
        }
    }
    return {};
}

QJsonValue ObjectAccess::toJson(const QVariant &value)
{
    if (!value.isValid()) {
        return {};
    }
    auto type = value.userType();

    if (type == qMetaTypeId<Shared::Source>()) {
        auto source = value.value<Shared::Source>();
        return source ? QJsonValue(source.uuid().toString()) : QJsonValue();
    }
    if (type == qMetaTypeId<QSet<int>>()) {
        auto list = value.value<QSet<int>>().values();
        std::sort(list.begin(), list.end());
        QJsonArray array;
        for (auto item : list) {
            array.append(item);
        }
        return array;
    }
    if (type == qMetaTypeId<QList<QUuid>>()) {
        QJsonArray array;
        for (const auto &uuid : value.value<QList<QUuid>>()) {
            array.append(uuid.toString());
        }
        return array;
    }

    switch (type) {
    case QMetaType::Bool:
        return value.toBool();
    case QMetaType::Int:
    case QMetaType::UInt:
    case QMetaType::Long:
    case QMetaType::ULong:
    case QMetaType::Short:
    case QMetaType::UShort:
    case QMetaType::LongLong:
    case QMetaType::ULongLong:
        return value.toDouble();
    case QMetaType::Float:
    case QMetaType::Double: {
        auto number = value.toDouble();
        if (!std::isfinite(number)) {
            return {};
        }
        // shortest text for a float: 0.7 instead of 0.699999988079071
        return type == QMetaType::Float ? QString::number(number, 'g', 7).toDouble() : number;
    }
    case QMetaType::QColor:
        return value.value<QColor>().name(QColor::HexArgb);
    case QMetaType::QUuid:
        return value.toUuid().toString();
    case QMetaType::QUrl:
        return value.toUrl().toString();
    case QMetaType::QString:
    case QMetaType::QByteArray:
        return value.toString();
    case QMetaType::QJsonObject:
        return value.toJsonObject();
    case QMetaType::QJsonArray:
        return value.toJsonArray();
    case QMetaType::QStringList:
        return QJsonArray::fromStringList(value.toStringList());
    case QMetaType::QVariantList: {
        QJsonArray array;
        for (const auto &item : value.toList()) {
            array.append(toJson(item));
        }
        return array;
    }
    default:
        break;
    }

    if (QMetaType::typeFlags(type) & QMetaType::IsEnumeration) {
        // unregistered conversion, enums in OSM are stored as int
        return QMetaType::sizeOf(type) == sizeof(int) ? QJsonValue(*static_cast<const int *>(value.constData()))
               : QJsonValue();
    }
    if (QMetaType::typeFlags(type) & QMetaType::PointerToQObject) {
        auto object = value.value<QObject *>();
        return object ? QJsonValue(QString("<%1>").arg(object->metaObject()->className())) : QJsonValue();
    }
    return QString("<%1>").arg(value.typeName());
}

QVariant ObjectAccess::fromJson(const QJsonValue &json, int type, bool *ok) const
{
    *ok = false;

    if (type == QMetaType::QVariant) {
        *ok = true;
        return json.toVariant();
    }
    if (type == qMetaTypeId<Shared::Source>()) {
        if (json.isNull()) {
            *ok = true;
            return QVariant::fromValue(Shared::Source{});
        }
        auto source = findSource(QUuid::fromString(json.toString()));
        *ok = static_cast<bool>(source);
        return QVariant::fromValue(source);
    }
    if (type == qMetaTypeId<QSet<int>>()) {
        if (!json.isArray()) {
            return {};
        }
        QSet<int> set;
        for (const auto &item : json.toArray()) {
            if (!item.isDouble()) {
                return {};
            }
            set.insert(item.toInt());
        }
        *ok = true;
        return QVariant::fromValue(set);
    }
    if (type == qMetaTypeId<QList<QUuid>>()) {
        if (!json.isArray()) {
            return {};
        }
        QList<QUuid> list;
        for (const auto &item : json.toArray()) {
            auto uuid = QUuid::fromString(item.toString());
            if (uuid.isNull()) {
                return {};
            }
            list.append(uuid);
        }
        *ok = true;
        return QVariant::fromValue(list);
    }

    switch (type) {
    case QMetaType::Bool:
        *ok = json.isBool();
        return json.toBool();
    case QMetaType::Int:
    case QMetaType::UInt:
    case QMetaType::Long:
    case QMetaType::ULong:
    case QMetaType::Short:
    case QMetaType::UShort:
    case QMetaType::LongLong:
    case QMetaType::ULongLong: {
        auto number = json.toDouble();
        bool isUnsigned = type == QMetaType::UInt || type == QMetaType::ULong || type == QMetaType::UShort
                          || type == QMetaType::ULongLong;
        *ok = json.isDouble() && std::floor(number) == number && std::fabs(number) <= 2147483647.
              && !(isUnsigned && number < 0);
        QVariant result(static_cast<qlonglong>(*ok ? number : 0));
        *ok = *ok && result.convert(type);
        return result;
    }
    case QMetaType::Float:
        *ok = json.isDouble();
        return static_cast<float>(json.toDouble());
    case QMetaType::Double:
        *ok = json.isDouble();
        return json.toDouble();
    case QMetaType::QString:
        *ok = json.isString();
        return json.toString();
    case QMetaType::QStringList: {
        QStringList list;
        for (const auto &item : json.toArray()) {
            if (!item.isString()) {
                return {};
            }
            list.append(item.toString());
        }
        *ok = json.isArray();
        return list;
    }
    case QMetaType::QColor: {
        QColor color(json.toString());
        *ok = json.isString() && color.isValid();
        return color;
    }
    case QMetaType::QUuid: {
        auto uuid = QUuid::fromString(json.toString());
        *ok = !uuid.isNull();
        return uuid;
    }
    case QMetaType::QUrl: {
        // accept plain Windows paths as well
        auto url = QUrl::fromUserInput(json.toString());
        *ok = json.isString() && url.isValid();
        return url;
    }
    default:
        break;
    }

    if ((QMetaType::typeFlags(type) & QMetaType::IsEnumeration) && QMetaType::sizeOf(type) == sizeof(int)) {
        *ok = json.isDouble();
        int number = json.toInt();
        return QVariant(type, &number);
    }
    return {};
}

} // namespace control
