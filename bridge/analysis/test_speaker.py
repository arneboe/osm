"""The calculations with curves whose correct result is known in advance: python -m unittest discover analysis"""
import unittest

import numpy as np

import speaker

N, STEP = 32768, 48000 / 65536
F = np.arange(N) * STEP
S = 2j * np.pi * F


def delay(ms):
    return np.exp(-S * ms / 1000)


def low_pass(f0):  # LR-24
    x = 1j * F / f0
    return 1 / (x ** 2 + np.sqrt(2) * x + 1) ** 2


def high_pass(f0):
    x = 1j * F / f0
    return x ** 4 / (x ** 2 + np.sqrt(2) * x + 1) ** 2


def rows(z):
    k = np.unique(np.geomspace(27, N - 1, 480).astype(int))
    return np.c_[F[k], speaker.db(z[k]), np.degrees(np.angle(z[k]))]


class Speaker(unittest.TestCase):
    def test_direct_sound_removes_a_late_reflection_and_keeps_the_rest(self):
        speaker_only = high_pass(700) * low_pass(12000) * delay(3)
        room = speaker_only * (1 + 0.5 * delay(6))
        m = (F > 1000) & (F < 10000)
        self.assertGreater(np.ptp(speaker.db(room[m]) - speaker.db(speaker_only[m])), 8)
        difference = speaker.db(speaker.direct_sound(room, STEP)[m]) - speaker.db(speaker_only[m])
        self.assertLess(np.abs(difference).max(), 0.1)

    def test_arrival(self):
        self.assertAlmostEqual(speaker.arrival(high_pass(500) * delay(3), STEP), 3, delta=0.03)

    def test_dsp_filter_returns_the_same_curve_with_its_delay(self):
        z = low_pass(1600) * delay(0.21)
        got = speaker.dsp_filter(rows(low_pass(1600)), 0.21, F)
        m = (F > 30) & (F < 8000)
        self.assertLess(np.abs(got[m] - z[m]).max(), 0.01)

    def test_positions_ignore_the_distance_and_show_the_spread(self):
        bump = 1 + 1 / (1 + (12 * np.log2(np.maximum(F, 1) / 125)) ** 2)  # +6 dB at 125 Hz
        same = speaker.positions([bump, 0.5 * bump], STEP, 100, 2000, 12)["rows"]
        peak = max(same, key=lambda r: r["average"])
        self.assertAlmostEqual(peak["Hz"], 125, delta=1)
        self.assertLess(max(r["spread"] for r in same), 0.01)
        self.assertAlmostEqual(peak["correction"], -peak["average"], delta=0.01)
        # a peak at one position only is corrected by less than half, and by the formula of the plan
        one = max(speaker.positions([bump, np.ones(N), np.ones(N)], STEP, 100, 2000, 12)["rows"], key=lambda r: r["average"])
        self.assertAlmostEqual(one["correction"], -one["average"] ** 3 / (one["average"] ** 2 + one["spread"] ** 2), delta=1e-9)
        self.assertGreater(one["correction"], -one["average"] / 2)

    def test_change_equals_the_filter_and_noise_is_removed(self):
        signal, eq = 0.1 * np.ones(N), 1 + 0.8 * low_pass(180)
        noise = 0.07
        measured = lambda z: np.sqrt(np.abs(z) ** 2 + noise ** 2)
        gamma = lambda z: np.abs(z) / measured(z)
        got = speaker.change(measured(signal), measured(signal * eq), gamma(signal), gamma(signal * eq), np.ones(N), eq, STEP, 50, 400, 6)
        for r in got:
            self.assertAlmostEqual(r["corrected"], r["expected"], delta=0.05)
        self.assertLess(got[0]["measured"], got[0]["expected"] - 0.8)

    def test_two_drivers_are_found_again_in_their_sum(self):
        woofer, tweeter = high_pass(40) * delay(3), high_pass(700) * delay(3)
        fl, fh = low_pass(1600), high_pass(1600)
        for late in (-0.25, 0.0, 0.32):
            both = 0.8 * woofer * fl * delay(0.4 + late) + 0.6 * tweeter * fh * delay(0.4)
            fit = speaker.fit_pair(both, woofer * fl, tweeter * fh, STEP, 600, 4000)
            self.assertAlmostEqual(fit["late_ms"], late, delta=0.002)
            self.assertAlmostEqual(fit["low_db"], speaker.db(0.8), delta=0.05)
            self.assertAlmostEqual(fit["high_db"], speaker.db(0.6), delta=0.05)

    def test_crossover_suggests_the_delay_that_removes_the_difference(self):
        woofer, tweeter = np.ones(N) * delay(3), np.ones(N) * delay(3)
        fl, fh = low_pass(1600), high_pass(1600)  # LR-24 adds up flat, both in phase
        both = woofer * fl * delay(0.25) + tweeter * fh
        got = speaker.crossover([(both, fl, fh)], woofer, tweeter, STEP, 1600, (fl, fh))
        self.assertAlmostEqual(got["best_low_later_ms"], -0.25, delta=0.001)
        self.assertLess(got["positions"][0]["loss_planned"], -5)
        self.assertGreater(max(s["worst"] for s in got["shifts"]), -0.1)

    def places(self, sub_late, distances, invert=1, reflections=False, box=1):
        """Sub and top with LR-24 at 100 Hz, arriving with these differences (ms) at the places."""
        random, result = np.random.default_rng(3), []
        for d in distances:
            sub, top = invert * box * low_pass(100) * delay(12 + sub_late + d), high_pass(100) * delay(12)
            if reflections:
                for ms in random.uniform(4, 40, 8):
                    sub = sub + sub * delay(ms) * random.uniform(-0.25, 0.25)
                    top = top + top * delay(ms * 1.1) * random.uniform(-0.25, 0.25)
            result.append((sub, top, sub + top, sub, top))
        return result

    def test_sub_top_finds_delay_and_polarity(self):
        for late, invert in ((0, 1), (6.3, 1), (-4.2, 1), (3.0, -1)):
            got = speaker.sub_top(self.places(late, (0, 0, 0), invert), STEP, 40, 250)
            self.assertAlmostEqual(got["best"]["sub_later_ms"], -late, delta=0.11)
            self.assertEqual(got["best"]["invert"], invert < 0)
            self.assertGreater(got["best"]["worst"], -0.05)
            self.assertLess(abs(got["best"]["cycles_off"]), 0.05)
            self.assertLess(got["places"][0]["check_db"], 0.01)

    def test_sub_top_shows_that_two_settings_are_equal_and_changes_less(self):
        # the high pass of a real sub turns its phase at the crossover, so the other polarity with half a cycle is just as good
        got = speaker.sub_top(self.places(0, (0,), box=high_pass(30)), STEP, 40, 250)
        self.assertFalse(got["best"]["invert"])
        self.assertAlmostEqual(got["best"]["sub_later_ms"], 1.3, delta=0.2)
        other = got["choices"][0]
        self.assertTrue(other["invert"])
        self.assertAlmostEqual(other["worst"], got["best"]["worst"], delta=0.1)

    def test_sub_top_does_not_take_a_setting_which_is_a_whole_cycle_off(self):
        got = speaker.sub_top(self.places(9.0, (0, 0.3, -0.3), reflections=True), STEP, 40, 250)
        self.assertAlmostEqual(got["best"]["sub_later_ms"], -9, delta=0.6)
        self.assertFalse(got["best"]["invert"])
        others = [c for c in got["choices"] if abs(c["cycles_off"]) > 0.4]
        self.assertTrue(others, "the neighbours are shown, so that the choice can be understood")
        self.assertTrue(all(c["worst"] < got["best"]["worst"] for c in others))

    def test_sub_top_takes_the_best_worst_place(self):
        # the sub arrives between 0 and 4 ms later, so the middle is best although no place is perfect there
        got = speaker.sub_top(self.places(0, (0, 0, 0, 4)), STEP, 40, 250)
        self.assertAlmostEqual(got["best"]["sub_later_ms"], -2, delta=0.25)
        self.assertAlmostEqual(got["spread_of_arrival_ms"], 4, delta=0.2)
        self.assertGreater(got["best"]["worst"], got["places"][3]["present"])

    def test_sub_top_notices_when_the_sum_does_not_fit(self):
        place = list(self.places(0, (0,))[0])
        place[2] = place[0] * delay(5) + place[1]  # sub or time reference has moved between the measurements
        self.assertGreater(speaker.sub_top([tuple(place)], STEP, 40, 250)["places"][0]["check_db"], 2)
        place[4] = place[1] * 0.001
        with self.assertRaisesRegex(ValueError, "nowhere within 10 dB"):
            speaker.sub_top([tuple(place)], STEP, 40, 250)

    def test_positions_without_a_reference_compare_the_real_level(self):
        rows = speaker.positions([np.ones(N), 0.5 * np.ones(N)], STEP, 30, 120, 3, None)["rows"]
        self.assertAlmostEqual(rows[0]["highest"] - rows[0]["lowest"], 6.02, delta=0.01)
        self.assertNotIn("correction", rows[0])

    def test_closed_box_finds_resonance_and_a_bad_contact(self):
        d = dict(Re=6.2, Bl=9.9, Mms=0.037, Cms=0.89e-3, Qms=4.65, Le=0.45e-3, Vas=54)
        s = np.where(F > 0, S, 1e-3j)
        volume, extra = 17, 3.4
        zm = s * d["Mms"] + np.sqrt(d["Mms"] / d["Cms"]) / d["Qms"] + (1 + d["Vas"] / volume) / d["Cms"] / s
        ze = d["Re"] + extra + s * d["Le"]
        z = s * d["Bl"] / ze / (zm + d["Bl"] ** 2 / ze)
        got = speaker.closed_box(z, STEP, d)
        self.assertAlmostEqual(got["extra_ohm"], extra, delta=0.1)
        self.assertAlmostEqual(got["volume_l"], volume, delta=0.5)
        self.assertAlmostEqual(got["resonance_hz"], np.sqrt((1 + d["Vas"] / volume) / d["Cms"] / d["Mms"]) / 2 / np.pi, delta=4)

    def test_quality_finds_the_disturbed_reading(self):
        z = np.ones((10, N), complex)
        z[4, (F > 630) & (F < 5000)] *= 1.5
        got = speaker.quality(z, np.full((10, N), 0.98), STEP)
        self.assertEqual(got["disturbed"], [4])
        self.assertEqual(speaker.quality(z, np.full((10, N), 0.6), STEP)["disturbed"], [])


if __name__ == "__main__":
    unittest.main()
