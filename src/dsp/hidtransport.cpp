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
#include "dsp/transport.h"

#include "dsp/state.h"

#ifdef Q_OS_WIN

#include <windows.h>
#include <setupapi.h>
extern "C" {
#include <hidsdi.h>
}

#include <vector>

namespace dsp {

static const DWORD REPORT = 65; // report id 0 and 64 bytes

class HidTransport : public Transport
{
public:
    HidTransport(unsigned short vendor, unsigned short product) : m_vendor(vendor), m_product(product) {}

    ~HidTransport() override
    {
        HidTransport::close();
    }

    void open() override
    {
        // the same name as in miniDSP-Linux, so that these programs notice each other
        auto name = QString("Local\\minidsp-hid-%1-%2").arg(m_vendor, 4, 16, QChar('0')).arg(m_product, 4, 16, QChar('0'));
        m_mutex   = CreateMutexW(nullptr, TRUE, reinterpret_cast<LPCWSTR>(name.utf16()));
        if (!m_mutex || GetLastError() == ERROR_ALREADY_EXISTS) {
            close();
            throw Error("the DSP is used by another program");
        }
        auto path = find();
        if (path.empty()) {
            close();
            throw Error("no DSP found on USB");
        }
        m_file = CreateFileW(path.c_str(), GENERIC_READ | GENERIC_WRITE, FILE_SHARE_READ | FILE_SHARE_WRITE, nullptr,
                             OPEN_EXISTING, FILE_FLAG_OVERLAPPED, nullptr);
        if (m_file == INVALID_HANDLE_VALUE) {
            close();
            throw Error("the DSP cannot be opened, another program may be using it");
        }
        m_event = CreateEventW(nullptr, TRUE, FALSE, nullptr);
    }

    void close() override
    {
        if (m_file != INVALID_HANDLE_VALUE) {
            CloseHandle(m_file);
            m_file = INVALID_HANDLE_VALUE;
        }
        if (m_event) {
            CloseHandle(m_event);
            m_event = nullptr;
        }
        if (m_mutex) {
            CloseHandle(m_mutex);
            m_mutex = nullptr;
        }
    }

    void flush() override
    {
        HidD_FlushQueue(m_file);
    }

    void write(const QByteArray &report) override
    {
        auto data = QByteArray(1, 0) + report;
        data.append(QByteArray(REPORT - data.size(), 0));
        if (transfer(data, 1000, true) != REPORT) {
            throw Error("the connection to the DSP is lost");
        }
    }

    QByteArray read(int timeout) override
    {
        QByteArray data(REPORT, 0);
        auto count = transfer(data, timeout, false);
        return count > 1 ? data.mid(1, static_cast<int>(count) - 1) : QByteArray();
    }

private:
    //! number of bytes, 0 after the time is up
    DWORD transfer(QByteArray &data, int timeout, bool out)
    {
        OVERLAPPED overlapped = {};
        overlapped.hEvent     = m_event;
        ResetEvent(m_event);
        auto size = static_cast<DWORD>(data.size());
        auto done = out ? WriteFile(m_file, data.constData(), size, nullptr, &overlapped)
                    : ReadFile(m_file, data.data(), size, nullptr, &overlapped);
        if (!done && GetLastError() != ERROR_IO_PENDING) {
            throw Error("the connection to the DSP is lost");
        }
        DWORD count = 0;
        if (WaitForSingleObject(m_event, static_cast<DWORD>(timeout)) != WAIT_OBJECT_0) {
            CancelIoEx(m_file, &overlapped);
            // wait for the end, because Windows writes into the buffer until then
            return GetOverlappedResult(m_file, &overlapped, &count, TRUE) ? count : 0;
        }
        if (!GetOverlappedResult(m_file, &overlapped, &count, TRUE)) {
            throw Error("the connection to the DSP is lost");
        }
        return count;
    }

    std::wstring find() const
    {
        GUID guid;
        HidD_GetHidGuid(&guid);
        auto devices = SetupDiGetClassDevsW(&guid, nullptr, nullptr, DIGCF_PRESENT | DIGCF_DEVICEINTERFACE);
        if (devices == INVALID_HANDLE_VALUE) {
            return {};
        }
        std::wstring result;
        SP_DEVICE_INTERFACE_DATA item = {};
        item.cbSize = sizeof(item);
        for (DWORD i = 0; result.empty() && SetupDiEnumDeviceInterfaces(devices, nullptr, &guid, i, &item); ++i) {
            DWORD size = 0;
            SetupDiGetDeviceInterfaceDetailW(devices, &item, nullptr, 0, &size, nullptr);
            std::vector<char> buffer(size);
            auto detail    = reinterpret_cast<SP_DEVICE_INTERFACE_DETAIL_DATA_W *>(buffer.data());
            detail->cbSize = sizeof(*detail);
            if (!size || !SetupDiGetDeviceInterfaceDetailW(devices, &item, detail, size, nullptr, nullptr)) {
                continue;
            }
            // without access rights, this also works for keyboards and mice
            auto file = CreateFileW(detail->DevicePath, 0, FILE_SHARE_READ | FILE_SHARE_WRITE, nullptr, OPEN_EXISTING, 0, nullptr);
            if (file == INVALID_HANDLE_VALUE) {
                continue;
            }
            HIDD_ATTRIBUTES attributes = {};
            attributes.Size = sizeof(attributes);
            if (HidD_GetAttributes(file, &attributes) && attributes.VendorID == m_vendor && attributes.ProductID == m_product) {
                result = detail->DevicePath;
            }
            CloseHandle(file);
        }
        SetupDiDestroyDeviceInfoList(devices);
        return result;
    }

    unsigned short m_vendor, m_product;
    HANDLE m_file  = INVALID_HANDLE_VALUE;
    HANDLE m_event = nullptr;
    HANDLE m_mutex = nullptr;
};

std::unique_ptr<Transport> hidTransport(unsigned short vendor, unsigned short product)
{
    return std::make_unique<HidTransport>(vendor, product);
}

} // namespace dsp

#else

namespace dsp {

std::unique_ptr<Transport> hidTransport(unsigned short, unsigned short)
{
    throw Error("the connection by USB is only built for Windows");
}

} // namespace dsp

#endif
