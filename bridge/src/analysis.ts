// Calculations on the exact values of a trace. No access to OSM, so everything here is tested without it.

export interface Curve {
  frequency: Float32Array;
  /** dB */
  magnitude: Float32Array;
  /** degrees */
  phase: Float32Array;
  coherence: Float32Array;
  /** level of the measured signal itself, dBFS */
  spectrum: Float32Array;
}

export interface Impulse {
  /** ms */
  time: Float32Array;
  value: Float32Array;
}

export interface Row {
  frequency: number;
  magnitude: number;
  phase: number;
  coherence: number;
  spectrum: number;
}

const SPEED_OF_SOUND = 343; // m/s at 20 °C
const DEG = Math.PI / 180;

export const db = (ratio: number): number => 20 * Math.log10(ratio);

/** All measured points in a range, unchanged. */
export function rawRows(c: Curve, fmin: number, fmax: number): Row[] {
  const rows: Row[] = [];
  for (let i = 0; i < c.frequency.length; i++) {
    const frequency = c.frequency[i]!;
    if (frequency < fmin || frequency > fmax || !Number.isFinite(c.magnitude[i]!)) continue;
    rows.push({
      frequency,
      magnitude: c.magnitude[i]!,
      phase: c.phase[i]!,
      coherence: c.coherence[i]!,
      spectrum: c.spectrum[i]!,
    });
  }
  return rows;
}

const bandOf = (f: number, perOctave: number): number => Math.round(Math.log2(f / 1000) * perOctave);
const bandCentre = (band: number, perOctave: number): number => 1000 * 2 ** (band / perOctave);

/**
 * Average per 1/perOctave octave, like OSM's charts: mean of the dB values, vector mean of the phase.
 * Bands without a measured point are left out instead of being invented.
 */
export function bandRows(c: Curve, perOctave: number, fmin: number, fmax: number): Row[] {
  const bands = new Map<number, { m: number; re: number; im: number; c: number; s: number; n: number }>();
  for (let i = 0; i < c.frequency.length; i++) {
    const f = c.frequency[i]!;
    if (f <= 0 || !Number.isFinite(c.magnitude[i]!)) continue;
    const key = bandOf(f, perOctave);
    const centre = bandCentre(key, perOctave);
    if (centre < fmin || centre > fmax) continue;
    let band = bands.get(key);
    if (!band) bands.set(key, (band = { m: 0, re: 0, im: 0, c: 0, s: 0, n: 0 }));
    band.m += c.magnitude[i]!;
    band.re += Math.cos(c.phase[i]! * DEG);
    band.im += Math.sin(c.phase[i]! * DEG);
    band.c += c.coherence[i]!;
    band.s += c.spectrum[i]!;
    band.n++;
  }
  return [...bands.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([key, b]) => ({
      frequency: bandCentre(key, perOctave),
      magnitude: b.m / b.n,
      phase: Math.atan2(b.im, b.re) / DEG,
      coherence: b.c / b.n,
      spectrum: b.s / b.n,
    }));
}

export interface Feature {
  frequency: number;
  /** compared with the median of the two octaves around it */
  deviation: number;
  /** centre frequency / width at half the deviation (in dB). Somewhat higher than the Q of a matching filter */
  q: number;
  coherence: number;
}

/** Peaks and dips compared with the median of the two octaves around them, largest first. */
export function findFeatures(c: Curve, fmin: number, fmax: number, minDb = 3): { peaks: Feature[]; dips: Feature[] } {
  const perOctave = 24;
  const rows = bandRows(c, perOctave, 0, Infinity);
  const x = rows.map((r) => Math.log2(r.frequency));
  const deviation = rows.map((row, i) => {
    // median and not mean: a peak would lift its own reference
    const around = rows.filter((_, k) => Math.abs(x[k]! - x[i]!) <= 1).map((r) => r.magnitude).sort((a, b) => a - b);
    const middle = around.length >> 1;
    return row.magnitude - (around.length % 2 ? around[middle]! : (around[middle - 1]! + around[middle]!) / 2);
  });

  const find = (sign: number): Feature[] => {
    const found: Feature[] = [];
    let i = 0;
    while (i < rows.length) {
      if (sign * deviation[i]! <= 0) {
        i++;
        continue;
      }
      // one feature per stretch on the same side of the average
      let end = i;
      let best = i;
      for (; end < rows.length && sign * deviation[end]! > 0; end++) {
        if (sign * deviation[end]! > sign * deviation[best]!) best = end;
      }
      const height = deviation[best]!;
      const row = rows[best]!;
      if (Math.abs(height) >= minDb && row.frequency >= fmin && row.frequency <= fmax) {
        const edge = (step: number): number => {
          let k = best;
          while (rows[k + step] && sign * deviation[k + step]! > Math.abs(height) / 2) k += step;
          const next = k + step;
          if (!rows[next]) return x[k]!;
          const part = (sign * deviation[k]! - Math.abs(height) / 2) / (sign * (deviation[k]! - deviation[next]!));
          return x[k]! + part * (x[next]! - x[k]!);
        };
        const width = 2 ** edge(1) - 2 ** edge(-1);
        found.push({ frequency: row.frequency, deviation: height, q: row.frequency / width, coherence: row.coherence });
      }
      i = end;
    }
    return found.sort((a, b) => Math.abs(b.deviation) - Math.abs(a.deviation));
  };
  return { peaks: find(1), dips: find(-1) };
}

export interface Comb {
  delayMs: number;
  /** detour of the second path */
  distanceM: number;
  firstNotch: number;
  /** level of the reflection compared with the direct sound, estimated from the ripple */
  reflectionDb: number;
}

/**
 * Regular ripple over linear frequency = one additional path (reflection or second speaker).
 * Returns null if no delay stands out clearly.
 */
export function findComb(c: Curve, fmin: number, fmax: number): Comb | null {
  const rows = rawRows(c, fmin, fmax);
  if (rows.length < 64) return null;
  const n = 1024;
  const lo = rows[0]!.frequency;
  const step = (rows.at(-1)!.frequency - lo) / (n - 1);
  const y = new Float64Array(n);
  for (let i = 0, k = 0; i < n; i++) {
    const f = lo + i * step;
    while (k < rows.length - 2 && rows[k + 1]!.frequency < f) k++;
    const a = rows[k]!;
    const b = rows[k + 1]!;
    y[i] = a.magnitude + ((b.magnitude - a.magnitude) * (f - a.frequency)) / (b.frequency - a.frequency);
  }
  // remove the slow trend (third order), it would look like a very short delay
  const trend = polynomial(y, 3);
  for (let i = 0; i < n; i++) y[i] = (y[i]! - trend[i]!) * (0.5 - 0.5 * Math.cos((2 * Math.PI * (i + 0.5)) / n));

  // at least 3 ripples in the range, and at least 4 points per ripple
  const span = step * n;
  const spacing = (rows.at(-1)!.frequency - lo) / (rows.length - 1);
  const tauMin = 3 / span;
  const tauMax = Math.min(n / 4 / span, 1 / (4 * spacing), 0.05);
  const strength: number[] = [];
  const taus: number[] = [];
  for (let tau = tauMin; tau <= tauMax; tau += 0.25 / span) {
    let re = 0;
    let im = 0;
    for (let i = 0; i < n; i++) {
      const angle = 2 * Math.PI * tau * i * step;
      re += y[i]! * Math.cos(angle);
      im += y[i]! * Math.sin(angle);
    }
    taus.push(tau);
    strength.push((4 / n) * Math.hypot(re, im)); // amplitude of the ripple in dB, the window halves it
  }
  if (taus.length < 8) return null;
  const best = strength.indexOf(Math.max(...strength));
  const median = [...strength].sort((a, b) => a - b)[Math.floor(strength.length / 2)]!;
  if (strength[best]! < 1 || strength[best]! < 6 * median) return null;
  // 20*log10|1 + r*e^(jwt)| has the fundamental 8.69 * r dB
  const r = Math.min(1, strength[best]! / 8.686);
  const tau = taus[best]!;
  return { delayMs: tau * 1000, distanceM: tau * SPEED_OF_SOUND, firstNotch: 1 / (2 * tau), reflectionDb: db(r) };
}

/** Least squares polynomial over the index of the values. */
function polynomial(y: Float64Array, order: number): Float64Array {
  const n = y.length;
  const at = (i: number) => (2 * i) / (n - 1) - 1;
  const size = order + 1;
  const m = Array.from({ length: size }, () => new Array<number>(size + 1).fill(0));
  for (let i = 0; i < n; i++) {
    for (let r = 0; r < size; r++) {
      for (let k = 0; k < size; k++) m[r]![k]! += at(i) ** (r + k);
      m[r]![size]! += y[i]! * at(i) ** r;
    }
  }
  for (let p = 0; p < size; p++) {
    for (let r = 0; r < size; r++) {
      if (r === p) continue;
      const factor = m[r]![p]! / m[p]![p]!;
      for (let k = p; k <= size; k++) m[r]![k]! -= factor * m[p]![k]!;
    }
  }
  return Float64Array.from(y, (_, i) => m.reduce((sum, row, r) => sum + (row[size]! / row[r]!) * at(i) ** r, 0));
}

export interface Arrival {
  timeMs: number;
  levelDb: number;
  distanceM: number;
}

/** Strongest arrival, and later ones down to minDb below it. Times and distances relative to the strongest. */
export function findArrivals(h: Impulse, minDb = -20, maxMs = 50): { mainMs: number; polarity: 1 | -1; reflections: Arrival[] } {
  let main = 0;
  for (let i = 1; i < h.value.length; i++) if (Math.abs(h.value[i]!) > Math.abs(h.value[main]!)) main = i;
  const top = Math.abs(h.value[main]!);
  const start = h.time[main]!;
  const candidates: Arrival[] = [];
  for (let i = main + 1; i < h.value.length - 1; i++) {
    const after = h.time[i]! - start;
    if (after < 0.3 || after > maxMs) continue;
    const v = Math.abs(h.value[i]!);
    if (v < Math.abs(h.value[i - 1]!) || v < Math.abs(h.value[i + 1]!)) continue;
    const levelDb = db(v / top);
    if (levelDb >= minDb) candidates.push({ timeMs: after, levelDb, distanceM: (after / 1000) * SPEED_OF_SOUND });
  }
  // an arrival rings for a moment: keep only the strongest within 0.3 ms
  const reflections: Arrival[] = [];
  for (const c of candidates.sort((a, b) => b.levelDb - a.levelDb)) {
    if (reflections.every((r) => Math.abs(r.timeMs - c.timeMs) > 0.3)) reflections.push(c);
  }
  return { mainMs: start, polarity: h.value[main]! >= 0 ? 1 : -1, reflections: reflections.slice(0, 12) };
}

export interface DifferenceRow {
  frequency: number;
  /** a - b, dB */
  difference: number;
  /** a - b, degrees */
  phase: number;
  /** level of a + b as vectors, dB */
  sum: number;
  /** the lower one of both */
  coherence: number;
}

/** Both curves have to be on the same frequencies, otherwise they are averaged to bands first. */
export function compare(a: Curve, b: Curve, perOctave: number | "raw", fmin: number, fmax: number): DifferenceRow[] {
  const sameGrid = a.frequency.length === b.frequency.length && a.frequency.every((f, i) => f === b.frequency[i]);
  if (!sameGrid) {
    if (perOctave === "raw") {
      throw new Error("The traces have different frequency points (FFT size or sample rate), choose a resolution instead of raw.");
    }
    const other = new Map(bandRows(b, perOctave, fmin, fmax).map((r) => [bandOf(r.frequency, perOctave), r]));
    return bandRows(a, perOctave, fmin, fmax).flatMap((ra) => {
      const rb = other.get(bandOf(ra.frequency, perOctave));
      return rb ? [difference(ra, rb)] : [];
    });
  }
  const rows: DifferenceRow[] = [];
  const at = (c: Curve, i: number): Row => ({
    frequency: c.frequency[i]!,
    magnitude: c.magnitude[i]!,
    phase: c.phase[i]!,
    coherence: c.coherence[i]!,
    spectrum: 0,
  });
  for (let i = 0; i < a.frequency.length; i++) {
    if (a.frequency[i]! <= 0 || !Number.isFinite(a.magnitude[i]!) || !Number.isFinite(b.magnitude[i]!)) continue;
    rows.push(difference(at(a, i), at(b, i)));
  }
  if (perOctave === "raw") return rows.filter((r) => r.frequency >= fmin && r.frequency <= fmax);
  // difference first, then average: a delay between both would otherwise spoil the average of the phase
  const curve: Curve = {
    frequency: Float32Array.from(rows, (r) => r.frequency),
    magnitude: Float32Array.from(rows, (r) => r.difference),
    phase: Float32Array.from(rows, (r) => r.phase),
    coherence: Float32Array.from(rows, (r) => r.coherence),
    spectrum: Float32Array.from(rows, (r) => r.sum),
  };
  return bandRows(curve, perOctave, fmin, fmax).map((r) => ({
    frequency: r.frequency,
    difference: r.magnitude,
    phase: r.phase,
    sum: r.spectrum,
    coherence: r.coherence,
  }));
}

function difference(a: Row, b: Row): DifferenceRow {
  const la = 10 ** (a.magnitude / 20);
  const lb = 10 ** (b.magnitude / 20);
  const re = la * Math.cos(a.phase * DEG) + lb * Math.cos(b.phase * DEG);
  const im = la * Math.sin(a.phase * DEG) + lb * Math.sin(b.phase * DEG);
  return {
    frequency: a.frequency,
    difference: a.magnitude - b.magnitude,
    phase: wrap(a.phase - b.phase),
    sum: db(Math.hypot(re, im)),
    coherence: Math.min(a.coherence, b.coherence),
  };
}

export const wrap = (degrees: number): number => degrees - 360 * Math.round(degrees / 360);

/** Time difference from the slope of the phase difference. Positive: a arrives later than b. */
export function delayFromPhase(rows: DifferenceRow[]): number | null {
  if (rows.length < 4) return null;
  let previous = rows[0]!.phase;
  let sum = previous;
  const phase = rows.map((r) => {
    sum += wrap(r.phase - previous);
    previous = r.phase;
    return sum;
  });
  const mf = mean(rows.map((r) => r.frequency));
  const mp = mean(phase);
  let num = 0;
  let den = 0;
  rows.forEach((r, i) => {
    num += (r.frequency - mf) * (phase[i]! - mp);
    den += (r.frequency - mf) ** 2;
  });
  return (-num / den / 360) * 1000;
}

export const mean = (values: number[]): number => values.reduce((a, b) => a + b, 0) / values.length;

/** Frequencies at which both traces are equally loud, e.g. the crossover of sub and top. */
export function crossings(rows: DifferenceRow[]): DifferenceRow[] {
  return rows.filter((r, i) => i > 0 && Math.sign(r.difference) !== Math.sign(rows[i - 1]!.difference));
}
