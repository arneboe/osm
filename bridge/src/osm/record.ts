// Mic and reference as recorded signals. They only exist in memory and are deleted after the calculation, because the mic also
// hears people. What stays is the curve in OSM and, for sweeps, the impulse response in bridge/sessions.
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { python } from "../python.ts";
import type { OsmClient } from "./client.ts";
import { silence, wait } from "./noise.ts";
import { folder } from "./trace.ts";

export interface Quality {
  bands: { low: number; high: number; level: number; range: number; coherence: number; different: number }[];
  disturbed: number[];
  left_out?: number[];
}

export interface Recording {
  sampleRate: number;
  /** Hz, dB, degrees */
  calibration: number[][];
  /** base64 of 32 bit floats */
  mic: string;
  reference: string;
  /** dBFS */
  micPeak: number;
}

interface State {
  sampleRate: number;
  samples: number;
  wanted: number;
  calibration: number[][];
}

const CHUNK = 256 * 1024;
const IMPULSE = "Impulse response: ";
/** At the same generator level, OSM's sweep has 13 dB more average power than its pink noise (measured: -3 and -16 dB). */
export const SWEEP_LOUDER = 13;

function peak(samples: Buffer): number {
  const values = new Float32Array(samples.buffer.slice(samples.byteOffset, samples.byteOffset + samples.byteLength));
  let highest = 0;
  for (const v of values) highest = Math.max(highest, Math.abs(v));
  return 20 * Math.log10(highest || 1e-10);
}

/** Records while noise is running. */
export async function record(osm: OsmClient, source: string, seconds: number): Promise<Recording> {
  const { wanted } = await osm.request<State>("record_start", { source, seconds });
  try {
    const latest = Date.now() + seconds * 1000 + 3000;
    let state: State;
    for (;;) {
      await wait(200);
      state = await osm.request<State>("record_state");
      if (state.wanted < wanted) {
        const { ended } = await osm.request<any>("ping");
        throw new Error(`The noise ended early: ${ended}`);
      }
      if (state.samples >= wanted) break;
      if (Date.now() > latest) throw new Error("The measurement delivers no or not enough samples. Is the interface connected?");
    }
    const mic: Buffer[] = [], reference: Buffer[] = [];
    for (let from = 0; from < wanted; from += CHUNK) {
      const part = await osm.request<{ mic: string; reference: string }>("record_data", { from, count: CHUNK });
      mic.push(Buffer.from(part.mic, "base64"));
      reference.push(Buffer.from(part.reference, "base64"));
    }
    const all = Buffer.concat(mic);
    return {
      sampleRate: state.sampleRate, calibration: state.calibration, micPeak: peak(all),
      mic: all.toString("base64"), reference: Buffer.concat(reference).toString("base64"),
    };
  } finally {
    await osm.request("record_delete").catch(() => {});
  }
}

/** Seconds until the noise has reached its level. */
export const fadeIn = (limits: any, level: number): number => Math.max(0, level - limits.startLevel) / limits.fadeRate;

/** Sets the sweep and returns a function which sets what was there before. The generator has to be off. */
export async function useSweep(osm: OsmClient, from: number, to: number, duration: number): Promise<() => Promise<void>> {
  const names = ["startFrequency", "endFrequency", "duration", "type"];
  const before = await osm.request<any>("get", { target: "generator", names });
  await osm.request("set", { target: "generator", values: { startFrequency: from, endFrequency: to, duration } });
  return async () => {
    await silence(osm); // its settings are locked while it runs
    await osm.request("set", { target: "generator", values: before });
  };
}

interface Options {
  name: string;
  level: number;
  seconds: number;
  sweep: boolean;
  notes?: string | undefined;
  outputs?: number[] | undefined;
  channels?: number[] | undefined;
}

/** Plays and records. The returned function calculates and stores, it is called when the noise is off again. */
export async function measureRecorded(osm: OsmClient, keepAlive: () => void, args: Options, live: { uuid: string }) {
  const { limits } = await osm.request<any>("status");
  const { sampleRate, delay, gain } = await osm.request<any>("get", { target: `source:${live.uuid}`, names: ["sampleRate", "delay", "gain"] });
  // the same points as the other traces, so that they can be compared. The LTW mode has no fixed distance, then FFT16
  const { total } = await osm.request<{ total: number }>("data", { source: live.uuid, domain: "frequency", from: 1e9 });
  const nfft = total >= 1024 && (total & (total - 1)) === 0 ? total * 2 : 65536;
  const period = Math.max(nfft, 2 ** Math.ceil(Math.log2(5 * sampleRate)));
  const sweeps = Math.max(2, Math.round((args.seconds * sampleRate) / period));
  const seconds = args.sweep ? (sweeps * period + 64) / sampleRate : args.seconds;
  const settle = args.sweep ? period / sampleRate + 0.3 : Math.max(1, (2 * nfft) / sampleRate);

  // as loud as noise would be, so that nobody is surprised by the other method
  const level = args.sweep ? args.level - SWEEP_LOUDER : args.level;

  // half a sample less, so that rounding cannot make it one longer
  const restore = args.sweep ? await useSweep(osm, 20, Math.min(20000, sampleRate * 0.45), (period - 0.5) / sampleRate) : undefined;
  let recording: Recording;
  let device: string;
  try {
    const noise = await osm.request<any>("noise_start", {
      level, duration: Math.ceil(fadeIn(limits, level) + settle + seconds + 4), type: args.sweep ? "SineSweep" : "Pink",
      reason: `Measure ${args.name}`, ...(args.channels ? { channels: args.channels } : {}),
    });
    device = noise.device;
    keepAlive();
    await wait((noise.fadeIn + settle) * 1000);
    recording = await record(osm, live.uuid, seconds);
  } finally {
    await silence(osm);
    await restore?.();
  }
  if (recording.micPeak > -1) throw new Error(`The mic input was overloaded (${recording.micPeak.toFixed(1)} dBFS). Lower the noise or the gain of the mic.`);

  const finish = async (extraNotes: string[]) => {
    const { mic, reference, calibration } = recording;
    const result = await python<any>("transfer", { mic, reference, calibration, rate: sampleRate, nfft, sweep: args.sweep ? period : undefined });
    const quality = result.quality as Quality;
    if (!quality.bands.some((b) => b.coherence > 0.8)) {
      throw new Error("The mic does not hear the noise: coherence is below 0.8 in every band. Check cables, amps, phantom power and the selected inputs.");
    }
    let impulse: string | undefined;
    if (result.impulse) {
      const bytes = Buffer.from(result.impulse, "base64");
      const hash = createHash("sha256").update(bytes).digest("hex").slice(0, 8);
      impulse = `${args.name.replace(/[^\p{L}\p{N}_-]+/gu, "_")}-long-impulse-${hash}.f32`;
      mkdirSync(folder, { recursive: true });
      writeFileSync(join(folder, impulse), bytes);
    }
    const how = args.sweep ? `${sweeps} sweeps of ${(period / sampleRate).toFixed(2)} s` : `Pink noise, ${seconds} s recorded`;
    const uuid = await storeCurve(osm, args.name, result, [
      args.notes, `${how}, ${level} dBFS${args.outputs?.length ? `, DSP output ${args.outputs.join(" + ")}` : ""}, averaged in the complex plane`,
      ...extraNotes, `delay: ${((1000 * delay) / sampleRate).toFixed(3)}ms gain: ${gain.toFixed(2)}dB`, `${device} ${sampleRate / 1000}kHz${calibration.length ? " calibrated" : ""}`,
      impulse && `${IMPULSE}${impulse} ${sampleRate} Hz`, `Date: ${new Date().toLocaleString("sv")}`,
    ]);
    return { uuid, device, method: how, generatorLevel: level, micPeak: Number(recording.micPeak.toFixed(1)), quality };
  };
  return { finish };
}

const floats = (base64: string): Float32Array => {
  const bytes = Buffer.from(base64, "base64");
  return new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
};

/** Puts a calculated curve into OSM as a stored trace. */
async function storeCurve(osm: OsmClient, name: string, curve: Record<"frequency" | "magnitude" | "phase" | "coherence", string>, notes: (string | undefined)[]): Promise<string> {
  const [f, m, p, c] = [floats(curve.frequency), floats(curve.magnitude), floats(curve.phase), floats(curve.coherence)];
  // OSM takes a file with more than +30 dB for absolute levels and moves it, so it is imported lower and raised again
  let highest = -Infinity;
  for (const x of m) highest = Math.max(highest, x);
  const offset = highest > 25 ? Math.ceil(highest) : 0;
  const lines = Array.from(f, (x, i) => `${x.toFixed(6)}\t${(m[i]! - offset).toFixed(4)}\t${p[i]!.toFixed(3)}\t${c[i]!.toFixed(4)}`);
  const place = mkdtempSync(join(tmpdir(), "osm-curve-"));
  try {
    const file = join(place, "curve.txt");
    writeFileSync(file, lines.join("\n") + "\n");
    const old = new Set((await osm.request<any>("status")).sources.map((s: any) => s.uuid));
    if (!(await osm.request("invoke", { target: "list", method: "import", arguments: [file, 0] }))) throw new Error("OSM could not import the curve.");
    const uuid = (await osm.request<any>("status")).sources.find((s: any) => !old.has(s.uuid)).uuid as string;
    await osm.request("set", { target: `source:${uuid}`, values: { name, notes: notes.filter(Boolean).join("\n"), ...(offset ? { gain: offset } : {}) } });
    return uuid;
  } finally {
    rmSync(place, { recursive: true, force: true });
  }
}

export const notesOf = async (osm: OsmClient, uuid: string): Promise<string> =>
  (await osm.request<{ notes?: string }>("get", { target: `source:${uuid}`, names: ["notes"] }).catch(() => ({ notes: "" }))).notes ?? "";

/** File and sample rate of the long impulse response, if the trace was measured with sweeps. */
export function impulseFile(notes: string): { file: string; rate: number } | null {
  const found = notes.split("\n").find((l) => l.startsWith(IMPULSE))?.slice(IMPULSE.length).match(/^([\p{L}\p{N}_-]+\.f32) (\d+) Hz$/u);
  return found ? { file: join(folder, found[1]!), rate: Number(found[2]) } : null;
}

/** The delay which was set in OSM during the measurement, ms. */
export const delayOf = (notes: string): number => Number(notes.match(/(?:^|\s)delay: (-?[\d.]+)ms/)?.[1] ?? 0);
