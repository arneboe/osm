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
#ifndef DSP_DEVICE_H
#define DSP_DEVICE_H

#include <QByteArray>
#include <QJsonObject>
#include <QStringList>
#include <QVector>

#include "dsp/state.h"

namespace dsp {

struct Levels {
    QVector<double> inputs, outputs;    //!< in the unit of the description, NaN: nothing
    QVector<bool>   limiting;           //!< per output
    bool            clip = false;       //!< at least one input
};

/**
 * Driver of a DSP. A new device needs a new driver and nothing else.
 *
 * All functions except description() and rounded() are called in a thread of their own and may take a while.
 * They throw Error if the device does not do what it should.
 */
class Device
{
public:
    virtual ~Device() = default;

    /**
     * What the device can do. The user interface and Claude work with this description:
     *
     *   {"name", "sampleRate", "levelUnit", "presets": number, "canReadPresets": bool, "presetName": length, "channelName": length,
     *    "ranges":  {"out.gain": {"min", "max", "step", "unit"}, "out.eq.frequency": ...},
     *    "choices": {"out.eq.type": ["peak", ...], ...}}
     *
     * Has to be thread safe.
     */
    virtual QJsonObject description() const = 0;
    //! the closest state which the device can have. Has to be thread safe
    virtual QJsonObject rounded(const QJsonObject &state) const = 0;

    virtual void        open()  = 0;
    virtual void        close() = 0;
    virtual QJsonObject read()  = 0;
    //! sends what differs. If the limiter is locked, a difference there is an error
    virtual void        write(const QJsonObject &from, const QJsonObject &to, bool limiterAllowed) = 0;
    virtual Levels      levels() = 0;

    //! names of the presets, empty name: free. Presets count from 1
    virtual QStringList presets() = 0;
    //! 0: factory preset
    virtual int         activePreset() = 0;
    //! content of a preset without recalling it. Must not change anything, only if the description has "canReadPresets"
    virtual QJsonObject readPreset(int number) = 0;
    virtual void        recallPreset(int number) = 0;
    virtual void        storePreset(int number, const QString &name) = 0;

    //! complete memory in the format of the device, for a backup
    virtual QByteArray  raw()
    {
        return {};
    }
    //! the state in such a backup. Has to be thread safe
    virtual QJsonObject fromRaw(const QByteArray &) const
    {
        return {};
    }
};

} // namespace dsp

#endif // DSP_DEVICE_H
