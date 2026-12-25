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
#include "dsp/response.h"

#include <algorithm>
#include <cmath>

#include <QHash>
#include <QJsonArray>
#include <QVector>

namespace dsp {

using Complex = std::complex<double>;
static const double PI = 3.14159265358979323846;

//! frequency of an analog filter with the corner at 1, bilinear transform with the corner in the right place
static Complex analog(double f0, double f, double fs)
{
    return {0, std::tan(PI * f / fs) / std::tan(PI * f0 / fs)};
}

/**
 * Second order section. Measured at a t.racks DSP 4x4 Mini: peak and shelves are those of Zoelzer ("DAFX"), where Q belongs to
 * the poles for a boost and to the zeros for a cut, so a cut is the exact inverse of a boost. The more common formulas of the
 * "Audio EQ Cookbook" give another width at the same Q: up to 3.5 dB off for a peak with 12 dB, and 9 dB for a shelf with Q 2.
 */
static Complex biquad(const QString &type, Complex s, double q, double gain = 0)
{
    if (type == "highShelf") {
        s = 1. / s;     // mirrored low shelf
    }
    auto poles = s * s + s / q + 1.;
    auto v     = std::pow(10, std::abs(gain) / 20);
    if (type == "peak" || type == "lowShelf" || type == "highShelf") {
        auto boost = (type == "peak" ? s * s + v / q * s + 1. : s * s + std::sqrt(v) / q * s + v) / poles;
        return gain < 0 ? 1. / boost : boost;
    }
    if (type == "lowPass") {
        return 1. / poles;
    }
    return (type == "highPass" ? s * s : s * s - s / q + 1.) / poles;   // otherwise allPass2
}

//! first order section
static Complex firstOrder(const QString &type, Complex s)
{
    if (type == "highPass") {
        return s / (1. + s);
    }
    return type == "lowPass" ? 1. / (1. + s) : (s - 1.) / (s + 1.);     // allPass1, measured: inverted at low frequencies
}

//! all types are measured at the 4x4 Mini. The Bessel ones are scaled to -3 dB at the corner, after the bilinear transform
static Complex crossover(const QJsonObject &filter, bool highPass, double f, double fs)
{
    struct Section {
        double q;       //!< 0: first order
        double scale;   //!< of the corner frequency of a low pass
    };
    static const QHash<QString, QVector<Section>> SECTIONS {
        {"BW-6",  {{0, 1}}},
        {"BL-6",  {{0, 1}}},
        {"BW-12", {{0.70711, 1}}},
        {"BL-12", {{0.57735, 1.27202}}},
        {"LR-12", {{0.5, 1}}},
        {"BW-18", {{0, 1}, {1, 1}}},
        {"BL-18", {{0, 1.32268}, {0.69105, 1.44762}}},
        {"BW-24", {{0.54120, 1}, {1.30656, 1}}},
        {"BL-24", {{0.52193, 1.43017}, {0.80554, 1.60336}}},
        {"LR-24", {{0.70711, 1}, {0.70711, 1}}}
    };
    Complex result = 1;
    auto name      = highPass ? "highPass" : "lowPass";
    for (const auto &section : SECTIONS.value(filter["type"].toString())) {
        auto s = analog(std::min(filter["frequency"].toDouble(), 0.499 * fs), f, fs) * (highPass ? section.scale : 1 / section.scale);
        result *= section.q > 0 ? biquad(name, s, section.q) : firstOrder(name, s);
    }
    return result;
}

Complex response(const QJsonObject &output, double f, double fs, bool withDelay)
{
    f = std::min(f, 0.4999 * fs);
    Complex result = std::pow(10, output["gain"].toDouble() / 20) * (output["invert"].toBool() ? -1 : 1);
    result *= crossover(output["highPass"].toObject(), true,  f, fs);
    result *= crossover(output["lowPass"].toObject(),  false, f, fs);
    if (!output["eqBypass"].toBool()) {
        for (const auto &item : output["eq"].toArray()) {
            auto band = item.toObject();
            auto type = band["type"].toString();
            if (band["bypass"].toBool()) {
                continue;
            }
            auto s = analog(band["frequency"].toDouble(), f, fs);
            result *= type == "allPass1" ? firstOrder(type, s) : biquad(type, s, band["q"].toDouble(), band["gain"].toDouble());
        }
    }
    if (withDelay) {
        result *= std::polar(1., -2 * PI * f * output["delay"].toDouble() / 1000);
    }
    return result;
}

} // namespace dsp
