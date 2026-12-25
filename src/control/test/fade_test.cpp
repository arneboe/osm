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
// Checks the fade in the audio data of the generator, without a sound card.
// Not part of the application. Is linked with all object files of OSM except main.obj.
#include <cmath>
#include <cstdio>
#include <vector>

#include <QApplication>
#include <QThread>

#include "generator/generatorthread.h"
#include "generator/whitenoise.h"

static int failed = 0;

static void check(const char *what, bool ok, double value)
{
    std::printf("%s %s: %.2f\n", ok ? "ok  " : "FAIL", what, value);
    failed += !ok;
}

//! level of channel 0 in dB, 2 channels
static double rms(OutputDevice *source, double *otherChannel = nullptr)
{
    std::vector<float> data(2 * 48000);
    source->readData(reinterpret_cast<char *>(data.data()), static_cast<qint64>(data.size() * sizeof(float)));
    double sum = 0, other = 0;
    for (size_t i = 0; i < data.size(); i += 2) {
        sum   += data[i] * data[i];
        other += data[i + 1] * data[i + 1];
    }
    if (otherChannel) {
        *otherChannel = other;
    }
    return 10 * std::log10(sum / (data.size() / 2) + 1e-30);
}

int main(int argc, char *argv[])
{
    QApplication app(argc, argv);
    GeneratorThread thread(nullptr);
    QMetaObject::invokeMethod(&thread, &GeneratorThread::init, Qt::BlockingQueuedConnection);
    auto noise = thread.findChild<WhiteNoise *>();
    if (!noise) {
        std::puts("FAIL no generator");
        thread.quit();
        thread.wait();
        return 1;
    }
    QMetaObject::invokeMethod(&thread, [&]() {
        thread.setChannels({0});
        noise->setChanelCount(2);
        noise->setGain(-12);
    }, Qt::BlockingQueuedConnection);

    // white noise with peak level L has an RMS of L - 4.77 dB
    const double full = -12 - 4.77;
    double other = 1;
    auto level = rms(noise, &other);
    check("no fade: unchanged", std::fabs(level - full) < 0.2, level);
    check("channel which is not selected is silent", other == 0, other);

    thread.setFade(-38, 500);
    level = rms(noise);
    check("fade -38 dB", std::fabs(level - (full - 38)) < 0.2, level);

    thread.setFade(0, 500);
    level = rms(noise);
    check("fade finished", std::fabs(level - full) < 0.2, level);

    QThread::msleep(600);
    level = rms(noise);
    check("not renewed: silent", level < -200, level);

    thread.setFade(0, 0);
    level = rms(noise);
    check("switched off: unchanged for the user", std::fabs(level - full) < 0.2, level);

    thread.quit();
    thread.wait();
    return failed;
}
