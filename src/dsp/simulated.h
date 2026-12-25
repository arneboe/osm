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
#ifndef DSP_SIMULATED_H
#define DSP_SIMULATED_H

#include "dsp/device.h"

namespace dsp {

/**
 * A DSP that exists only in memory, for tests and for trying things out.
 * Its numbers of channels, bands and presets are different from the real ones on purpose.
 */
class Simulated : public Device
{
public:
    Simulated();

    QJsonObject description() const override;
    QJsonObject rounded(const QJsonObject &state) const override;

    void        open() override {}
    void        close() override {}
    QJsonObject read() override;
    void        write(const QJsonObject &from, const QJsonObject &to, bool limiterAllowed) override;
    Levels      levels() override;

    QStringList presets() override;
    int         activePreset() override;
    QJsonObject readPreset(int number) override;
    void        recallPreset(int number) override;
    void        storePreset(int number, const QString &name) override;

private:
    struct Preset {
        QString     name;
        QJsonObject state;
    };
    QJsonObject     m_state;
    QVector<Preset> m_presets;
    int             m_active = 0;
};

} // namespace dsp

#endif // DSP_SIMULATED_H
