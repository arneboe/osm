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
#include "dsp/simulated.h"

#include <cmath>

#include <QJsonArray>

namespace dsp {

static const int INPUTS = 2, OUTPUTS = 3, BANDS = 5, PRESETS = 4;

Simulated::Simulated() : m_presets(PRESETS)
{
    QJsonArray inputs, outputs, eq;
    for (int i = 0; i < BANDS; ++i) {
        eq.append(QJsonObject {{"type", "peak"}, {"frequency", std::round(50 * std::pow(3.5, i))}, {"gain", 0.}, {"q", 1.}, {"bypass", false}});
    }
    for (int i = 0; i < INPUTS; ++i) {
        inputs.append(QJsonObject {{"name", QString("In %1").arg(i + 1)}, {"gain", 0.}, {"mute", false}, {"invert", false}});
    }
    for (int i = 0; i < OUTPUTS; ++i) {
        outputs.append(QJsonObject {
            {"name", QString("Out %1").arg(i + 1)}, {"sources", QJsonArray {i % INPUTS + 1}},
            {"gain", 0.}, {"mute", false}, {"invert", false}, {"delay", 0.}, {"eq", eq},
            {"highPass", QJsonObject {{"type", "off"}, {"frequency", 20.}}},
            {"lowPass",  QJsonObject {{"type", "off"}, {"frequency", 20000.}}},
            {"limiter",  QJsonObject {{"threshold", 10.}, {"attack", 10.}, {"release", 100.}}}
        });
    }
    m_state = {{"inputs", inputs}, {"outputs", outputs}};
}

QJsonObject Simulated::description() const
{
    auto range = [](double min, double max, double step, const char *unit) {
        return QJsonObject {{"min", min}, {"max", max}, {"step", step}, {"unit", unit}};
    };
    return {
        {"name", "Simulated DSP"}, {"sampleRate", 48000}, {"levelUnit", "dBu"},
        {"presets", PRESETS}, {"canReadPresets", true}, {"presetName", 20}, {"channelName", 12},
        {"ranges", QJsonObject {
                {"in.gain", range(-40, 10, 0.5, "dB")}, {"out.gain", range(-40, 10, 0.5, "dB")},
                {"out.delay", range(0, 500, 0.01, "ms")},
                {"out.highPass.frequency", range(20, 20000, 1, "Hz")}, {"out.lowPass.frequency", range(20, 20000, 1, "Hz")},
                {"out.eq.frequency", range(20, 20000, 1, "Hz")}, {"out.eq.gain", range(-15, 15, 0.5, "dB")}, {"out.eq.q", range(0.3, 30, 0.1, "")},
                {"out.limiter.threshold", range(-30, 20, 1, "dBu")}, {"out.limiter.attack", range(1, 500, 1, "ms")},
                {"out.limiter.release", range(10, 2000, 1, "ms")}
            }},
        {"choices", QJsonObject {
                {"out.eq.type", QJsonArray {"peak", "lowShelf", "highShelf"}},
                {"out.highPass.type", QJsonArray {"off", "BW-12", "LR-24"}}, {"out.lowPass.type", QJsonArray {"off", "BW-12", "LR-24"}}
            }}
    };
}

QJsonObject Simulated::rounded(const QJsonObject &state) const
{
    auto result = state;
    auto ranges = description()["ranges"].toObject();
    for (const auto &change : state::diff({}, state)) {
        auto range = ranges[state::generic(change.path)].toObject();
        if (!range.isEmpty()) {
            auto step  = range["step"].toDouble();
            auto value = qBound(range["min"].toDouble(), std::round(change.to.toDouble() / step) * step, range["max"].toDouble());
            state::set(result, change.path, std::round(value * 1000) / 1000);
        }
    }
    return result;
}

QJsonObject Simulated::read()
{
    return m_state;
}

void Simulated::write(const QJsonObject &, const QJsonObject &to, bool limiterAllowed)
{
    for (const auto &change : state::diff(m_state, to)) {
        if (change.path.contains(".limiter.") && !limiterAllowed) {
            throw Error("the limiter is locked");
        }
    }
    m_state = to;
}

Levels Simulated::levels()
{
    return {QVector<double>(INPUTS, NAN), QVector<double>(OUTPUTS, NAN), QVector<bool>(OUTPUTS, false), false};
}

QStringList Simulated::presets()
{
    QStringList names;
    for (const auto &preset : m_presets) {
        names.append(preset.name);
    }
    return names;
}

int Simulated::activePreset()
{
    return m_active;
}

QJsonObject Simulated::readPreset(int number)
{
    auto preset = m_presets.value(number - 1);
    if (preset.state.isEmpty()) {
        throw Error(QString("preset %1 is empty").arg(number));
    }
    return preset.state;
}

void Simulated::recallPreset(int number)
{
    m_state  = readPreset(number);
    m_active = number;
}

void Simulated::storePreset(int number, const QString &name)
{
    m_presets[number - 1] = {name, m_state};
    m_active = number;
}

} // namespace dsp
