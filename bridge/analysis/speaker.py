"""Calculations for tuning speakers. No access to OSM, so everything here is tested without it.

A curve is a complex response on the points of a real FFT: point k is k * step Hz, starting at 0 Hz.
"""
import numpy as np
from scipy.optimize import brute, least_squares
from scipy.signal import hilbert

SPEED_OF_SOUND = 343.0  # m/s at 20 °C


def response(magnitude, phase):
    """dB and degrees to complex. Points without a value become 0."""
    z = 10 ** (np.asarray(magnitude, float) / 20) * np.exp(1j * np.radians(np.asarray(phase, float)))
    return np.nan_to_num(z, nan=0, posinf=0, neginf=0)


def db(z):
    return 20 * np.log10(np.maximum(np.abs(z), 1e-9))


def frequencies(z, step):
    return np.arange(len(z)) * step


def bands(f, low, high, per_octave):
    """Centres on a fixed grid around 1 kHz, only bands which contain a measured point, and their masks."""
    k = np.arange(np.ceil(np.log2(low / 1000) * per_octave - 1e-6), np.log2(high / 1000) * per_octave + 1e-6)
    centres = 1000 * 2 ** (k / per_octave)
    half = 2 ** (0.5 / per_octave)
    masks = [(f >= c / half) & (f < c * half) for c in centres]
    return [(c, m) for c, m in zip(centres, masks) if m.any()]


def level(z, mask, weight=None):
    """Level of a band in dB from the average power."""
    power = np.abs(z[mask]) ** 2
    if weight is not None:
        power = power * weight[mask]
    return 10 * np.log10(max(power.mean(), 1e-18))


def pink_level(z, f, low, high):
    """Average level with the same weight for every octave."""
    m = (f >= low) & (f <= high)
    return 10 * np.log10(max(np.average(np.abs(z[m]) ** 2, weights=1 / f[m]), 1e-18))


def impulse(z):
    """Without the value at 0 Hz: OSM divides two values there which are only rounding errors."""
    return np.fft.irfft(np.concatenate([[0], z[1:], [0]]))


def arrival(z, step, low=1500, high=18000):
    """Time of the strongest arrival in ms, from the envelope of the impulse response."""
    f = frequencies(z, step)
    h = impulse(np.where((f > low) & (f < high), z, 0))
    peak = int(np.argmax(np.abs(hilbert(h))))
    return (peak if peak < len(h) / 2 else peak - len(h)) / (len(h) * step) * 1000


def direct_sound(z, step, flat_ms=2.6, fade_ms=1.4, before_ms=1.0):
    """Cuts off everything that arrives later than flat_ms + fade_ms after the direct sound. Not valid below about
    2 / (flat_ms + fade_ms) kHz."""
    h = impulse(z)
    per_ms = len(h) * step / 1000
    before, flat, fade, rise = (int(x * per_ms) for x in (before_ms, flat_ms, fade_ms, 0.5))
    window = np.concatenate([
        0.5 - 0.5 * np.cos(np.pi * np.arange(rise) / rise),
        np.ones(before + flat),
        0.5 + 0.5 * np.cos(np.pi * np.arange(fade) / fade),
    ])
    full = np.zeros(len(h))
    full[: len(window)] = window
    return np.fft.rfft(h * np.roll(full, int(np.argmax(np.abs(h))) - before - rise))[: len(z)]


def dsp_filter(rows, delay_ms, f):
    """Response of a DSP output on the points of the measurement. rows: Hz, dB, degrees without the delay."""
    rows = np.asarray(rows, float)
    phase = np.unwrap(np.radians(rows[:, 2]))
    return 10 ** (np.interp(f, rows[:, 0], rows[:, 1]) / 20) * np.exp(
        1j * (np.interp(f, rows[:, 0], phase) - 2 * np.pi * f * delay_ms / 1000))


def positions(curves, step, low, high, per_octave, reference=(300, 3000)):
    """Several positions: every curve relative to its own level in the reference band, so that the distance does not matter.
    Without a reference (None) the real levels are compared, for example to see how evenly a subwoofer fills the room."""
    f = frequencies(curves[0], step)
    middle = [pink_level(z, f, *reference) if reference else 0.0 for z in curves]
    rows = []
    for centre, mask in bands(f, low, high, per_octave):
        x = np.array([level(z, mask) - m for z, m in zip(curves, middle)])
        average = 10 * np.log10(np.mean(10 ** (x / 10)))
        spread = x.std(ddof=1) if len(x) > 1 else 0.0
        # the more the positions differ, the less it belongs to the speaker (plan, section 9)
        correction = -average * average ** 2 / (average ** 2 + spread ** 2) if average else 0.0
        rows.append(dict(Hz=centre, average=average, lowest=x.min(), highest=x.max(), spread=spread, correction=correction))
        if not reference:
            del rows[-1]["correction"]  # depends on the level of the measurement
    return dict(reference=middle, rows=rows)


def change(before, after, coherence_before, coherence_after, filter_before, filter_after, step, low, high, per_octave):
    """Measured against expected change. 'corrected' leaves out the share of noise, which OSM's average contains."""
    f = frequencies(before, step)
    expected = before * filter_after / np.where(np.abs(filter_before) < 1e-6, 1e-6, filter_before)
    # OSM shows |γ|, its square is the share of the signal
    a, b = np.square(coherence_before), np.square(coherence_after)
    return [dict(
        Hz=centre, measured=level(after, m) - level(before, m), corrected=level(after, m, b) - level(before, m, a),
        expected=level(expected, m) - level(before, m),
        coherence_before=float(np.mean(coherence_before[m])), coherence_after=float(np.mean(coherence_after[m])),
    ) for centre, m in bands(f, low, high, per_octave)]


def fit_pair(measured, low, high, step, fmin, fmax):
    """Finds level and arrival time of two drivers in one measurement of both together.

    measured = a * low * delay(common + late) + b * high * delay(common). All three without reflections.
    """
    f = frequencies(measured, step)
    points = np.flatnonzero((f >= fmin) & (f <= fmax))
    points = points[:: max(1, len(points) // 600)]
    w = 2 * np.pi * f[points] / 1000
    scale = np.sqrt(np.mean(np.abs(measured[points]) ** 2))
    m, l, h = measured[points] / scale, low[points] / scale, high[points] / scale

    def error(x):
        r = 10 ** (x[0] / 20) * l * np.exp(-1j * w * (x[2] + x[3])) + 10 ** (x[1] / 20) * h * np.exp(-1j * w * x[2]) - m
        return np.concatenate([r.real, r.imag]) / np.sqrt(len(m))

    # half a wave at the crossover is a second, wrong minimum, therefore many starting values for the difference
    start = np.clip(arrival(measured, step, fmax / 2, 18000) - arrival(high, step, fmax / 2, 18000), -9.9, 19.9)
    fits = [least_squares(error, [0, 0, start, late], bounds=([-20, -20, -10, -1.2], [20, 20, 20, 1.2]), x_scale=[1, 1, 0.05, 0.05])
            for late in np.arange(-0.8, 0.81, 0.1)]
    best = min(fits, key=lambda r: r.cost)
    a, b, common, late = best.x
    return dict(low_db=a, high_db=b, common_ms=common, late_ms=late, path_cm=late / 1000 * SPEED_OF_SOUND * 100,
                misfit_db=10 * np.log10(max(2 * best.cost, 1e-12)))


def phase_loss(low, high, f, fmin, fmax):
    """Worst 1/6 octave band: level of the sum compared with both drivers exactly in phase."""
    both = np.abs(low) + np.abs(high)
    return min(level(low + high, m) - level(both, m) for _, m in bands(f, fmin, fmax, 6))


def crossover(measured, low, high, step, crossover_hz, planned):
    """Two drivers at several positions.

    measured: per position the curve of both together, and the DSP filters of both outputs at that time.
    low, high: drivers without DSP filters and without reflections. planned: (filter low, filter high) to try.
    """
    f = frequencies(low, step)
    near = (crossover_hz / 1.6, crossover_hz * 1.6)
    shifts = np.round(np.arange(-0.5, 0.501, 0.05), 3)
    result, scan = [], []
    for curve, filter_low, filter_high in measured:
        direct = direct_sound(curve, step)
        fit = fit_pair(direct, low * filter_low, high * filter_high, step, crossover_hz / 2.6, crossover_hz * 2.5)
        turn = np.exp(-2j * np.pi * f * fit["late_ms"] / 1000)
        a, b = 10 ** (fit["low_db"] / 20) * low * turn, 10 ** (fit["high_db"] / 20) * high
        was, new = (a * filter_low, b * filter_high), (a * planned[0], b * planned[1])
        fit["loss_measured_settings"] = phase_loss(*was, f, *near)
        fit["loss_planned"] = phase_loss(*new, f, *near)
        scan.append([phase_loss(new[0] * np.exp(-2j * np.pi * f * s / 1000), new[1], f, *near) for s in shifts])
        fit["rows"] = [dict(Hz=c, measured=level(direct, m), calculated=level(was[0] + was[1], m), planned=level(new[0] + new[1], m))
                       for c, m in bands(f, crossover_hz / 3, crossover_hz * 4, 6)]
        result.append(fit)
    worst = np.min(scan, axis=0)
    return dict(positions=result, shifts=[dict(low_later_ms=s, loss=list(x), worst=w) for s, x, w in zip(shifts, np.transpose(scan), worst)],
                best_low_later_ms=float(shifts[int(np.argmax(worst))]))


def sub_top(places, step, low, high, longest=20.0, similar_db=0.5, overlap_db=10.0):
    """Delay and polarity of a sub to a top, for all places at once. With the room, because in the bass it cannot be cut off.

    places: per place (sub, top, both or None, planned sub, planned top). The first three as measured, with the same time
    reference; the planned ones are what is calculated with. Loss: level of the sum compared with both exactly in phase, average
    of the 1/6 octaves in which both are within overlap_db.
    """
    f = frequencies(places[0][0], step)
    shifts = np.round(np.arange(-longest, longest + 0.01, 0.1), 2)
    grid = bands(f, low, high, 6)
    power = lambda z, m: np.sum(np.abs(z[m]) ** 2)
    losses, bests, result = [], [], []
    for number, (sub0, top0, both, sub, top) in enumerate(places, 1):
        near = [(c, m) for c, m in grid if abs(level(sub, m) - level(top, m)) <= overlap_db]
        if len(near) < 2:
            raise ValueError(f"Place {number}: sub and top are nowhere within {overlap_db:g} dB of each other between {low:g} and {high:g} Hz")
        loss = np.empty((2, len(shifts), len(near)))
        envelope = np.zeros(len(shifts), complex)
        for i, (_, m) in enumerate(near):
            cross = np.exp(-2j * np.pi * np.outer(shifts, f[m]) / 1000) @ (sub[m] * top[m].conj())
            alone, together = power(sub, m) + power(top, m), np.sum((np.abs(sub[m]) + np.abs(top[m])) ** 2)
            for k, sign in enumerate((1, -1)):
                loss[k, :, i] = 10 * np.log10(np.maximum(alone + 2 * sign * cross.real, 1e-3 * together) / together)
            envelope += cross / together
        losses.append(loss.mean(axis=2))
        # without looking at the phase: the shift at which both arrive at the same time as wave packets
        bests.append(shifts[int(np.argmax(np.abs(envelope)))])
        entry = dict(from_hz=near[0][0], to_hz=near[-1][0], present=losses[-1][0, len(shifts) // 2],
                     worst_band=loss[0, len(shifts) // 2].min(), check_db=None)
        if both is not None:
            wrong = [level(both, m) - level(sub0 + top0, m) for _, m in near]
            entry["check_db"] = float(np.sqrt(np.mean(np.square(wrong))))
        result.append(entry)
    losses = np.array(losses)  # place, polarity, shift
    worst = losses.min(axis=0)
    together = float(np.median(bests))
    crossing = float(np.sqrt(np.median([p["from_hz"] for p in result]) * np.median([p["to_hz"] for p in result])))
    choices = []
    for k in range(2):
        w = worst[k]
        for i in range(1, len(shifts) - 1):
            if w[i] >= w[i - 1] and w[i] > w[i + 1]:
                choices.append(dict(sub_later_ms=float(shifts[i]), invert=bool(k), worst=float(w[i]), average=float(losses[:, k, i].mean()),
                                    cycles_off=float((shifts[i] - together) * crossing / 1000), loss=losses[:, k, i].tolist()))
    choices.sort(key=lambda c: -c["worst"])
    # one cycle more or less looks almost as good. Among similar ones the one counts whose wave packets arrive together. Half a
    # cycle with the other polarity is often just as good, because sub and top turn the phase differently: then change less
    equal = [c for c in choices if c["worst"] > choices[0]["worst"] - similar_db] if choices else []
    nearest = min((abs(c["cycles_off"]) for c in equal), default=0)
    best = min((c for c in equal if abs(c["cycles_off"]) < nearest + 0.15), key=lambda c: (c["invert"], abs(c["sub_later_ms"])), default=None)
    return dict(places=result, arrive_together_ms=together, around_hz=crossing, best=best, choices=choices[:6],
                spread_of_arrival_ms=float(np.ptp(bests)))


def closed_box(z, step, driver=None, low=33, high=260):
    """Resonance and Q of a closed box from a near-field measurement without DSP filters.

    With the datasheet of the driver (SI units: Re, Bl, Mms, Cms, Qms, Le, and Vas in liters) also the net volume of the box
    and the resistance between amp and driver, which should be close to 0.
    """
    f = frequencies(z, step)
    g = np.geomspace(low, high, 70)
    masks = [(f >= c / 1.09) & (f < c * 1.09) for c in g]
    y = np.array([level(z, m) for m in masks])
    flat = lambda x: x - x.mean()

    def high_pass(x):
        s = 1j * g / x[0]
        return db(s ** 2 / (s ** 2 + s / x[1] + 1))

    def solve(model, ranges):
        error = lambda x: flat(model(x) - y)
        start = brute(lambda x: np.sum(error(x) ** 2), ranges, Ns=15, finish=None)
        return least_squares(error, start, bounds=np.transpose(ranges))

    simple = solve(high_pass, [(low, 150), (0.3, 5)])
    result = dict(resonance_hz=simple.x[0], q=simple.x[1], misfit_db=float(np.sqrt(np.mean(simple.fun ** 2))))
    if driver:
        d = driver
        s = 2j * np.pi * g
        damping = np.sqrt(d["Mms"] / d["Cms"]) / d["Qms"]

        def box(x):
            mechanical = s * d["Mms"] + damping + (1 + d["Vas"] / x[0]) / d["Cms"] / s
            electrical = d["Re"] + x[1] + s * d["Le"]
            return db(s * d["Bl"] / electrical / (mechanical + d["Bl"] ** 2 / electrical))

        full = solve(box, [(d["Vas"] / 10, d["Vas"] * 2), (0, 40)])
        result.update(volume_l=full.x[0], extra_ohm=full.x[1], driver_misfit_db=float(np.sqrt(np.mean(full.fun ** 2))))
    return result


def quality(snapshots, coherence, step, tolerance_db=1.0):
    """Several readings of one measurement: levels per band, and which readings differ from the others."""
    f = np.arange(snapshots.shape[1]) * step
    edges = [(40, 80), (80, 160), (160, 315), (315, 630), (630, 1250), (1250, 2500), (2500, 5000), (5000, 10000), (10000, 18000)]
    rows, disturbed = [], np.zeros(len(snapshots), bool)
    for low, high in edges:
        m = (f >= low) & (f < high)
        x = np.array([level(z, m) for z in snapshots])
        c = coherence[:, m].mean()
        off = np.abs(x - np.median(x)) > tolerance_db
        # where the noise is as loud as the signal, every reading differs
        if c > 0.9:
            disturbed |= off
        rows.append(dict(low=low, high=high, level=float(np.median(x)), range=float(np.ptp(x)), coherence=float(c), different=int(off.sum())))
    return dict(bands=rows, disturbed=np.flatnonzero(disturbed).tolist())
