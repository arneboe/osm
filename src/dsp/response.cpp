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

//! second order section, after the "Audio EQ Cookbook" by Robert Bristow-Johnson
static Complex biquad(const QString &type, double f0, double q, double gain, double f, double fs)
{
    auto w     = 2 * PI * f0 / fs;
    auto c     = std::cos(w);
    auto alpha = std::sin(w) / (2 * q);
    auto a     = std::pow(10, gain / 40);
    auto r     = 2 * std::sqrt(a) * alpha;
    double b0, b1, b2, a0, a1, a2;

    if (type == "peak") {
        b0 = 1 + alpha * a;
        b1 = -2 * c;
        b2 = 1 - alpha * a;
        a0 = 1 + alpha / a;
        a1 = -2 * c;
        a2 = 1 - alpha / a;
    } else if (type == "lowShelf") {
        b0 = a * ((a + 1) - (a - 1) * c + r);
        b1 = 2 * a * ((a - 1) - (a + 1) * c);
        b2 = a * ((a + 1) - (a - 1) * c - r);
        a0 = (a + 1) + (a - 1) * c + r;
        a1 = -2 * ((a - 1) + (a + 1) * c);
        a2 = (a + 1) + (a - 1) * c - r;
    } else if (type == "highShelf") {
        b0 = a * ((a + 1) + (a - 1) * c + r);
        b1 = -2 * a * ((a - 1) + (a + 1) * c);
        b2 = a * ((a + 1) + (a - 1) * c - r);
        a0 = (a + 1) - (a - 1) * c + r;
        a1 = 2 * ((a - 1) - (a + 1) * c);
        a2 = (a + 1) - (a - 1) * c - r;
    } else {
        a0 = 1 + alpha;
        a1 = -2 * c;
        a2 = 1 - alpha;
        if (type == "lowPass") {
            b0 = b2 = (1 - c) / 2;
            b1 = 1 - c;
        } else if (type == "highPass") {
            b0 = b2 = (1 + c) / 2;
            b1 = -(1 + c);
        } else { // allPass2
            b0 = 1 - alpha;
            b1 = -2 * c;
            b2 = 1 + alpha;
        }
    }
    auto z = std::polar(1., -2 * PI * f / fs);
    return (b0 + z * (b1 + z * b2)) / (a0 + z * (a1 + z * a2));
}

//! first order section
static Complex firstOrder(const QString &type, double f0, double f, double fs)
{
    Complex s(0, std::tan(PI * f / fs) / std::tan(PI * f0 / fs));
    if (type == "highPass") {
        return s / (1. + s);
    }
    return type == "lowPass" ? 1. / (1. + s) : (1. - s) / (1. + s);
}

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
        auto f0 = filter["frequency"].toDouble() * (highPass ? 1 / section.scale : section.scale);
        f0      = std::min(f0, 0.499 * fs);
        result *= section.q > 0 ? biquad(name, f0, section.q, 0, f, fs) : firstOrder(name, f0, f, fs);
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
            auto f0 = band["frequency"].toDouble();
            result *= type == "allPass1" ? firstOrder(type, f0, f, fs)
                      : biquad(type, f0, band["q"].toDouble(), band["gain"].toDouble(), f, fs);
        }
    }
    if (withDelay) {
        result *= std::polar(1., -2 * PI * f * output["delay"].toDouble() / 1000);
    }
    return result;
}

} // namespace dsp
