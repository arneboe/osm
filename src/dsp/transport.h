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
#ifndef DSP_TRANSPORT_H
#define DSP_TRANSPORT_H

#include <memory>

#include <QByteArray>

namespace dsp {

/**
 * Connection to a device, separate from the driver: one report out, reports in.
 */
class Transport
{
public:
    virtual ~Transport() = default;
    //! throws Error if the device is not there or used by another program
    virtual void       open()  = 0;
    virtual void       close() = 0;
    //! throws away what has arrived until now
    virtual void       flush() = 0;
    virtual void       write(const QByteArray &report) = 0;
    //! empty after the time is up
    virtual QByteArray read(int timeout) = 0;
};

//! USB HID device with reports of 64 bytes. Only available in Windows at the moment
std::unique_ptr<Transport> hidTransport(unsigned short vendor, unsigned short product);

} // namespace dsp

#endif // DSP_TRANSPORT_H
