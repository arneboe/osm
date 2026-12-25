// The analysis with curves whose correct result is known in advance.
import assert from "node:assert/strict";
import { test } from "node:test";
import * as a from "../src/analysis.ts";

type H = (f: number) => [re: number, im: number];
/** FFT15 at 48 kHz */
function curve(h: H, size = 16384, step = 48000 / 32768): a.Curve {
  const c: a.Curve = {
    frequency: new Float32Array(size), magnitude: new Float32Array(size), phase: new Float32Array(size),
    coherence: new Float32Array(size).fill(1), spectrum: new Float32Array(size),
  };
  for (let i = 0; i < size; i++) {
    const [re, im] = h(i * step);
    c.frequency[i] = i * step;
    c.magnitude[i] = a.db(Math.hypot(re, im));
    c.phase[i] = (Math.atan2(im, re) * 180) / Math.PI;
  }
  return c;
}
const near = (actual: number, expected: number, tolerance: number, what = "") =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${what} ${actual} instead of ${expected}`);
const delayed = (ms: number, gain = 1): H => (f) => {
  const w = -2 * Math.PI * f * (ms / 1000);
  return [gain * Math.cos(w), gain * Math.sin(w)];
};
const plus = (x: H, y: H): H => (f) => [x(f)[0] + y(f)[0], x(f)[1] + y(f)[1]];
/** analog peak filter, gain in dB */
const peak = (f0: number, gain: number, q: number): H => (f) => {
  const A = 10 ** (gain / 40);
  const x = f / f0;
  const n = [1 - x * x, (x * A) / q] as const;
  const d = [1 - x * x, x / (A * q)] as const;
  const m = d[0] ** 2 + d[1] ** 2;
  return [(n[0] * d[0] + n[1] * d[1]) / m, (n[1] * d[0] - n[0] * d[1]) / m];
};

test("bands: flat stays flat, empty bands are left out, range is kept", () => {
  const rows = a.bandRows(curve(() => [0.5, 0]), 12, 20, 20000);
  for (const r of rows) near(r.magnitude, -6.02, 0.01);
  assert.ok(rows[0]!.frequency >= 20 && rows.at(-1)!.frequency <= 20000);
  // 48 bands per octave are narrower than the point spacing in the bass
  const fine = a.bandRows(curve(() => [1, 0]), 48, 20, 40).length;
  assert.ok(fine < 20, "bands: " + fine);
  assert.equal(a.rawRows(curve(() => [1, 0]), 100, 110).length, 7);
});

test("peak and dip are found with frequency, height and Q", () => {
  const { peaks, dips } = a.findFeatures(curve((f) => {
    const x = peak(200, 9, 6)(f);
    const y = peak(2000, -9, 6)(f);
    return [x[0] * y[0] - x[1] * y[1], x[0] * y[1] + x[1] * y[0]];
  }), 20, 20000);
  assert.equal(peaks.length, 1);
  assert.equal(dips.length, 1);
  near(peaks[0]!.frequency, 200, 6);
  near(dips[0]!.frequency, 2000, 60);
  // the median of a symmetric peak within two octaves is its value at 1/2 octave distance
  const [re, im] = peak(200, 9, 6)(200 * 2 ** 0.5);
  const height = 9 - a.db(Math.hypot(re, im));
  near(peaks[0]!.deviation, height, 0.4);
  near(dips[0]!.deviation, -height, 0.4);
  // half of the deviation is 4.8 dB here and not 4.5 dB, there the filter with Q 6 has f0 / width = 6.4
  near(peaks[0]!.q, 6.4, 0.6);
});

test("comb filter: delay, detour and level of the reflection", () => {
  const comb = a.findComb(curve(plus(delayed(0), delayed(4, 0.5))), 200, 5000)!;
  near(comb.delayMs, 4, 0.06);
  near(comb.distanceM, 1.37, 0.03);
  near(comb.firstNotch, 125, 2);
  near(comb.reflectionDb, -6, 1);
  assert.equal(a.findComb(curve(delayed(0)), 200, 5000), null);
  assert.equal(a.findComb(curve(peak(1000, 9, 2)), 200, 5000), null);
});

test("noise is not taken for a comb filter", () => {
  let seed = 1;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 20; i++) assert.equal(a.findComb(curve(() => [1 + random() - 0.5, random() - 0.5]), 200, 5000), null);
});

test("arrivals in the impulse response", () => {
  const time = Float32Array.from({ length: 9600 }, (_, i) => (i - 4800) / 48);
  const value = new Float32Array(9600);
  value[4800] = -0.8;
  value[4801] = 0.3;
  value[4800 + 240] = 0.4;
  value[4800 + 480] = 0.02;
  const { mainMs, polarity, reflections } = a.findArrivals({ time, value });
  near(mainMs, 0, 0.001);
  assert.equal(polarity, -1);
  assert.equal(reflections.length, 1);
  near(reflections[0]!.timeMs, 5, 0.01);
  near(reflections[0]!.levelDb, -6.02, 0.01);
  near(reflections[0]!.distanceM, 1.715, 0.01);
});

test("compare: level, delay and sum of two speakers", () => {
  const top = curve(delayed(0));
  const later = curve(delayed(0.5, 0.5));
  const rows = a.compare(later, top, 12, 50, 4000);
  for (const r of rows) near(r.difference, -6.02, 0.01);
  near(a.delayFromPhase(rows)!, 0.5, 0.005);
  // equal level: 0 degrees +6 dB, 90 degrees +3 dB, 120 degrees 0 dB
  const at = (degrees: number) => a.compare(curve(() => [1, 0]), curve(() => [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)]), 3, 900, 1100)[0]!.sum;
  near(at(0), 6.02, 0.01);
  near(at(90), 3.01, 0.01);
  near(at(120), 0, 0.01);
  assert.ok(at(180) < -100);
});

test("compare: different FFT sizes only with bands", () => {
  const x = curve(peak(1000, 6, 1));
  const y = curve(peak(1000, 6, 1), 2048, 48000 / 4096);
  assert.throws(() => a.compare(x, y, "raw", 20, 20000), /different frequency points/);
  for (const r of a.compare(x, y, 12, 400, 10000)) near(r.difference, 0, 0.1, r.frequency + " Hz");
});

test("crossover: where both are equally loud", () => {
  // Linkwitz-Riley of 4th order at 100 Hz: both -6 dB, same phase, sum flat
  const lr = (f: number, low: boolean): [number, number] => {
    const x = f / 100;
    const d: [number, number] = [1 - x * x, Math.SQRT2 * x];
    const m = d[0] ** 2 + d[1] ** 2;
    const n = low ? 1 : -x * x;
    const b: [number, number] = [(n * d[0]) / m, (-n * d[1]) / m];
    return [b[0] ** 2 - b[1] ** 2, 2 * b[0] * b[1]];
  };
  const rows = a.compare(curve((f) => lr(f, true)), curve((f) => lr(f, false)), 24, 40, 300);
  const [cross, ...more] = a.crossings(rows);
  assert.equal(more.length, 0);
  near(cross!.frequency, 100, 4);
  near(cross!.phase, 0, 1);
  for (const r of rows) near(r.sum, 0, 0.05);
});
