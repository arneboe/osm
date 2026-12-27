"""Recorded signals of simulated rooms, limiters and evenings, whose correct result is known: python -m unittest discover analysis"""
import unittest
from datetime import datetime, timedelta, timezone

import numpy as np
from scipy.signal import fftconvolve, lfilter

import signals
from speaker import db, level

RATE = 48000
NFFT = 65536
F = np.arange(NFFT // 2) * RATE / NFFT


def pink(n, random):
    f = np.fft.rfftfreq(n, 1 / RATE)
    x = np.fft.irfft(np.fft.rfft(random.normal(size=n)) / np.sqrt(np.maximum(f, 10)), n)
    return x / np.sqrt(np.mean(x ** 2))


def sweep(period, times, low=20, high=20000):
    t = np.arange(period) / RATE
    T, k = period / RATE, np.log(high / low)
    return np.tile(np.sin(2 * np.pi * low * T / k * (np.exp(k * t / T) - 1)), times)


def room(seconds, random, length=1.5, modes=()):
    """Direct sound at 10 ms, then a dense decay with this reverberation time, and modes (Hz, reverberation time, level)."""
    t = np.arange(int(length * RATE)) / RATE
    h = random.normal(size=len(t)) * 10 ** (-3 * t / seconds) * 0.02
    for f, long, gain in modes:
        h += gain * np.sin(2 * np.pi * f * t) * 10 ** (-3 * t / long)
    h[0] = 1
    return np.concatenate([np.zeros(480), h])


def response(h):
    return np.fft.rfft(h, NFFT)[:-1]


class Transfer(unittest.TestCase):
    def setUp(self):
        self.random = np.random.default_rng(5)

    def test_noise_in_the_room_averages_out_instead_of_raising_the_level(self):
        h = np.zeros(2000)
        h[480], h[900] = 1, 0.5  # 10 ms and one reflection
        x = pink(30 * RATE, self.random)
        clean = fftconvolve(x, h)[:len(x)]
        m = clean + pink(len(x), self.random) * np.sqrt(np.mean(clean ** 2)) * 10 ** (-6 / 20)  # only 6 dB below the signal
        got = signals.transfer(m, x, RATE, NFFT)
        want = response(h)
        # Measured with 5 other seeds: band levels within 0.13 dB, error of single points 0.09 to 0.11 (|want| is about 1.2),
        # phase error 3.7 to 5.5 degrees RMS. The tolerances leave room for chance, but a phase one sample late would
        # already be 56 degrees off at 7.5 kHz, and the plain average of OSM is 1 dB too loud (see below)
        for low, high in ((60, 120), (200, 400), (1000, 2000), (5000, 10000)):
            k = (F >= low) & (F < high)
            self.assertAlmostEqual(level(got["z"], k), level(want, k), delta=0.25)
            self.assertLess(np.sqrt(np.mean(np.abs((got["z"] - want)[k]) ** 2)), 0.15)
            self.assertLess(np.degrees(np.sqrt(np.mean(np.angle(got["z"][k] / want[k]) ** 2))), 8)
            # 6 dB on average, but the reflection makes a comb: the signal is stronger than that at some points and weaker at others
            signal = signals.smooth(np.abs(want) ** 2)[k] / 1.25 * 10 ** 0.6
            self.assertAlmostEqual(np.mean(got["coherence"][k]), np.mean(np.sqrt(signal / (signal + 1))), delta=0.025)
        # what OSM shows, the average of |mic| / |reference|, is too loud
        frames = lambda y: np.abs(np.fft.rfft(y[:len(y) // NFFT * NFFT].reshape(-1, NFFT) * np.hanning(NFFT)))[:, :-1]
        k = (F >= 1000) & (F < 2000)
        live = np.mean(frames(m) / frames(x), axis=0)
        self.assertGreater(level(live, k) - level(want, k), 1)

    def test_unrelated_signals_have_no_coherence(self):
        got = signals.transfer(pink(20 * RATE, self.random), pink(20 * RATE, self.random), RATE, NFFT)
        self.assertLess(np.mean(got["coherence"][(F > 200) & (F < 8000)]), 0.3)

    def test_sweeps_give_the_exact_response_and_the_long_decay(self):
        period = 2 ** 18
        h = room(1.2, self.random)
        for off in (-1, 0, 2):  # the generator counts one sample more or less
            x = sweep(period + off, 5)
            m = fftconvolve(x, h)[:len(x)]
            m, x = m[period + off:], x[period + off:]
            got = signals.transfer(m, x, RATE, NFFT, sweep=period)
            k = (F > 30) & (F < 15000)
            want = np.fft.rfft(np.concatenate([h, np.zeros(period + off - len(h))]))
            long = np.fft.rfft(got["impulse"])
            g = np.arange(len(want)) * RATE / (period + off)
            inside = (g > 30) & (g < 15000)
            self.assertLess(np.abs(long - want)[inside].max() / np.sqrt(np.mean(np.abs(want[inside]) ** 2)), 0.01)
            self.assertGreater(got["coherence"][k].min(), 0.999)
            for low, high in ((40, 80), (500, 1000)):
                b = (F >= low) & (F < high)
                self.assertAlmostEqual(level(got["z"], b), level(response(h), b), delta=0.1)

    def test_more_sweeps_lower_the_noise(self):
        period, h = 2 ** 17, np.array([0.0, 1.0])
        errors = []
        for count in (2, 8):
            x = sweep(period, count)
            m = fftconvolve(x, h)[:len(x)]
            m[0] = x[-1]  # steady state
            m = m + pink(len(x), self.random) * 0.3
            z = signals.transfer(m, x, RATE, NFFT, sweep=period)["z"]
            k = (F > 40) & (F < 200)
            errors.append(np.mean(np.abs(z - np.exp(-2j * np.pi * F / RATE))[k] ** 2))
        self.assertAlmostEqual(10 * np.log10(errors[0] / errors[1]), 6, delta=2)

    def test_a_reference_without_the_sweep_is_refused(self):
        with self.assertRaisesRegex(ValueError, "does not repeat"):
            signals.transfer(pink(2 ** 19, self.random), pink(2 ** 19, self.random), RATE, NFFT, sweep=2 ** 17)

    def test_a_disturbed_part_is_found_and_the_mic_curve_is_taken_out(self):
        x = sweep(2 ** 17, 6)
        m = 0.5 * x
        m[2 * 2 ** 17:3 * 2 ** 17] += 0.4 * pink(2 ** 17, self.random)
        got = signals.transfer(m, x, RATE, NFFT, sweep=2 ** 17, calibration=[[20, 3, 0], [20000, 3, 90]])
        self.assertEqual(got["quality"]["disturbed"], [2])
        k = np.argmin(np.abs(F - 10010))
        self.assertAlmostEqual(db(got["z"][k]), -6 - 3, delta=0.05)
        self.assertAlmostEqual(np.degrees(np.angle(got["z"][k])), -45, delta=0.5)


class Decay(unittest.TestCase):
    def test_reverberation_time(self):
        # one place scatters by chance, as in a real room, so several are averaged. The tolerance comes from the scatter
        # which the code reports, so that claim is checked too: against the spread really seen between the places
        ratios = []
        for seconds in (0.4, 1.0, 2.2):
            t20, t30, scatter = [], [], []
            for place in range(8):
                h = np.zeros(2 ** 18)
                r = room(seconds, np.random.default_rng(place), length=4)
                h[:len(r)] = r
                h += np.random.default_rng(50 + place).normal(size=len(h)) * 1e-5
                octaves = signals.octaves(h, RATE)
                t20.append([b["t20"] for b in octaves])
                t30.append([b["t30"] for b in octaves])
                scatter.append([b["scatter"] for b in octaves])
            t20, t30, expected = np.array(t20) / seconds, np.array(t30) / seconds, np.mean(scatter, axis=0)
            ratios.extend(np.std(t20, axis=0, ddof=1) / expected)
            for i in range(len(expected)):
                tolerance = 0.02 + 2.5 * expected[i] / np.sqrt(8)  # 2.5 standard deviations of the average
                self.assertAlmostEqual(t20[:, i].mean(), 1, delta=tolerance, msg=f"T20, octave {i}, {seconds} s")
                self.assertAlmostEqual(t30[:, i].mean(), 1, delta=tolerance, msg=f"T30, octave {i}, {seconds} s")
        # 24 spreads of 8 places each: their mean is known to about 6 %. Seen: 1.1
        self.assertAlmostEqual(np.mean(ratios), 1, delta=0.25)

    def test_too_much_noise_gives_no_number_instead_of_a_wrong_one(self):
        h = np.zeros(2 ** 18)
        r = room(1.0, np.random.default_rng(1), length=4)
        h[:len(r)] = r
        h += np.random.default_rng(2).normal(size=len(h)) * 0.0008  # about 28 dB below the beginning of the decay
        for band in signals.decay(h, RATE)["octaves"]:
            self.assertIsNone(band["t30"])
            if band["t20"] is not None:
                self.assertAlmostEqual(band["t20"], 1, delta=0.25)

    def test_room_modes_ring_longer_than_their_neighbours(self):
        h = np.zeros(2 ** 18)
        r = room(0.4, np.random.default_rng(3), length=4, modes=((43, 2.0, 0.012), (71, 1.6, 0.012)))
        h[:len(r)] = r
        rows = signals.decay(h, RATE)["ringing"]
        modes = [row for row in rows if row["mode"]]
        self.assertEqual(len(modes), 2, [round(m["Hz"], 1) for m in modes])
        for row, (hz, seconds) in zip(modes, ((43, 2.0), (71, 1.6))):
            self.assertAlmostEqual(np.log2(row["Hz"] / hz), 0, delta=0.07)
            self.assertAlmostEqual(row["ms"] / (seconds / 3 * 1000), 1, delta=0.25)  # 20 dB are a third of 60


class Limiter(unittest.TestCase):
    def through(self, x, threshold_db, detector, attack=0.005, release=0.15):
        """A limiter with infinite ratio, as in a DSP: the detector sees the input."""
        if detector == "rms":
            a = np.exp(-1 / (RATE * 0.05))
            seen = np.sqrt(2 * lfilter([1 - a], [1, -a], x ** 2))  # shows the peak value of a sine
        else:
            up, down = np.exp(-1 / (RATE * attack)), np.exp(-1 / (RATE * release))
            seen, now = np.empty(len(x)), 0.0
            for i, v in enumerate(np.abs(x).tolist()):
                k = up if v > now else down
                now = k * now + (1 - k) * v
                seen[i] = now
        return x * np.minimum(1, 10 ** (threshold_db / 20) / np.maximum(seen, 1e-9))

    def series(self, detector, threshold=-20.0, **times):
        random = np.random.default_rng(4)
        noise, tone = pink(RATE, random) * 10 ** (-12 / 20), sweep(RATE, 1, 500, 2000)
        result = {}
        for name, x in (("sweep", tone), ("noise", noise)):
            steps = []
            for gain in range(-42, -5, 3):
                r = x * 10 ** (gain / 20)
                m = r * 0.5 if detector is None else self.through(r, threshold, detector, **times) * 0.5
                steps.append((m, r))
            result[name] = steps
        return result

    def test_average_and_peak_are_told_apart(self):
        self.assertEqual(signals.limiter(self.series("rms"))["reacts_to"], "average")
        fast = signals.limiter(self.series("peak", attack=0.001, release=1))
        self.assertEqual(fast["reacts_to"], "peak")
        # with a slower attack it is not possible to say, so it is not claimed
        self.assertEqual(signals.limiter(self.series("peak", attack=0.005, release=0.15))["reacts_to"], "between")
        # the sine is limited where its peak reaches the threshold: 3 dB below as RMS, 6 dB of gain behind it
        slow = signals.limiter(self.series("rms"))
        self.assertAlmostEqual(slow["sweep"]["onset"], -20 - 3 - 6 + 1, delta=0.5)

    def test_without_limiting_there_is_no_answer(self):
        got = signals.limiter(self.series(None))
        self.assertNotIn("reacts_to", got)
        self.assertNotIn("onset", got["noise"])


class SoundLevel(unittest.TestCase):
    def log(self, start, levels):
        lines = ["time,LAeq,LCpeak"]
        for i, (a, c) in enumerate(levels):
            lines.append(f"{(start + timedelta(seconds=i)).isoformat()},{a},{c}")
        return "\n".join(lines) + "\n"

    def test_half_hours_begin_with_the_clock(self):
        start = datetime(2026, 12, 31, 22, 50, tzinfo=timezone(timedelta(hours=1)))
        # 10 min at 90, then 25 min at 97 and 5 min at 103, then 15 min at 96
        text = self.log(start, [(90, 110)] * 600 + [(97, 118)] * 1500 + [(103, 131)] * 300 + [(96, 117)] * 900)
        got = signals.sound_level(text)
        self.assertEqual([b["start"] for b in got["blocks"]], ["22:30", "23:00", "23:30"])
        self.assertEqual([b["seconds"] for b in got["blocks"]], [600, 1800, 900])
        self.assertAlmostEqual(got["blocks"][0]["LAeq"], 90, places=6)
        self.assertAlmostEqual(got["blocks"][1]["LAeq"], 10 * np.log10((25 * 10 ** 9.7 + 5 * 10 ** 10.3) / 30), places=6)
        self.assertEqual(got["blocks"][1]["LCpeak"], 131)
        # half of the time at 96: the other half may be louder than 99
        self.assertEqual(got["rest"]["seconds"], 900)
        self.assertAlmostEqual(got["rest"]["allowed"], 10 * np.log10(2 * 10 ** 9.9 - 10 ** 9.6), places=6)

    def test_too_loud_gaps_and_correction(self):
        start = datetime(2026, 12, 31, 23, 0, tzinfo=timezone(timedelta(hours=1)))
        text = self.log(start, [(105, 125)] * 600)
        got = signals.sound_level(text)
        self.assertTrue(got["rest"]["exceeded"])
        self.assertIsNone(got["rest"]["allowed"])
        self.assertAlmostEqual(signals.sound_level(text, correction_a=4)["blocks"][0]["LAeq"], 109, places=6)
        gaps = "\n".join(line for i, line in enumerate(text.splitlines()) if i == 0 or i % 2)
        self.assertEqual(signals.sound_level(gaps)["blocks"][0]["seconds"], 300)
        with self.assertRaisesRegex(ValueError, "does not contain"):
            signals.sound_level("time,LAeq,LCpeak\n")


if __name__ == "__main__":
    unittest.main()
