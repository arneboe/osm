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
#include "control/levellog.h"

#include <algorithm>
#include <cmath>

#include <QDir>

#include "chart/levelobject.h"
#include "common/workingfolder.h"
#include "control/objectaccess.h"
#include "source/measurement.h"

namespace control {

static const float SILENCE = -200; // dBFS, below that there is no signal at all

LevelLog::LevelLog(QObject *parent) : QObject(parent)
{
    m_timer.setInterval(TICK);
    m_timer.setTimerType(Qt::PreciseTimer);
    connect(&m_timer, &QTimer::timeout, this, &LevelLog::tick);
}

QJsonObject LevelLog::start(Measurement *measurement)
{
    if (m_timer.isActive()) {
        throw Error("the log is already running, stop it first");
    }
    auto folder = workingfolder::levelsPath();
    if (folder.isEmpty()) {
        throw Error("there is no folder for the log");
    }
    m_started = QDateTime::currentDateTime();
    m_file.setFileName(folder + "/" + m_started.toString("yyyy-MM-dd_HH-mm-ss") + ".csv");
    if (!m_file.open(QIODevice::WriteOnly | QIODevice::NewOnly)) {
        throw Error("the file for the log could not be created: " + m_file.fileName());
    }
    m_file.write("time,LAeq,LCpeak\n");
    m_file.flush();
    m_measurement = measurement;
    m_reason.clear();
    m_lines  = 0;
    m_peak   = SILENCE;
    m_second = QDateTime::currentSecsSinceEpoch();
    m_timer.start();
    return status();
}

void LevelLog::stop(const QString &reason)
{
    if (!m_timer.isActive()) {
        return;
    }
    m_timer.stop();
    m_file.close();
    m_reason = reason;
}

void LevelLog::tick()
{
    if (!m_measurement) {
        stop("the measurement was deleted");
        return;
    }
    auto active = m_measurement->active();
    // "Slow" is the average of exactly the last second, so nothing is counted twice or left out
    if (active) {
        m_peak = std::max(m_peak, m_measurement->peak(Weighting::C, Meter::Slow));
    }
    auto now = QDateTime::currentSecsSinceEpoch();
    if (now == m_second) {
        return;
    }
    auto level = active ? m_measurement->level(Weighting::A, Meter::Slow) : SILENCE;
    // a second without a value stays a gap: the line is missing
    if (std::isfinite(level) && level > SILENCE && std::isfinite(m_peak)) {
        const auto offset = Chart::LevelObject::SPL_OFFSET;
        auto time = QDateTime::fromSecsSinceEpoch(m_second);
        m_file.write(QString("%1,%2,%3\n").arg(time.toOffsetFromUtc(time.offsetFromUtc()).toString(Qt::ISODate))
                     .arg(level + offset, 0, 'f', 2).arg(m_peak + offset, 0, 'f', 2).toLatin1());
        m_file.flush();
        ++m_lines;
    }
    m_second = now;
    m_peak   = SILENCE;
}

QJsonObject LevelLog::status() const
{
    QJsonObject result {{"running", m_timer.isActive()}};
    if (!m_file.fileName().isEmpty()) {
        result["file"]    = QDir::toNativeSeparators(m_file.fileName());
        result["started"] = m_started.toString(Qt::ISODate);
        result["seconds"] = static_cast<double>(m_lines);
    }
    if (m_measurement) {
        result["measurement"] = m_measurement->name();
    }
    if (!m_reason.isEmpty()) {
        result["ended"] = m_reason;
    }
    return result;
}

} // namespace control
