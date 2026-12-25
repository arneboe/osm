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
#include "dsp/speakers.h"

#include "dsp/state.h"
#include "sourcelist.h"

namespace dsp {

static const QString SECTION = "speakers";
// the devices know only certain frequencies, those of the 4x4 Mini are 2.3 % apart
static const double TOLERANCE = 1.012;

Speakers::Speakers(std::shared_ptr<SourceList> sourceList, QObject *parent) : QObject(parent), m_sourceList(std::move(sourceList))
{
    connect(m_sourceList.get(), &SourceList::controlDataLoaded, this, [this]() {
        m_outputs = m_sourceList->controlData(SECTION);
        emit changed();
    });
}

void Speakers::set(int output, const QJsonObject &values)
{
    auto entry = this->output(output);
    for (auto it = values.begin(); it != values.end(); ++it) {
        auto value = it.value();
        if (value.isNull() || value.toString("-").isEmpty()) {
            entry.remove(it.key());
            continue;
        }
        if (it.key() == "highPassMin" || it.key() == "lowPassMax") {
            auto isFrequency = value.isDouble() && value.toDouble() >= 10 && value.toDouble() <= 30000;
            if (!isFrequency && value.toString() != "none") {
                throw Error(it.key() + " has to be a frequency in Hz or \"none\"");
            }
        } else if ((it.key() != "speaker" && it.key() != "source") || !value.isString()) {
            throw Error("unknown value: " + it.key());
        }
        entry[it.key()] = value;
    }
    auto key = QString::number(output);
    if (entry.isEmpty()) {
        m_outputs.remove(key);
    } else {
        m_outputs[key] = entry;
    }
    m_sourceList->setControlData(SECTION, m_outputs);
    emit changed();
}

bool Speakers::edit(int output, const QString &key, const QVariant &value)
{
    try {
        set(output, {{key, QJsonValue::fromVariant(value)}});
        return true;
    } catch (const Error &) {
        emit changed(); // shows the old value again
        return false;
    }
}

QString Speakers::exceeded(int output, const char *limitName, const QString &what, const QJsonObject &filter, bool lowest) const
{
    auto limit = this->output(output).value(limitName);
    if (filter.isEmpty() || !limit.isDouble()) {
        return {};
    }
    auto frequency = filter["frequency"].toDouble();
    auto allowed   = lowest ? frequency * TOLERANCE >= limit.toDouble() : frequency <= limit.toDouble() * TOLERANCE;
    auto off       = filter["type"].toString() == "off";
    if (allowed && !off) {
        return {};
    }
    return tr("Out %1: %2 %3, limit of the speaker: %4 %5 Hz").arg(output).arg(what, off ? tr("off") : tr("%1 Hz").arg(frequency),
            lowest ? tr("at least") : tr("at most")).arg(limit.toDouble());
}

QStringList Speakers::exceeded(int output, const QJsonObject &highPass, const QJsonObject &lowPass) const
{
    QStringList list {exceeded(output, "highPassMin", tr("high pass"), highPass, true), exceeded(output, "lowPassMax", tr("low pass"), lowPass, false)};
    list.removeAll({});
    return list;
}

} // namespace dsp
