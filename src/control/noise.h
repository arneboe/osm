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
#ifndef CONTROL_NOISE_H
#define CONTROL_NOISE_H

#include <memory>

#include <QElapsedTimer>
#include <QJsonObject>
#include <QObject>
#include <QTimer>

class Generator;

namespace control {

class Limits;

/**
 * Noise started by Claude: fade-in, time limit, dead man's switch and the limits of the project.
 * Does nothing while the user works with the generator.
 *
 * The fade is an additional attenuation in the audio thread. It expires on its own: if this object does
 * not renew it because the GUI thread hangs, the audio thread goes silent.
 */
class Noise : public QObject
{
    Q_OBJECT

public:
    Noise(std::shared_ptr<Generator> generator, Limits *limits, QObject *parent = nullptr);

    //! level (dBFS), duration (s), optional: type (name), channels. Throws NeedsApproval if a limit is exceeded
    QJsonObject start(const QJsonObject &params, const QStringList &approved = {});
    //! fades out quickly. Also turns off a generator which the user has started
    void stop(const QString &reason);
    //! off without fading
    void stopNow(const QString &reason);
    //! has to be called regularly while the noise runs, otherwise it stops
    void heartbeat();

    bool isRunning() const
    {
        return m_running;
    }
    QJsonObject status() const;
    //! for the user interface, empty if there is no noise by Claude
    QString text() const;

signals:
    void changed();
    //! the noise has ended: after stop() and its fade-out, at once by stopNow(), or by a limit
    void ended(QString reason);

private:
    static constexpr int   TICK           = 50;    //!< ms
    static constexpr int   HEARTBEAT      = 5000;  //!< ms without a sign of life until the noise stops
    static constexpr int   FADE_VALID     = 3000;  //!< ms until the audio thread goes silent on its own
    static constexpr float FADE_OUT_STEP  = 10;    //!< dB per tick
    static constexpr float FADE_OUT_END   = -90;   //!< dBFS

    void tick();
    void finish(const QString &reason);
    void setCurrent(double level);
    double secondsLeft() const;

    std::shared_ptr<Generator> m_generator;
    Limits *m_limits;
    QTimer  m_timer;
    QElapsedTimer m_clock, m_heartbeat, m_tick;

    bool    m_running  = false;
    bool    m_stopping = false;
    double  m_level    = 0;     //!< requested level, dBFS
    bool    m_louder   = false; //!< the user has allowed this level although it is above the limit
    double  m_current  = 0;     //!< level at the moment, dBFS
    double  m_duration = 0;     //!< s
    float   m_userGain = 0;     //!< level control of the user, restored afterwards
    QString m_reason;
};

} // namespace control

#endif // CONTROL_NOISE_H
