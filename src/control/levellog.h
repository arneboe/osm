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
#ifndef CONTROL_LEVELLOG_H
#define CONTROL_LEVELLOG_H

#include <QDateTime>
#include <QFile>
#include <QJsonObject>
#include <QObject>
#include <QPointer>
#include <QTimer>

class Measurement;

namespace control {

/**
 * Writes the sound level of a measurement into a CSV file, one line per second: time, LAeq of this second, LCpeak.
 *
 * Only levels are stored, no sound. It runs until it is stopped, also without the bridge. The averages over 30 minutes are
 * calculated from the file (bridge/analysis/signals.py). The levels are only right with a level-calibrated mic.
 */
class LevelLog : public QObject
{
    Q_OBJECT

public:
    explicit LevelLog(QObject *parent = nullptr);

    //! begins a new file
    QJsonObject start(Measurement *measurement);
    void stop(const QString &reason);
    QJsonObject status() const;

private:
    static constexpr int TICK = 200; //!< ms

    void tick();

    QPointer<Measurement> m_measurement;
    QFile     m_file;
    QTimer    m_timer;
    QDateTime m_started;
    qint64    m_second = 0;         //!< current second since 1970
    float     m_peak   = 0;         //!< highest C-weighted peak in this second, dBFS
    qint64    m_lines  = 0;
    QString   m_reason;
};

} // namespace control

#endif // CONTROL_LEVELLOG_H
