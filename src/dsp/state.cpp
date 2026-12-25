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
#include "dsp/state.h"

#include <QJsonArray>
#include <QJsonDocument>
#include <QRegularExpression>
#include <QStringList>

namespace dsp {
namespace state {

static const QRegularExpression NUMBERED("^(in|out|eq)(\\d+)$");

static QString listName(const QString &prefix)
{
    return prefix == "in" ? "inputs" : prefix == "out" ? "outputs" : "eq";
}

static QJsonValue find(const QJsonObject &object, const QStringList &keys, const QString &path)
{
    QJsonValue value;
    auto numbered = NUMBERED.match(keys.first());
    if (numbered.hasMatch()) {
        value = object[listName(numbered.captured(1))].toArray().at(numbered.captured(2).toInt() - 1);
    } else {
        value = object[keys.first()];
    }
    if (value.isUndefined() || value.isNull()) {
        throw Error("there is no value " + path);
    }
    return keys.size() == 1 ? value : find(value.toObject(), keys.mid(1), path);
}

static QJsonObject replaced(QJsonObject object, const QStringList &keys, const QJsonValue &value)
{
    auto numbered = NUMBERED.match(keys.first());
    if (numbered.hasMatch()) {
        auto name  = listName(numbered.captured(1));
        auto array = object[name].toArray();
        auto index = numbered.captured(2).toInt() - 1;
        array[index] = replaced(array.at(index).toObject(), keys.mid(1), value);
        object[name] = array;
    } else if (keys.size() == 1) {
        object[keys.first()] = value;
    } else {
        object[keys.first()] = replaced(object[keys.first()].toObject(), keys.mid(1), value);
    }
    return object;
}

QJsonValue get(const QJsonObject &state, const QString &path)
{
    return find(state, path.split('.'), path);
}

void set(QJsonObject &state, const QString &path, const QJsonValue &value)
{
    auto old = get(state, path);
    if (old.isObject()) {
        throw Error(path + " is a group of values, give a single one");
    }
    if (old.type() != value.type()) {
        throw Error(QString("%1 needs a value like %2, not %3").arg(path, text(old), text(value)));
    }
    state = replaced(state, path.split('.'), value);
}

static void compare(const QString &prefix, const QJsonObject &from, const QJsonObject &to, QVector<Change> &result)
{
    auto join = [&prefix](const QString &key) {
        return prefix.isEmpty() ? key : prefix + "." + key;
    };
    for (const auto &key : to.keys()) {
        auto a = from[key], b = to[key];
        if (a == b) {
            continue;
        }
        if (b.isObject()) {
            compare(join(key), a.toObject(), b.toObject(), result);
        } else if (key == "inputs" || key == "outputs" || key == "eq") {
            auto name = key == "inputs" ? "in" : key == "outputs" ? "out" : "eq";
            for (int i = 0; i < b.toArray().size(); ++i) {
                compare(join(name + QString::number(i + 1)), a.toArray().at(i).toObject(), b.toArray().at(i).toObject(), result);
            }
        } else {
            result.append({join(key), a, b});
        }
    }
}

QVector<Change> diff(const QJsonObject &from, const QJsonObject &to)
{
    QVector<Change> result;
    compare({}, from, to, result);
    return result;
}

QString generic(const QString &path)
{
    auto keys = path.split('.');
    for (auto &key : keys) {
        auto numbered = NUMBERED.match(key);
        if (numbered.hasMatch()) {
            key = numbered.captured(1);
        }
    }
    return keys.join('.');
}

int channel(const QString &path)
{
    auto numbered = NUMBERED.match(path.section('.', 0, 0));
    return numbered.hasMatch() ? numbered.captured(2).toInt() - 1 : -1;
}

QString text(const QJsonValue &value)
{
    if (value.isString()) {
        return value.toString();
    }
    if (value.isBool()) {
        return value.toBool() ? "on" : "off";
    }
    if (value.isDouble()) {
        return QString::number(value.toDouble(), 'g', 6);
    }
    if (value.isArray()) {
        QStringList parts;
        for (const auto &item : value.toArray()) {
            parts.append(text(item));
        }
        return parts.isEmpty() ? QString("none") : parts.join("+");
    }
    return "nothing";
}

} // namespace state
} // namespace dsp
