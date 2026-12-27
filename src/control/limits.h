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
#ifndef CONTROL_LIMITS_H
#define CONTROL_LIMITS_H

#include <memory>

#include <QJsonObject>
#include <QObject>
#include <QStringList>

class SourceList;

namespace control {

/**
 * Limits for noise started by Claude. They belong to the project and are stored in its file,
 * in the section "claudeControl". A project without this section gets the default limits.
 */
class Limits : public QObject
{
    Q_OBJECT

    //! highest generator level, dBFS
    Q_PROPERTY(double ceiling READ ceiling WRITE setCeiling NOTIFY changed)
    //! level at which the fade-in begins, dBFS
    Q_PROPERTY(double startLevel READ startLevel WRITE setStartLevel NOTIFY changed)
    //! speed of the fade-in, dB per second
    Q_PROPERTY(double fadeRate READ fadeRate WRITE setFadeRate NOTIFY changed)
    //! highest level at the microphone, dB(A) slow. Needs a level-calibrated microphone
    Q_PROPERTY(double maxLevel READ maxLevel WRITE setMaxLevel NOTIFY changed)
    //! longest noise per start, seconds
    Q_PROPERTY(double maxDuration READ maxDuration WRITE setMaxDuration NOTIFY changed)
    //! allowed generator types, names as in Generator::types
    Q_PROPERTY(QStringList allowedTypes READ allowedTypes WRITE setAllowedTypes NOTIFY changed)

public:
    explicit Limits(std::shared_ptr<SourceList> sourceList, QObject *parent = nullptr);

    double ceiling() const
    {
        return m_values.ceiling;
    }
    void setCeiling(double value);

    double startLevel() const
    {
        return m_values.startLevel;
    }
    void setStartLevel(double value);

    double fadeRate() const
    {
        return m_values.fadeRate;
    }
    void setFadeRate(double value);

    double maxLevel() const
    {
        return m_values.maxLevel;
    }
    void setMaxLevel(double value);

    double maxDuration() const
    {
        return m_values.maxDuration;
    }
    void setMaxDuration(double value);

    QStringList allowedTypes() const
    {
        return m_values.allowedTypes;
    }
    void setAllowedTypes(const QStringList &types);

    //! back to the default limits
    Q_INVOKABLE void reset();

    //! the limits as stored in the project
    QJsonObject values() const;
    //! the limits which a project with this section "limits" would get, also defaults and clamping
    static QJsonObject valuesFrom(const QJsonObject &section);

signals:
    void changed();

private:
    struct Values {
        double ceiling     = -12;
        double startLevel  = -50;
        double fadeRate    = 4;
        double maxLevel    = 85;
        double maxDuration = 60;
        QStringList allowedTypes {"Pink", "Music-Noise", "SineSweep"};
    };

    static Values parse(const QJsonObject &section);
    static QJsonObject toJson(const Values &values);
    void set(double &member, double value, double min, double max);
    void load();
    void store();

    Values m_values;
    std::shared_ptr<SourceList> m_sourceList;
};

} // namespace control

#endif // CONTROL_LIMITS_H
