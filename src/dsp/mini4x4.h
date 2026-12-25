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
#ifndef DSP_MINI4X4_H
#define DSP_MINI4X4_H

#include <memory>

#include <QElapsedTimer>

#include "dsp/device.h"
#include "dsp/transport.h"

namespace dsp {

/**
 * the t.racks DSP 4x4 Mini by USB.
 *
 * The protocol was documented by the projects miniDSP-Linux (https://github.com/IMBArator/miniDSP-Linux, GPLv3)
 * and DSP4x4-Studio (https://github.com/Darkmind64/DSP4x4-Studio, MIT).
 *
 * Only the commands in COMMANDS can be sent, see there for a trap in the documentation. Bootloader, factory reset, raw memory and PIN are missing on
 * purpose, they can erase the presets or lock the device for good.
 */
class Mini4x4 : public Device
{
public:
    explicit Mini4x4(std::unique_ptr<Transport> transport);

    static constexpr unsigned short VENDOR = 0x0168, PRODUCT = 0x0821;
    static constexpr int MEMORY = 450;      //!< bytes of the active settings

    static QJsonObject decode(const QByteArray &memory);
    //! memory with the settings of the state. Everything else is taken from the given memory
    static QByteArray  encode(const QJsonObject &state, QByteArray memory);
    //! commands which turn one memory into the other, louder things last
    static QVector<QByteArray> commands(const QByteArray &from, const QByteArray &to);
    static QByteArray  frame(const QByteArray &payload);

    QJsonObject description() const override;
    QJsonObject rounded(const QJsonObject &state) const override;

    void        open() override;
    void        close() override;
    QJsonObject read() override;
    void        write(const QJsonObject &from, const QJsonObject &to, bool limiterAllowed) override;
    Levels      levels() override;

    QStringList presets() override;
    int         activePreset() override;
    QJsonObject readPreset(int number) override;
    void        recallPreset(int number) override;
    void        storePreset(int number, const QString &name) override;
    QByteArray  raw() override;
    QJsonObject fromRaw(const QByteArray &data) const override;

private:
    //! sends a command and returns the answer, which has to begin with the given byte
    QByteArray ask(const QByteArray &payload, char answer, int timeout = 500);
    void       command(const QByteArray &payload, int timeout = 500);

    std::unique_ptr<Transport> m_transport;
    QByteArray m_memory;
};

//! the device at protocol level, only in memory. For tests of the driver
std::unique_ptr<Transport> fakeMini4x4();

} // namespace dsp

#endif // DSP_MINI4X4_H
