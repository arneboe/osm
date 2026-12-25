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
#include "dsp/mini4x4.h"

#include <algorithm>
#include <cmath>

#include <QJsonArray>
#include <QThread>

namespace dsp {

static const int INPUTS = 4, OUTPUTS = 4, BANDS = 7, PRESETS = 30, PAGES = 9, PAGE = 50;
static const int NAME = 8, PRESET_NAME = 14, MAX_DELAY = 32640, SAMPLE_RATE = 48000;
static const char *const MODEL = "4x4MINI V010";
static const char *const EMPTY_PRESET = "Default Preset";
static const char ACK = 0x01;

// Everything the driver can send. 24 is documented as reading a preset without recalling it. But it loads the preset into
// the running settings, including the limiter, so it is missing here
static const QByteArray COMMANDS = QByteArray::fromHex(
                                       "10131427294012"       // read
                                       "31323334353638"       // low pass, high pass, EQ, gain, mute, polarity, delay
                                       "3a3b3c3d3e30"         // routing, link, EQ bypass, name, gate, limiter
                                       "39202126");           // test tone; recall, store and name a preset

// Places in the memory. Other than documented, there are 16 bits per output at BAND_BYPASS, and
// one bit per output at EQ_BYPASS. Found by comparing the memory before and after a change
static int input(int channel)
{
    return 16 + 24 * channel;
}
static int output(int channel)
{
    return 112 + 74 * channel;
}
enum { IN_MUTE = 408, OUT_MUTE = 410, BAND_BYPASS = 412, TONE = 420, TONE_FREQUENCY = 422, EQ_BYPASS = 428 };
// within an output
enum { SOURCES = 8, HIGH_PASS = 10, LOW_PASS = 12, HIGH_PASS_TYPE = 14, LOW_PASS_TYPE = 15, EQ = 16, LIMITER = 58, GAIN = 66,
       INVERT = 68, DELAY = 70, LINK = 72
     };
// within an input
enum { GATE = 10, IN_GAIN = 18, IN_INVERT = 20, IN_LINK = 22 };

static const QStringList SLOPES {"off", "BW-6", "BL-6", "BW-12", "BL-12", "LR-12", "BW-18", "BL-18", "BW-24", "BL-24", "LR-24"};
static const QStringList EQ_TYPES {"peak", "lowShelf", "highShelf", "lowPass", "highPass", "allPass1", "allPass2"};
static const QStringList RATIOS {"1:1", "1:1.1", "1:1.3", "1:1.5", "1:1.7", "1:2", "1:2.5", "1:3", "1:3.5", "1:4", "1:5", "1:6",
    "1:8", "1:10", "1:20", "limit"};
static const QStringList TONES {"off", "pink", "white", "sine"};
static const QVector<double> TONE_HZ {20, 25, 31.5, 40, 50, 63, 80, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250,
    1600, 2000, 2500, 3150, 4000, 5000, 6300, 8000, 10000, 12500, 16000, 20000};

static int byteAt(const QByteArray &data, int position)
{
    return static_cast<unsigned char>(data.at(position));
}
static int wordAt(const QByteArray &data, int position)
{
    return byteAt(data, position) | byteAt(data, position + 1) << 8;
}
static void setWord(QByteArray &data, int position, int value)
{
    data[position]     = static_cast<char>(value & 0xff);
    data[position + 1] = static_cast<char>(value >> 8 & 0xff);
}
static void setBit(QByteArray &data, int position, int bit, bool on)
{
    auto value     = byteAt(data, position);
    data[position] = static_cast<char>(on ? value | 1 << bit : value & ~(1 << bit));
}
static int toRaw(double value, int min, int max)
{
    return static_cast<int>(std::lround(qBound<double>(min, value, max)));
}
static double digits(double value, int count)
{
    auto factor = std::pow(10, count);
    return std::round(value * factor) / factor;
}
static double frequency(int raw)
{
    return digits(19.70 * std::pow(20160 / 19.70, raw / 300.), 2);
}
static int rawFrequency(double value)
{
    return toRaw(300 * std::log(std::max(value, 1.) / 19.70) / std::log(20160 / 19.70), 0, 300);
}
static double gain(int raw)
{
    return digits(raw < 80 ? raw / 2. - 60 : (raw - 80) / 10. - 20, 1);
}
static int rawGain(double value)
{
    return value < -20 ? toRaw((value + 60) * 2, 0, 80) : toRaw((value + 20) * 10 + 80, 80, 400);
}
static QString text(const QByteArray &data)
{
    return QString::fromLatin1(data.left(data.contains('\0') ? data.indexOf('\0') : data.size())).trimmed();
}
static QByteArray bytes(const QString &text, int size, char fill)
{
    return text.toLatin1().leftJustified(size, fill, true);
}
static int choice(const QStringList &list, const QJsonValue &value, const QString &what)
{
    auto index = list.indexOf(value.toString());
    if (index < 0) {
        throw Error(QString("unknown %1: %2, possible: %3").arg(what, value.toString(), list.join(", ")));
    }
    return index;
}

//! number of the channel to which each one is linked, itself if there is none
static QVector<int> links(const QByteArray &memory, bool inputs)
{
    QVector<int> leaders {0, 1, 2, 3};
    for (int i = 0; i < 4; ++i) {
        auto members = byteAt(memory, inputs ? input(i) + IN_LINK : output(i) + LINK);
        for (int j = i + 1; j < 4; ++j) {
            if (members >> j & 1) {
                leaders[j] = i;
            }
        }
    }
    return leaders;
}

QJsonObject Mini4x4::decode(const QByteArray &m)
{
    if (m.size() != MEMORY) {
        throw Error("the settings of the DSP are incomplete");
    }
    QJsonArray inputs, outputs;
    auto inLinks = links(m, true), outLinks = links(m, false);
    for (int i = 0; i < INPUTS; ++i) {
        auto p = input(i);
        inputs.append(QJsonObject {
            {"name", text(m.mid(p, NAME))}, {"gain", gain(wordAt(m, p + IN_GAIN))}, {"mute", bool(byteAt(m, IN_MUTE) >> i & 1)},
            {"invert", byteAt(m, p + IN_INVERT) != 0}, {"link", inLinks[i] + 1},
            {"gate", QJsonObject {
                    {"threshold", wordAt(m, p + GATE + 6) / 2. - 90}, {"attack", wordAt(m, p + GATE) + 1},
                    {"hold", wordAt(m, p + GATE + 4) + 1}, {"release", wordAt(m, p + GATE + 2) + 1}
                }}
        });
    }
    for (int i = 0; i < OUTPUTS; ++i) {
        auto p = output(i);
        QJsonArray sources, eq;
        for (int j = 0; j < INPUTS; ++j) {
            if (byteAt(m, p + SOURCES) >> j & 1) {
                sources.append(j + 1);
            }
        }
        for (int j = 0; j < BANDS; ++j) {
            auto b = p + EQ + 6 * j;
            eq.append(QJsonObject {
                {"type", EQ_TYPES.value(byteAt(m, b + 5), "peak")}, {"frequency", frequency(wordAt(m, b + 2))},
                {"gain", digits((wordAt(m, b) - 120) / 10., 1)}, {"q", digits(0.4 * std::pow(320, byteAt(m, b + 4) / 100.), 3)},
                {"bypass", bool(byteAt(m, BAND_BYPASS + 2 * i) >> j & 1)}
            });
        }
        outputs.append(QJsonObject {
            {"name", text(m.mid(p, NAME))}, {"sources", sources}, {"gain", gain(wordAt(m, p + GAIN))},
            {"mute", bool(byteAt(m, OUT_MUTE) >> i & 1)}, {"invert", byteAt(m, p + INVERT) != 0},
            {"delay", digits(wordAt(m, p + DELAY) * 1000. / SAMPLE_RATE, 3)}, {"link", outLinks[i] + 1},
            {"highPass", QJsonObject {{"type", SLOPES.value(byteAt(m, p + HIGH_PASS_TYPE), "off")}, {"frequency", frequency(wordAt(m, p + HIGH_PASS))}}},
            {"lowPass",  QJsonObject {{"type", SLOPES.value(byteAt(m, p + LOW_PASS_TYPE), "off")},  {"frequency", frequency(wordAt(m, p + LOW_PASS))}}},
            {"eqBypass", bool(byteAt(m, EQ_BYPASS) >> i & 1)}, {"eq", eq},
            {"limiter", QJsonObject {
                    {"threshold", wordAt(m, p + LIMITER + 6) / 2. - 90}, {"ratio", RATIOS.value(byteAt(m, p + LIMITER), "1:1")},
                    {"knee", byteAt(m, p + LIMITER + 1)}, {"attack", wordAt(m, p + LIMITER + 2) + 1},
                    {"release", wordAt(m, p + LIMITER + 4) + 1}
                }}
        });
    }
    return {
        {"inputs", inputs}, {"outputs", outputs},
        {"testTone", QJsonObject {{"signal", TONES.value(byteAt(m, TONE), "off")}, {"frequency", TONE_HZ.value(byteAt(m, TONE_FREQUENCY), 20)}}}
    };
}

QByteArray Mini4x4::encode(const QJsonObject &state, QByteArray m)
{
    if (m.size() != MEMORY) {
        m = QByteArray(MEMORY, 0);
    }
    auto link = [&m](const QJsonArray & channels, bool inputs) {
        QVector<int> members(4, 0);
        for (int i = 0; i < 4; ++i) {
            auto leader = channels[i].toObject().value("link").toInt() - 1;
            if (leader < 0 || leader > i || (leader < i && channels[leader].toObject().value("link").toInt() - 1 != leader)) {
                throw Error("link: number of the first channel of the group, or the own number for no link");
            }
            members[leader] |= 1 << i;
        }
        for (int i = 0; i < 4; ++i) {
            m[inputs ? input(i) + IN_LINK : output(i) + LINK] = static_cast<char>(members[i]);
        }
    };
    auto inputs = state["inputs"].toArray(), outputs = state["outputs"].toArray();
    link(inputs, true);
    link(outputs, false);

    for (int i = 0; i < INPUTS; ++i) {
        auto channel = inputs[i].toObject(), gate = channel["gate"].toObject();
        auto p       = input(i);
        m.replace(p, NAME, bytes(channel["name"].toString(), NAME, '\0'));
        setWord(m, p + IN_GAIN, rawGain(channel["gain"].toDouble()));
        setBit(m, IN_MUTE, i, channel["mute"].toBool());
        m[p + IN_INVERT] = channel["invert"].toBool();
        setWord(m, p + GATE,     toRaw(gate["attack"].toDouble() - 1, 0, 998));
        setWord(m, p + GATE + 2, toRaw(gate["release"].toDouble() - 1, 0, 2999));
        setWord(m, p + GATE + 4, toRaw(gate["hold"].toDouble() - 1, 9, 998));
        setWord(m, p + GATE + 6, toRaw((gate["threshold"].toDouble() + 90) * 2, 0, 180));
    }
    for (int i = 0; i < OUTPUTS; ++i) {
        auto channel = outputs[i].toObject(), limiter = channel["limiter"].toObject();
        auto high    = channel["highPass"].toObject(), low = channel["lowPass"].toObject();
        auto eq      = channel["eq"].toArray();
        auto p       = output(i);
        int  sources = 0;
        for (const auto &source : channel["sources"].toArray()) {
            if (source.toInt() < 1 || source.toInt() > INPUTS) {
                throw Error(QString("there is no input %1").arg(state::text(source)));
            }
            sources |= 1 << (source.toInt() - 1);
        }
        m.replace(p, NAME, bytes(channel["name"].toString(), NAME, '\0'));
        m[p + SOURCES]        = static_cast<char>(sources);
        m[p + HIGH_PASS_TYPE] = static_cast<char>(choice(SLOPES, high["type"], "high pass"));
        m[p + LOW_PASS_TYPE]  = static_cast<char>(choice(SLOPES, low["type"], "low pass"));
        setWord(m, p + HIGH_PASS, rawFrequency(high["frequency"].toDouble()));
        setWord(m, p + LOW_PASS,  rawFrequency(low["frequency"].toDouble()));
        for (int j = 0; j < BANDS; ++j) {
            auto band = eq[j].toObject();
            auto b    = p + EQ + 6 * j;
            setWord(m, b, toRaw(band["gain"].toDouble() * 10 + 120, 0, 240));
            setWord(m, b + 2, rawFrequency(band["frequency"].toDouble()));
            m[b + 4] = static_cast<char>(toRaw(100 * std::log(std::max(band["q"].toDouble(), 0.01) / 0.4) / std::log(320), 0, 100));
            m[b + 5] = static_cast<char>(choice(EQ_TYPES, band["type"], "EQ type"));
            setBit(m, BAND_BYPASS + 2 * i, j, band["bypass"].toBool());
        }
        setBit(m, EQ_BYPASS, i, channel["eqBypass"].toBool());
        m[p + LIMITER]     = static_cast<char>(choice(RATIOS, limiter["ratio"], "ratio"));
        m[p + LIMITER + 1] = static_cast<char>(toRaw(limiter["knee"].toDouble(), 0, 12));
        setWord(m, p + LIMITER + 2, toRaw(limiter["attack"].toDouble() - 1, 0, 998));
        setWord(m, p + LIMITER + 4, toRaw(limiter["release"].toDouble() - 1, 9, 2999));
        setWord(m, p + LIMITER + 6, toRaw((limiter["threshold"].toDouble() + 90) * 2, 0, 220));
        setWord(m, p + GAIN, rawGain(channel["gain"].toDouble()));
        setBit(m, OUT_MUTE, i, channel["mute"].toBool());
        m[p + INVERT] = channel["invert"].toBool();
        setWord(m, p + DELAY, toRaw(channel["delay"].toDouble() * SAMPLE_RATE / 1000, 0, MAX_DELAY));
    }
    auto tone = state["testTone"].toObject();
    m[TONE]   = static_cast<char>(choice(TONES, tone["signal"], "test tone"));
    auto closest = std::min_element(TONE_HZ.begin(), TONE_HZ.end(), [f = tone["frequency"].toDouble()](double a, double b) {
        return std::fabs(a - f) < std::fabs(b - f);
    });
    m[TONE_FREQUENCY] = static_cast<char>(closest - TONE_HZ.begin());
    return m;
}

QVector<QByteArray> Mini4x4::commands(const QByteArray &a, const QByteArray &b)
{
    QVector<QByteArray> first, middle, last;
    auto differs = [&a, &b](int position, int size) {
        return a.mid(position, size) != b.mid(position, size);
    };
    auto start = [](int command, int channel) {
        return QByteArray(1, static_cast<char>(command)) + static_cast<char>(channel);
    };
    for (int i = 0; i < INPUTS + OUTPUTS; ++i) {
        auto isInput = i < INPUTS;
        auto n       = isInput ? i : i - INPUTS;
        auto p       = isInput ? input(n) : output(n);

        auto mute = isInput ? IN_MUTE : OUT_MUTE;
        auto on   = byteAt(b, mute) >> n & 1;
        if (on != (byteAt(a, mute) >> n & 1)) {
            (on ? first : last).append(start(0x35, i) + static_cast<char>(on));
        }
        auto level = p + (isInput ? IN_GAIN : GAIN);
        if (differs(level, 2)) {
            (wordAt(b, level) < wordAt(a, level) ? first : last).append(start(0x34, i) + b.mid(level, 2));
        }
        if (differs(p, NAME)) {
            middle.append(start(0x3d, i) + b.mid(p, NAME));
        }
        auto invert = p + (isInput ? IN_INVERT : INVERT);
        if (differs(invert, 1)) {
            middle.append(start(0x36, i) + b.mid(invert, 1));
        }
        if (isInput) {
            if (differs(p + GATE, 8)) {
                middle.append(start(0x3e, i) + b.mid(p + GATE, 8));
            }
            continue;
        }
        if (differs(p + SOURCES, 1)) {
            middle.append(start(0x3a, i) + b.mid(p + SOURCES, 1));
        }
        if (differs(p + HIGH_PASS, 2) || differs(p + HIGH_PASS_TYPE, 1)) {
            middle.append(start(0x32, i) + b.mid(p + HIGH_PASS, 2) + b.mid(p + HIGH_PASS_TYPE, 1));
        }
        if (differs(p + LOW_PASS, 2) || differs(p + LOW_PASS_TYPE, 1)) {
            middle.append(start(0x31, i) + b.mid(p + LOW_PASS, 2) + b.mid(p + LOW_PASS_TYPE, 1));
        }
        for (int j = 0; j < BANDS; ++j) {
            auto bypass = byteAt(b, BAND_BYPASS + 2 * n) >> j & 1;
            if (differs(p + EQ + 6 * j, 6) || bypass != (byteAt(a, BAND_BYPASS + 2 * n) >> j & 1)) {
                middle.append(start(0x33, i) + static_cast<char>(j) + b.mid(p + EQ + 6 * j, 6) + static_cast<char>(bypass));
            }
        }
        auto eqOff = byteAt(b, EQ_BYPASS) >> n & 1;
        if (eqOff != (byteAt(a, EQ_BYPASS) >> n & 1)) {
            middle.append(start(0x3c, i) + static_cast<char>(eqOff));
        }
        if (differs(p + LIMITER, 8)) {
            middle.append(start(0x30, i) + b.mid(p + LIMITER, 8));
        }
        if (differs(p + DELAY, 2)) {
            middle.append(start(0x38, i) + b.mid(p + DELAY, 2));
        }
    }
    // links at the end, otherwise the device could copy the commands before to the other channel
    bool linked = false;
    for (int i = 0; i < INPUTS + OUTPUTS; ++i) {
        auto position = i < INPUTS ? input(i) + IN_LINK : output(i - INPUTS) + LINK;
        if (differs(position, 1)) {
            last.append(start(0x3b, i) + b.mid(position, 1));
            linked = true;
        }
    }
    if (linked) {
        last.append(QByteArray(1, 0x12));
    }
    if (differs(TONE, 1) || differs(TONE_FREQUENCY, 1)) {
        (byteAt(b, TONE) ? last : first).append(QByteArray(1, 0x39) + b.mid(TONE, 1) + b.mid(TONE_FREQUENCY, 1));
    }
    return first + middle + last;
}

QByteArray Mini4x4::frame(const QByteArray &payload)
{
    auto size = static_cast<char>(payload.size());
    char sum  = size;
    for (auto byte : payload) {
        sum ^= byte;
    }
    return QByteArray::fromHex("10020001") + size + payload + QByteArray::fromHex("1003") + sum;
}

Mini4x4::Mini4x4(std::unique_ptr<Transport> transport) : m_transport(std::move(transport))
{
}

QJsonObject Mini4x4::description() const
{
    auto range = [](double min, double max, double step, const char *unit) {
        return QJsonObject {{"min", min}, {"max", max}, {"step", step}, {"unit", unit}};
    };
    auto hz    = range(19.7, 20160, 1, "Hz");
    auto level = range(-60, 12, 0.1, "dB");
    return {
        {"name", "the t.racks DSP 4x4 Mini"}, {"sampleRate", SAMPLE_RATE}, {"levelUnit", "dBu"},
        {"presets", PRESETS}, {"canReadPresets", false}, {"presetName", PRESET_NAME}, {"channelName", NAME},
        {"ranges", QJsonObject {
                {"in.gain", level}, {"out.gain", level}, {"out.delay", range(0, 680, 0.021, "ms")},
                {"in.gate.threshold", range(-90, 0, 0.5, "dBu")}, {"in.gate.attack", range(1, 999, 1, "ms")},
                {"in.gate.hold", range(10, 999, 1, "ms")}, {"in.gate.release", range(1, 3000, 1, "ms")},
                {"out.highPass.frequency", hz}, {"out.lowPass.frequency", hz}, {"out.eq.frequency", hz},
                {"out.eq.gain", range(-12, 12, 0.1, "dB")}, {"out.eq.q", range(0.4, 128, 0.1, "")},
                {"out.limiter.threshold", range(-90, 20, 0.5, "dBu")}, {"out.limiter.knee", range(0, 12, 1, "dB")},
                {"out.limiter.attack", range(1, 999, 1, "ms")}, {"out.limiter.release", range(10, 3000, 1, "ms")},
                {"testTone.frequency", range(20, 20000, 1, "Hz")}
            }},
        {"choices", QJsonObject {
                {"out.eq.type", QJsonArray::fromStringList(EQ_TYPES)}, {"out.highPass.type", QJsonArray::fromStringList(SLOPES)},
                {"out.lowPass.type", QJsonArray::fromStringList(SLOPES)}, {"out.limiter.ratio", QJsonArray::fromStringList(RATIOS)},
                {"testTone.signal", QJsonArray::fromStringList(TONES)}
            }}
    };
}

QJsonObject Mini4x4::rounded(const QJsonObject &state) const
{
    return decode(encode(state, {}));
}

QByteArray Mini4x4::ask(const QByteArray &payload, char answer, int timeout)
{
    if (!COMMANDS.contains(payload.at(0))) {
        throw Error("this command is not allowed");
    }
    m_transport->flush();
    m_transport->write(frame(payload));

    QElapsedTimer clock;
    clock.start();
    while (clock.elapsed() < timeout) {
        auto report = m_transport->read(std::max(1, timeout - static_cast<int>(clock.elapsed())));
        if (report.size() < 8 || !report.startsWith(QByteArray::fromHex("10020100"))) {
            continue;
        }
        auto size = byteAt(report, 4);
        if (size < 1 || size + 8 > report.size()) {
            continue;
        }
        char sum = report.at(4);
        for (int i = 0; i < size; ++i) {
            sum ^= report.at(5 + i);
        }
        // answers to an earlier question can still arrive
        if (sum == report.at(size + 7) && report.at(5) == answer) {
            return report.mid(5, size);
        }
    }
    throw Error(QString("the DSP does not answer to command %1").arg(byteAt(payload, 0), 2, 16, QChar('0')));
}

void Mini4x4::command(const QByteArray &payload, int timeout)
{
    ask(payload, ACK, timeout);
}

void Mini4x4::open()
{
    m_transport->open();
    // just after plugging in, the device needs a moment
    for (int attempt = 1;; ++attempt) {
        try {
            ask(QByteArray(1, 0x10), 0x10);
            break;
        } catch (const Error &) {
            if (attempt == 5) {
                throw;
            }
        }
    }
    auto model = text(ask(QByteArray(1, 0x13), 0x13).mid(1));
    if (model != MODEL) {
        throw Error(QString("the DSP is a \"%1\", only \"%2\" is supported").arg(model, MODEL));
    }
}

void Mini4x4::close()
{
    m_transport->close();
}

QJsonObject Mini4x4::read()
{
    QByteArray memory;
    for (char page = 0; page < PAGES; ++page) {
        auto data = ask(QByteArray(1, 0x27) + page, 0x24);
        if (data.size() != PAGE + 2 || data.at(1) != page) {
            throw Error("the DSP sent wrong settings");
        }
        memory.append(data.mid(2));
    }
    m_memory = memory;
    return decode(m_memory);
}

void Mini4x4::write(const QJsonObject &, const QJsonObject &to, bool limiterAllowed)
{
    // both sides encoded the same way, so that only real changes are sent and not a different notation of the device
    auto list = commands(encode(decode(m_memory), m_memory), encode(to, m_memory));
    for (const auto &payload : list) {
        if (payload.at(0) == 0x30 && !limiterAllowed) {
            throw Error("the limiter is locked");
        }
    }
    for (const auto &payload : list) {
        command(payload);
    }
}

Levels Mini4x4::levels()
{
    auto data = ask(QByteArray(1, 0x40), 0x40);
    if (data.size() != 28) {
        throw Error("the DSP sent wrong levels");
    }
    Levels result;
    for (int i = 0; i < INPUTS + OUTPUTS; ++i) {
        // 24 bits, linear, in the order middle, high, low
        auto p     = 1 + 3 * i;
        auto value = byteAt(data, p + 2) | byteAt(data, p) << 8 | byteAt(data, p + 1) << 16;
        // the 0 dB point of the original software, about 0.3 dB above 0 dBu
        auto level = value == 0 || value == 0xffffff ? NAN : 20 * std::log10(value / 20872.);
        (i < INPUTS ? result.inputs : result.outputs).append(level);
    }
    for (int i = 0; i < OUTPUTS; ++i) {
        result.limiting.append(byteAt(data, 25) >> i & 1);
    }
    result.clip = byteAt(data, 27) != 0;
    return result;
}

QStringList Mini4x4::presets()
{
    QStringList names;
    for (char i = 0; i < PRESETS; ++i) {
        auto name = text(ask(QByteArray(1, 0x29) + i, 0x29).mid(2));
        names.append(name == EMPTY_PRESET ? QString() : name);
    }
    return names;
}

int Mini4x4::activePreset()
{
    return byteAt(ask(QByteArray(1, 0x14), 0x14), 1);
}

QJsonObject Mini4x4::readPreset(int number)
{
    throw Error(QString("the DSP cannot show the content of preset %1 without recalling it").arg(number));
}

void Mini4x4::recallPreset(int number)
{
    command(QByteArray(1, 0x20) + static_cast<char>(number), 3000);
    read();
    command(QByteArray(1, 0x12), 1500);
    QThread::msleep(100);
}

void Mini4x4::storePreset(int number, const QString &name)
{
    if (number < 1 || number > PRESETS) {
        throw Error("the factory preset must never be overwritten");
    }
    command(QByteArray(1, 0x26) + bytes(name, PRESET_NAME, ' '));
    command(QByteArray(1, 0x21) + static_cast<char>(number), 5000);
    command(QByteArray(1, 0x12), 1500);
    QThread::msleep(100);
}

QByteArray Mini4x4::raw()
{
    return m_memory;
}

QJsonObject Mini4x4::fromRaw(const QByteArray &data) const
{
    return decode(data);
}

/// The device in memory

class FakeMini : public Transport
{
public:
    FakeMini() : m_memory(Mini4x4::MEMORY, 0), m_presets(PRESETS + 1)
    {
        m_memory[0] = m_memory[1] = static_cast<char>(0xff);
        m_memory.replace(2, PRESET_NAME, EMPTY_PRESET);
        for (int i = 0; i < 4; ++i) {
            auto p = input(i);
            m_memory.replace(p, 3, QByteArray("In") + static_cast<char>('A' + i));
            setWord(m_memory, p + GATE + 4, 9);
            setWord(m_memory, p + IN_GAIN, 280);
            m_memory[p + IN_LINK] = static_cast<char>(1 << i);
            p = output(i);
            m_memory.replace(p, 4, QByteArray("Out") + static_cast<char>('1' + i));
            m_memory[p + SOURCES] = m_memory[p + LINK] = static_cast<char>(1 << i);
            setWord(m_memory, p + LOW_PASS, 300);
            for (int j = 0; j < BANDS; ++j) {
                setWord(m_memory, p + EQ + 6 * j, 120);
                setWord(m_memory, p + EQ + 6 * j + 2, 30 + 40 * j);
                m_memory[p + EQ + 6 * j + 4] = 25;
            }
            setWord(m_memory, p + LIMITER + 2, 49);
            setWord(m_memory, p + LIMITER + 4, 499);
            setWord(m_memory, p + LIMITER + 6, 220);
            setWord(m_memory, p + GAIN, 280);
        }
        m_presets.fill(m_memory);
    }

    void open()  override {}
    void close() override {}
    void flush() override
    {
        m_answers.clear();
    }

    void write(const QByteArray &report) override
    {
        auto data = report.mid(5, byteAt(report, 4));
        if (Mini4x4::frame(data) != report) {
            return;
        }
        // a late answer to a question which nobody asked anymore
        if (data.at(0) != 0x40) {
            answer(QByteArray(1, 0x40) + QByteArray(27, 0));
        }
        auto answers = handle(byteAt(data, 0), data);
        answer(answers.isEmpty() ? QByteArray(1, ACK) : answers);
    }

    QByteArray read(int) override
    {
        return m_answers.isEmpty() ? QByteArray() : m_answers.takeFirst();
    }

private:
    void answer(const QByteArray &payload)
    {
        auto report = Mini4x4::frame(payload);
        report[2] = 1;
        report[3] = 0;
        m_answers.append(report.leftJustified(64, '\0'));
    }

    static QByteArray page(const QByteArray &memory, char answer, int number)
    {
        return QByteArray(1, answer) + static_cast<char>(number) + memory.mid(number * PAGE, PAGE);
    }

    QByteArray handle(int code, const QByteArray &data)
    {
        auto channel = data.size() > 1 ? byteAt(data, 1) : 0;
        auto isInput = channel < INPUTS;
        auto n       = isInput ? channel : channel - INPUTS;
        auto p       = isInput ? input(n) : output(n);
        auto put     = [this, &data](int position, int from, int size) {
            m_memory.replace(position, size, data.mid(from, size));
        };
        switch (code) {
        case 0x10:
            return QByteArray::fromHex("101e");
        case 0x13:
            return QByteArray(1, 0x13) + MODEL;
        case 0x14:
            return QByteArray(1, 0x14) + static_cast<char>(m_active);
        case 0x27:
            return page(m_memory, 0x24, channel);
        case 0x24:
            m_memory = m_presets[channel];
            break;
        case 0x29:
            return data + m_presets[channel + 1].mid(2, PRESET_NAME);
        case 0x40:
            // input 1 at 0 dBu
            return QByteArray(1, 0x40) + QByteArray::fromHex("510088") + QByteArray(24, 0);
        case 0x20:
            m_active = channel;
            m_memory = m_presets[channel];
            break;
        case 0x26:
            put(2, 1, PRESET_NAME);
            break;
        case 0x21:
            m_presets[channel] = m_memory;
            m_active = channel;
            break;
        case 0x30:
            put(p + LIMITER, 2, 8);
            break;
        case 0x31:
            put(p + LOW_PASS, 2, 2);
            put(p + LOW_PASS_TYPE, 4, 1);
            break;
        case 0x32:
            put(p + HIGH_PASS, 2, 2);
            put(p + HIGH_PASS_TYPE, 4, 1);
            break;
        case 0x33:
            put(p + EQ + 6 * byteAt(data, 2), 3, 6);
            setBit(m_memory, BAND_BYPASS + 2 * n, byteAt(data, 2), data.at(9));
            break;
        case 0x34:
            put(p + (isInput ? IN_GAIN : GAIN), 2, 2);
            break;
        case 0x35:
            setBit(m_memory, isInput ? IN_MUTE : OUT_MUTE, n, data.at(2));
            break;
        case 0x36:
            put(p + (isInput ? IN_INVERT : INVERT), 2, 1);
            break;
        case 0x38:
            put(p + DELAY, 2, 2);
            break;
        case 0x39:
            put(TONE, 1, 1);
            put(TONE_FREQUENCY, 2, 1);
            break;
        case 0x3a:
            put(p + SOURCES, 2, 1);
            break;
        case 0x3b:
            put(p + (isInput ? IN_LINK : LINK), 2, 1);
            break;
        case 0x3c:
            setBit(m_memory, EQ_BYPASS, n, data.at(2));
            break;
        case 0x3d:
            put(p, 2, NAME);
            break;
        case 0x3e:
            put(p + GATE, 2, 8);
            break;
        }
        return {};
    }

    QByteArray m_memory;
    QVector<QByteArray> m_presets;
    QList<QByteArray>   m_answers;
    int m_active = 0;
};

std::unique_ptr<Transport> fakeMini4x4()
{
    return std::make_unique<FakeMini>();
}

} // namespace dsp
