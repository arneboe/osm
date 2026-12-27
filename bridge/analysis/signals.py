"""Calculations from recorded signals (mic and reference), and from the log of the sound level. No access to OSM.

Curves are complex responses as in speaker.py. All responses follow the convention of a delay being exp(-j * 2 pi f t).
"""
from datetime import datetime

import numpy as np
from scipy.ndimage import uniform_filter1d
from scipy.signal import butter, csd, sosfilt, welch

from scipy.special import erfcinv

from speaker import db, quality

BEFORE = 1 / 16  # share of an impulse response which is reserved for what arrives before 0 ms


def smooth(power, per_octave=24):
    """Average over 1/24 octave, the narrower the lower the frequency."""
    n = len(power)
    k = np.arange(n)
    half = np.floor(k * (2 ** (0.5 / per_octave) - 1)).astype(int)
    total = np.concatenate([[0], np.cumsum(power)])
    low, high = k - half, np.minimum(k + half, n - 1) + 1
    return (total[high] - total[low]) / (high - low)


def coherence(signal, noise):
    """|gamma| as in OSM, for one window: 10 dB of signal to noise are 0.95."""
    signal, noise = np.maximum(smooth(signal), 0), smooth(noise)
    return np.sqrt(signal / np.maximum(signal + noise, 1e-30))


def calibrate(z, frequency, rows):
    """Takes the curve of the mic out: rows of Hz, dB, degrees. Constant beyond both ends, as OSM does it."""
    if not len(rows):
        return z
    f, gain, phase = np.asarray(rows, float).T
    return z * 10 ** (-np.interp(frequency, f, gain) / 20) * np.exp(-1j * np.radians(np.interp(frequency, f, phase)))


def from_noise(mic, reference, nfft):
    """Average in the complex plane (H1): noise which is not in the reference averages out, instead of raising the level."""
    if len(mic) < 2 * nfft:
        raise ValueError(f"The recording is too short, this resolution needs at least {2 * nfft} samples")
    settings = dict(window="hann", nperseg=nfft, noverlap=nfft // 2, detrend=False)
    _, xx = welch(reference, **settings)
    _, yy = welch(mic, **settings)
    _, xy = csd(reference, mic, **settings)
    z = (xy / np.maximum(xx, xx.max() * 1e-14))[:-1]
    # few windows always look somewhat coherent, this removes the bias
    windows = max(2.0, 2 * len(mic) / nfft - 1)
    gamma = np.clip((np.abs(xy) ** 2 / np.maximum(xx * yy, 1e-60) * windows - 1) / (windows - 1), 0, 1)[:-1]
    return z, coherence(gamma * yy[:-1], (1 - gamma) * yy[:-1])


def period_of(reference, expected):
    """Length of a repeated sweep in samples. The generator may be one sample longer or shorter than expected."""
    def difference(p):
        a, b = reference[:-p], reference[p:]
        return np.mean((a - b) ** 2) / max(np.mean(reference ** 2), 1e-30)

    lags = np.arange(expected - 3, expected + 4)
    errors = [difference(int(p)) for p in lags]
    best = int(np.argmin(errors))
    if errors[best] > 1e-3:
        raise ValueError("The sweep does not repeat exactly in the reference. Is the reference connected, and do generator and "
                         "measurement use the same interface?")
    return int(lags[best])


def from_sweeps(mic, reference, period, without=()):
    """Repeated sweeps, starting after at least one complete sweep. Returns the impulse response of one period (circular),
    the coherence on its frequencies, and one response per sweep."""
    n = len(mic) // period
    keep = [i for i in range(n) if i not in without]
    if len(keep) < 2:
        raise ValueError("At least two complete sweeps are needed")
    n = len(keep)
    m = np.fft.rfft(mic[:len(mic) // period * period].reshape(-1, period)[keep])
    r = np.fft.rfft(reference[:len(mic) // period * period].reshape(-1, period)[keep])
    power = np.sum(np.abs(r) ** 2, axis=0)
    # outside of the sweep there is nothing to divide by
    limit = 1e-6 * np.max(smooth(power))
    z = np.sum(m * r.conj(), axis=0) / np.maximum(power, limit)
    rest = np.sum(np.abs(m - z * r) ** 2, axis=0) / (n - 1)
    signal = np.abs(z) ** 2 * power / n - rest / n
    each = m * r.conj() / np.maximum(np.abs(r) ** 2, limit)
    return np.fft.irfft(z, period), coherence(signal, rest), each


def shorten(h, nfft):
    """Response with the resolution of an FFT with nfft points from a longer circular impulse response."""
    before = int(nfft * BEFORE)
    h = np.roll(h, before)[:nfft].copy()
    fade = nfft // 32
    ramp = 0.5 - 0.5 * np.cos(np.pi * (np.arange(fade) + 0.5) / fade)
    h[:fade] *= ramp
    h[-fade:] *= ramp[::-1]
    return np.fft.rfft(np.roll(h, -before))[:-1]


def transfer(mic, reference, rate, nfft, sweep=None, calibration=()):
    """Response on the points of OSM's FFT, coherence, a check of the single parts of the recording, and the impulse response."""
    f = np.arange(nfft // 2) * rate / nfft
    if sweep:
        period = period_of(reference, sweep)
        if period < nfft:
            raise ValueError("The sweep is shorter than the window of the FFT")
        h, gamma, each = from_sweeps(mic, reference, period)
        z = shorten(h, nfft)
        parts = [shorten(np.fft.irfft(x, period), nfft) for x in each]
        points = np.arange(len(gamma)) * rate / period
        check = quality(np.array(parts), np.array([np.interp(f, points, gamma)] * len(parts)), rate / nfft)
        # somebody talks or a door closes during one sweep: go on without it
        if check["disturbed"] and len(parts) - len(check["disturbed"]) >= 2:
            h, gamma, _ = from_sweeps(mic, reference, period, without=check["disturbed"])
            z = shorten(h, nfft)
            check["left_out"] = check["disturbed"]
        gamma = np.interp(f, points, gamma)
        long = np.fft.irfft(calibrate(np.fft.rfft(h), np.fft.rfftfreq(period, 1 / rate), calibration), period)
    else:
        z, gamma = from_noise(mic, reference, nfft)
        count = min(6, len(mic) // (2 * nfft))
        parts = [from_noise(m, r, nfft)[0] for m, r in zip(np.array_split(mic, count), np.array_split(reference, count))]
        check = quality(np.array(parts), np.array([gamma] * len(parts)), rate / nfft)
        long = None
    return dict(z=calibrate(z, f, calibration), coherence=gamma, quality=check, impulse=long)


def onset(h, rate):
    """Sample of the direct sound: the first one within 6 dB of the highest, on a scale of 1 ms."""
    envelope = np.sqrt(uniform_filter1d(h ** 2, max(1, int(rate / 1000)), mode="wrap"))
    return int(np.argmax(envelope > envelope.max() / 2))


def band_decay(h, rate, low, high):
    """Reverberation of one band after ISO 3382: backward integration, the noise at the end is left out and replaced by a
    continued decay. The filter runs backwards in time, so that its own ringing falls before the direct sound."""
    sos = butter(3, [low, high], "bandpass", fs=rate, output="sos")
    power = sosfilt(sos, h[::-1])[::-1] ** 2
    block = max(1, int(rate * 0.01))
    count = len(power) // block
    curve = power[:count * block].reshape(count, block).mean(axis=1)
    noise = curve[-max(3, count // 10):].mean()
    start = int(np.argmax(curve[:max(3, count // 2)]))
    depth = 10 * np.log10(max(curve[start] / max(noise, 1e-30), 1))

    # where the decay meets the noise: a line through the part which is clearly above it
    decibels = 10 * np.log10(np.maximum(uniform_filter1d(curve, 5), 1e-30))
    limit = 10 * np.log10(max(noise, 1e-30)) + 8
    below = np.flatnonzero(decibels[start:] < limit)
    end = start + (int(below[0]) if len(below) else count - start)
    if end - start < 5:
        return dict(range_db=depth, edt=None, t20=None, t30=None)
    slope = min(np.polyfit(np.arange(start, end), decibels[start:end], 1)[0], -1e-6)  # dB per block

    # the energy after the end: the decay without noise goes on with the slope of the line, a geometric series which starts one
    # block after the last kept one: S * (r + r^2 + ...) = S * r / (1 - r)
    kept = np.maximum(curve[start:end] - noise, 0)
    ratio = 10 ** (slope / 10)
    rest = max(10 ** (decibels[end - 1] / 10) - noise, 0) * ratio / (1 - ratio)
    energy = np.cumsum(np.append(kept, rest)[::-1])[::-1][:-1]
    decay = 10 * np.log10(np.maximum(energy / energy[0], 1e-30))
    seconds = np.arange(len(decay)) * block / rate

    def time(top, bottom, needed):
        m = (decay <= top) & (decay >= bottom)
        if depth < needed or m.sum() < 4 or decay[-1] > bottom:
            return None
        return float(-60 / np.polyfit(seconds[m], decay[m], 1)[0])

    return dict(range_db=depth, edt=time(0, -10, 20), t20=time(-5, -25, 35), t30=time(-5, -35, 45))


def ringing(h, rate, low=25, high=250, per_octave=12):
    """How long single frequencies ring: time in which 99 % of the energy is gone (20 dB, backward integration), in a narrow band
    around each. Room modes stand out as frequencies which ring longer than their neighbours. 'shortest' is what the narrow
    filter itself needs."""
    n = len(h)
    f = np.fft.fftfreq(n, 1 / rate)
    spectrum = np.fft.fft(h)
    k = np.arange(np.ceil(np.log2(low / 1000) * per_octave), np.log2(high / 1000) * per_octave + 1e-6)
    rows = []
    for centre in 1000 * 2 ** (k / per_octave):
        width = centre * 0.06  # standard deviation of the filter in Hz
        envelope = 2 * np.abs(np.fft.ifft(spectrum * np.exp(-0.5 * ((f - centre) / width) ** 2)))
        peak = int(np.argmax(envelope[:n // 2]))
        noise = np.mean(envelope[int(n * 0.8):int(n * 0.9)] ** 2)
        energy = np.cumsum((envelope[peak:int(n * 0.8)] ** 2 - noise)[::-1])[::-1]
        enough = envelope[peak] ** 2 > 400 * noise
        ms = np.argmax(energy < energy[0] / 100) / rate * 1000 if enough else np.nan
        rows.append(dict(Hz=centre, level=float(db(envelope[peak])), ms=float(ms), cycles=float(ms * centre / 1000),
                         shortest=float(erfcinv(0.01) / (2 * np.pi * width) * 1000)))
    ms = np.array([r["ms"] for r in rows])
    for i, r in enumerate(rows):
        r["mode"] = bool(np.isfinite(ms[i]) and ms[i] == np.nanmax(ms[max(0, i - 2):i + 3]) and ms[i] > 1.5 * r["shortest"]
                         and ms[i] > 1.7 * np.nanmedian(ms[max(0, i - per_octave):i + per_octave + 1]))
        if not np.isfinite(ms[i]):
            r["ms"] = r["cycles"] = None  # too much noise
    return rows


def octaves(h, rate):
    """Reverberation time per octave, h begins with the direct sound."""
    result = []
    for centre in 1000.0 * 2.0 ** np.arange(-4, 4):
        if centre * 1.42 < rate / 2:
            entry = dict(Hz=centre, **band_decay(h, rate, centre / np.sqrt(2), centre * np.sqrt(2)))
            # scatter of T20 from one place to the next in a diffuse room, seen in simulations: 8 % at 125 Hz and 1 s
            entry["scatter"] = 0.8 / np.sqrt(0.707 * centre * entry["t20"]) if entry["t20"] else None
            result.append(entry)
    return result


def decay(h, rate):
    """h: impulse response with the direct sound anywhere, circular."""
    h = np.roll(h, int(0.05 * rate) - onset(h, rate))
    return dict(seconds=len(h) / rate, octaves=octaves(h, rate), ringing=ringing(h, rate))


def limiter(series):
    """What a limiter reacts to. series: name -> list of (mic, reference) at rising level, through the limiter.

    The level before the limiter is known from the reference and the gain at low level. A limiter for the average starts at the
    same RMS for every signal, one for the peak at the same peak, so it starts earlier for a signal with high peaks. Compared at
    3 dB of reduction. Only clear with a short attack and a long release, with others a detector for peaks follows the average.
    """
    rms = lambda x: 10 * np.log10(max(np.mean(np.square(x)), 1e-20))
    result = {}
    for name, steps in series.items():
        into = np.array([rms(r) for _, r in steps])
        out = np.array([rms(m) for m, _ in steps])
        order = np.argsort(into)
        gain = (out - into)[order]
        quiet = float(gain[:2].mean())
        first = steps[order[0]][0]
        less = quiet - gain
        crest = 10 * np.log10(np.max(np.square(first))) - rms(first)
        entry = dict(gain=quiet, crest=float(crest), rows=[dict(before=a + quiet, reduction=b) for a, b in zip(into[order], less)])
        if abs(gain[1] - gain[0]) > 0.5:
            entry["problem"] = "the gain already changes between the two quietest steps: noise, or the limiter works all the time"
        if "problem" not in entry:
            for key, amount in (("onset", 1), ("at_3db", 3)):
                over = np.flatnonzero(less >= amount)
                if len(over) and over[0] > 0:
                    i = over[0]
                    entry[key] = float(np.interp(amount, less[i - 1:i + 1], into[order][i - 1:i + 1]) + quiet)
        result[name] = entry
    a, b = result["sweep"], result["noise"]
    if "at_3db" in a and "at_3db" in b:
        result["difference"] = a["at_3db"] - b["at_3db"]
        result["reacts_to"] = "average" if result["difference"] < 1.2 else "peak" if result["difference"] > 4 else "between"
    return result


def sound_level(text, now=None, correction_a=0.0, correction_c=0.0, limit=99.0):
    """Averages after DIN 15905-5 from the log which OSM writes: half hours from the full and the half hour.

    The corrections are the difference between the loudest place of the audience and the mic.
    """
    rows = [line.split(",") for line in text.splitlines()[1:] if line.count(",") == 2]
    if not rows:
        raise ValueError("The log does not contain any levels yet")
    times = np.array([datetime.fromisoformat(r[0]).timestamp() for r in rows])
    a = np.array([float(r[1]) for r in rows]) + correction_a
    c = np.array([float(r[2]) for r in rows]) + correction_c
    zone = datetime.fromisoformat(rows[-1][0]).tzinfo
    clock = lambda t: datetime.fromtimestamp(t, zone).strftime("%H:%M")
    average = lambda x: float(10 * np.log10(np.mean(10 ** (x / 10))))
    # time zones differ by half hours at most places, so this is right on the clock too
    block = np.floor(times / 1800)
    blocks = [dict(start=clock(b * 1800), LAeq=average(a[block == b]), LCpeak=float(c[block == b].max()),
                   seconds=int((block == b).sum())) for b in np.unique(block)]
    last = times[-1]
    recent = times > last - 1800
    present = block == block[-1]
    left = 1800 - int(last + 1 - block[-1] * 1800)
    result = dict(blocks=blocks, now=dict(LAeq_1s=float(a[-1]), LAeq_last_minute=average(a[times > last - 60]),
                                          LAeq_last_30min=average(a[recent]), seconds_in_last_30min=int(recent.sum()),
                                          LCpeak_highest=float(c.max()), age=None if now is None else now - last))
    # what is still possible until the end of this half hour. Seconds without a value count as silence
    energy = 10 ** (limit / 10) * 1800 - np.sum(10 ** (a[present] / 10))
    result["rest"] = dict(seconds=left, allowed=float(10 * np.log10(energy / left)) if energy > 0 and left else None,
                          exceeded=bool(energy <= 0))
    return result
