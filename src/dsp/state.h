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
#ifndef DSP_STATE_H
#define DSP_STATE_H

#include <stdexcept>

#include <QJsonObject>
#include <QJsonValue>
#include <QString>
#include <QVector>

namespace dsp {

class Error : public std::runtime_error
{
public:
    explicit Error(const QString &text) : std::runtime_error(text.toStdString()) {}
};

/**
 * Settings of a DSP as JSON, the same for every device:
 *
 *   {"inputs":  [{"name", "gain", "mute", "invert", "link", "gate": {...}}],
 *    "outputs": [{"name", "sources": [1, 2], "gain", "mute", "invert", "delay", "link", "eqBypass",
 *                 "highPass": {"type", "frequency"}, "lowPass": {"type", "frequency"},
 *                 "eq": [{"type", "frequency", "gain", "q", "bypass"}],
 *                 "limiter": {"threshold", "ratio", "knee", "attack", "release"}}],
 *    "testTone": {"signal", "frequency"}}
 *
 * What a device does not have is missing. Units: dB, Hz, ms.
 * A single value is addressed by a path, channels and bands count from 1: "out2.eq3.gain", "in1.mute".
 */
namespace state {

struct Change {
    QString    path;
    QJsonValue from, to;
};

QJsonValue get(const QJsonObject &state, const QString &path);
//! throws if there is no such value, or if the new one has another type
void set(QJsonObject &state, const QString &path, const QJsonValue &value);
//! all values which are different
QVector<Change> diff(const QJsonObject &from, const QJsonObject &to);
//! path without numbers, as used in the description of a device: "out.eq.gain"
QString generic(const QString &path);
//! number of the channel in a path, counts from 0. -1 if the path has none
int channel(const QString &path);
QString text(const QJsonValue &value);

} // namespace state
} // namespace dsp

#endif // DSP_STATE_H
