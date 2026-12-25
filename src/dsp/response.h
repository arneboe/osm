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
#ifndef DSP_RESPONSE_H
#define DSP_RESPONSE_H

#include <complex>

#include <QJsonObject>

namespace dsp {

/**
 * Calculated transfer function of an output: crossover, EQ, gain, polarity, delay.
 * Bilinear transformed filters. EQ and crossovers are checked by measurement at the 4x4 Mini, see
 * bridge/test/dsp.test.ts. A driver for another DSP needs its own measurement.
 */
std::complex<double> response(const QJsonObject &output, double frequency, double sampleRate, bool withDelay = true);

} // namespace dsp

#endif // DSP_RESPONSE_H
