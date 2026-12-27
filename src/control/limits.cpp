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
#include "control/limits.h"

#include <algorithm>
#include <cmath>

#include <QJsonArray>

#include "sourcelist.h"

namespace control {

static const QString SECTION = "limits";

Limits::Limits(std::shared_ptr<SourceList> sourceList, QObject *parent) : QObject(parent),
    m_sourceList(std::move(sourceList))
{
    connect(m_sourceList.get(), &SourceList::controlDataLoaded, this, &Limits::load);
}

void Limits::set(double &member, double value, double min, double max)
{
    if (!std::isfinite(value)) {
        return;
    }
    value = std::clamp(value, min, max);
    if (member == value) {
        return;
    }
    member = value;
    store();
    emit changed();
}

void Limits::setCeiling(double value)
{
    set(m_values.ceiling, value, -90, 0);
}

void Limits::setStartLevel(double value)
{
    set(m_values.startLevel, value, -90, 0);
}

void Limits::setFadeRate(double value)
{
    set(m_values.fadeRate, value, 1, 40);
}

void Limits::setMaxLevel(double value)
{
    set(m_values.maxLevel, value, 40, 130);
}

void Limits::setMaxDuration(double value)
{
    set(m_values.maxDuration, value, 5, 3600);
}

void Limits::setAllowedTypes(const QStringList &types)
{
    if (m_values.allowedTypes == types) {
        return;
    }
    m_values.allowedTypes = types;
    store();
    emit changed();
}

void Limits::reset()
{
    m_values = {};
    store();
    emit changed();
}

Limits::Values Limits::parse(const QJsonObject &data)
{
    Values values;
    // a damaged file must not lead to a limit outside of the possible range
    auto read = [&data](const char *key, double &member, double min, double max) {
        member = std::clamp(data[key].toDouble(member), min, max);
    };
    read("ceiling",     values.ceiling,     -90, 0);
    read("startLevel",  values.startLevel,  -90, 0);
    read("fadeRate",    values.fadeRate,    1, 40);
    read("maxLevel",    values.maxLevel,    40, 130);
    read("maxDuration", values.maxDuration, 5, 3600);
    if (data["allowedTypes"].isArray()) {
        values.allowedTypes.clear();
        for (const auto &type : data["allowedTypes"].toArray()) {
            values.allowedTypes.append(type.toString());
        }
    }
    return values;
}

QJsonObject Limits::toJson(const Values &values)
{
    return {
        {"ceiling",      values.ceiling},
        {"startLevel",   values.startLevel},
        {"fadeRate",     values.fadeRate},
        {"maxLevel",     values.maxLevel},
        {"maxDuration",  values.maxDuration},
        {"allowedTypes", QJsonArray::fromStringList(values.allowedTypes)}
    };
}

QJsonObject Limits::values() const
{
    return toJson(m_values);
}

QJsonObject Limits::valuesFrom(const QJsonObject &section)
{
    return toJson(parse(section));
}

void Limits::load()
{
    m_values = parse(m_sourceList->controlData(SECTION));
    emit changed();
}

void Limits::store()
{
    m_sourceList->setControlData(SECTION, toJson(m_values));
}

} // namespace control
