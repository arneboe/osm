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

void Limits::load()
{
    auto data = m_sourceList->controlData(SECTION);
    m_values = {};

    // a damaged file must not lead to a limit outside of the possible range
    auto read = [&data](const char *key, double &member, double min, double max) {
        member = std::clamp(data[key].toDouble(member), min, max);
    };
    read("ceiling",     m_values.ceiling,     -90, 0);
    read("startLevel",  m_values.startLevel,  -90, 0);
    read("fadeRate",    m_values.fadeRate,    1, 40);
    read("maxLevel",    m_values.maxLevel,    40, 130);
    read("maxDuration", m_values.maxDuration, 5, 3600);
    if (data["allowedTypes"].isArray()) {
        m_values.allowedTypes.clear();
        for (const auto &type : data["allowedTypes"].toArray()) {
            m_values.allowedTypes.append(type.toString());
        }
    }
    emit changed();
}

void Limits::store()
{
    m_sourceList->setControlData(SECTION, {
        {"ceiling",      m_values.ceiling},
        {"startLevel",   m_values.startLevel},
        {"fadeRate",     m_values.fadeRate},
        {"maxLevel",     m_values.maxLevel},
        {"maxDuration",  m_values.maxDuration},
        {"allowedTypes", QJsonArray::fromStringList(m_values.allowedTypes)}
    });
}

} // namespace control
