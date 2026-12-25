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
#include "control/noise.h"

#include <algorithm>
#include <cmath>

#include <QJsonArray>

#include "audio/client.h"
#include "control/approval.h"
#include "control/limits.h"
#include "control/objectaccess.h"
#include "generator/generator.h"

namespace control {

Noise::Noise(std::shared_ptr<Generator> generator, Limits *limits, QObject *parent) : QObject(parent),
    m_generator(std::move(generator)), m_limits(limits)
{
    m_timer.setInterval(TICK);
    m_timer.setTimerType(Qt::PreciseTimer);
    connect(&m_timer, &QTimer::timeout, this, &Noise::tick);
    // new limits apply immediately, also to a level which was allowed before
    connect(m_limits, &Limits::changed, this, [this]() {
        m_louder = false;
    });
}

QJsonObject Noise::start(const QJsonObject &params, const QStringList &approved)
{
    if (!m_running && m_generator->getEnabled()) {
        throw Error("the user has already turned on the generator, stop it first");
    }
    if (m_stopping) {
        throw Error("the noise is just fading out, try again in a second");
    }

    if (!m_generator->missingDevice().isEmpty()) {
        throw Error(QString("the selected output device \"%1\" is not available, and nothing plays on another one instead. Check the "
                            "interface, or select a device with deviceId of the target generator").arg(m_generator->missingDevice()));
    }

    auto level    = params["level"].toDouble(NAN);
    auto duration = params["duration"].toDouble(NAN);
    if (!std::isfinite(level) || !std::isfinite(duration) || duration <= 0) {
        throw Error("level (dBFS) and duration (s) are required");
    }
    auto types = m_generator->getAvailableTypes().toStringList();
    auto type  = params["type"].toString(types.value(m_generator->getType()));
    auto index = types.indexOf(type);
    if (index < 0) {
        throw Error("unknown signal " + type + ", possible: " + types.join(", "));
    }

    auto channels = m_generator->channels();
    if (params.contains("channels")) {
        channels.clear();
        for (const auto &channel : params["channels"].toArray()) {
            channels.insert(channel.toInt());
        }
    }
    if (channels.isEmpty()) {
        throw Error("no output channel is selected");
    }
    if (m_running && (index != m_generator->getType() || channels != m_generator->channels())) {
        throw Error("stop the noise before changing signal or channels");
    }

    QStringList beyond;
    if (level > m_limits->ceiling()) {
        beyond.append(tr("Noise with %1 dBFS, limit: %2 dBFS").arg(level).arg(m_limits->ceiling()));
    }
    if (duration > m_limits->maxDuration()) {
        beyond.append(tr("Noise for %1 s, limit: %2 s").arg(duration).arg(m_limits->maxDuration()));
    }
    if (!m_limits->allowedTypes().contains(type)) {
        beyond.append(tr("Signal %1, allowed: %2").arg(type, m_limits->allowedTypes().join(", ")));
    }
    NeedsApproval::require(beyond, approved);
    m_louder = level > m_limits->ceiling();

    if (!m_running) {
        m_userGain = m_generator->gain();
        m_level    = level;
        m_running  = true;
        m_reason.clear();
        // attenuate first, then turn on
        setCurrent(std::min(level, m_limits->startLevel()));
        m_generator->setGain(static_cast<float>(level));
        m_generator->setType(index);
        m_generator->setChannels(channels);
        m_generator->waitForSetters();
        m_generator->setEnabled(true);
    } else {
        // louder: fade in from the current level. Quieter: immediately
        auto current = std::min(level, m_current);
        m_generator->setFade(-120, FADE_VALID);
        m_level = level;
        m_generator->setGain(static_cast<float>(level));
        m_generator->waitForSetters();
        setCurrent(current);
    }
    m_generator->waitForSetters();

    m_duration = duration;
    m_clock.start();
    m_heartbeat.start();
    m_tick.start();
    m_timer.start();
    emit changed();

    auto result = status();
    result["fadeIn"] = std::max(0., (m_level - m_current) / m_limits->fadeRate());
    return result;
}

void Noise::setCurrent(double level)
{
    m_current = level;
    m_generator->setFade(static_cast<float>(level - m_level), FADE_VALID);
}

void Noise::heartbeat()
{
    m_heartbeat.start();
}

void Noise::tick()
{
    if (!m_generator->getEnabled()) {
        finish("the generator was turned off by the user or because of a device error");
        return;
    }
    auto seconds = m_tick.restart() / 1000.;

    if (m_stopping) {
        setCurrent(m_current - FADE_OUT_STEP);
        if (m_current <= FADE_OUT_END) {
            finish(m_reason);
        }
        return;
    }
    if (secondsLeft() <= 0) {
        stop("time is up");
        return;
    }
    if (m_heartbeat.elapsed() > HEARTBEAT) {
        stop("no sign of life from the bridge");
        return;
    }
    // if the limits were tightened in the meantime, they apply immediately
    auto goal = m_louder ? m_level : std::min(m_level, m_limits->ceiling());
    // a pause of the GUI thread must not become a jump in level
    auto step = m_limits->fadeRate() * std::min(seconds, 0.25);
    setCurrent(std::min(goal, m_current + step));
    emit changed();
}

void Noise::stop(const QString &reason)
{
    if (!m_running) {
        m_generator->setEnabled(false);
        m_generator->waitForSetters();
        return;
    }
    if (!m_stopping) {
        m_stopping = true;
        m_reason   = reason;
    }
}

void Noise::stopNow(const QString &reason)
{
    if (m_running) {
        finish(reason);
    } else {
        m_generator->setEnabled(false);
    }
}

void Noise::finish(const QString &reason)
{
    m_timer.stop();
    m_running  = false;
    m_stopping = false;
    m_reason   = reason;

    m_generator->setEnabled(false);
    // give the level control back, unless the user has moved it
    if (std::fabs(m_generator->gain() - m_level) < 0.01) {
        m_generator->setGain(m_userGain);
    }
    m_generator->waitForSetters();
    m_generator->setFade(0);

    emit changed();
    emit ended(reason);
}

double Noise::secondsLeft() const
{
    return m_running ? std::max(0., m_duration - m_clock.elapsed() / 1000.) : 0;
}

QJsonObject Noise::status() const
{
    QJsonObject result {{"running", m_running}};
    if (m_running) {
        result["device"]      = audio::Client::getInstance()->deviceName(m_generator->deviceId());
        result["level"]       = m_level;
        result["current"]     = std::round(m_current * 10) / 10;
        result["secondsLeft"] = std::round(secondsLeft() * 10) / 10;
    } else if (!m_reason.isEmpty()) {
        result["ended"] = m_reason;
    }
    return result;
}

QString Noise::text() const
{
    if (!m_running) {
        return {};
    }
    auto type = m_generator->getAvailableTypes().toStringList().value(m_generator->getType());
    return QString("%1, %2 dBFS, %3 s").arg(type).arg(std::round(m_current)).arg(std::ceil(secondsLeft()));
}

} // namespace control
