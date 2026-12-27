// The tools which work with recorded signals, with a real OSM and a simulated DSP. Makes no sound: the output channel does not
// exist, and mic and reference are both OSM's internal loop. Speakers and rooms are calculated curves which are imported.
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { OsmClient } from "../src/osm/client.ts";
import { readCurve } from "../src/osm/trace.ts";

const folder = mkdtempSync(join(tmpdir(), "osm-room-"));
const sessions = join(folder, "sessions");
const controlFile = join(folder, "control.json");
const osm = new OsmClient(async () => JSON.parse(readFileSync(controlFile, "utf8")));
const mcp = new Client({ name: "test", version: "1" });
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const near = (actual: number, expected: number, tolerance: number, what = "") =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${what} ${actual} instead of ${expected}`);
let program: ChildProcess;
let live = "";

async function call(name: string, args: object): Promise<string> {
  const result = await mcp.callTool({ name, arguments: args as Record<string, unknown> }, undefined, { timeout: 180_000 });
  const text = (result.content as { text: string }[])[0]!.text;
  if (result.isError) throw new Error(text);
  return text;
}
const rows = (table: string): string[][] => table.split("\n").filter((l) => /^-?\d/.test(l)).map((l) => l.split(","));
const set = (values: object, target = live) => osm.request("set", { target, values });
const find = async (name: string) => (await osm.request<any>("status")).sources.find((s: any) => s.name === name);
const notes = async (name: string) => (await osm.request<any>("get", { target: `source:${(await find(name)).uuid}`, names: ["notes"] })).notes as string;

before(async () => {
  program = spawn(process.env.OSM_EXE ?? "", { env: { ...process.env, OSM_DATA_FOLDER: folder.replaceAll("\\", "/"), OSM_DSP: "simulated" }, stdio: "ignore" });
  for (let i = 0; i < 100 && !existsSync(controlFile); i++) await wait(100);
  await mcp.connect(new StdioClientTransport({
    command: process.execPath, args: [join(import.meta.dirname, "../src/server.ts")],
    env: { ...(process.env as Record<string, string>), OSM_CONTROL_FILE: controlFile, OSM_SESSIONS: sessions },
  }));
  for (let i = 0; i < 50 && !(await osm.request<any>("dsp_state")).connected; i++) await wait(100);
  live = "source:" + (await osm.request<any>("status")).sources[0].uuid;
  await set({ dataChanel: 64, referenceChanel: 64, mode: 6, name: "loop" });
});

after(async () => {
  await mcp.close();
  osm.close();
  const closed = new Promise((resolve) => program.once("exit", resolve));
  program.kill();
  await closed;
  rmSync(folder, { recursive: true, force: true });
});

const noise = { level: -40, channels: [63] };

test("a recording is only possible while noise is running, and ends with it", async () => {
  await assert.rejects(osm.request("record_start", { source: live.slice(7), seconds: 2 }), /only possible while noise is running/);
  await assert.rejects(osm.request("record_state"), /no recording/);
  await osm.request("noise_start", { ...noise, duration: 20, type: "Pink" });
  await assert.rejects(osm.request("record_start", { source: live.slice(7), seconds: 61 }), /between 0 and 60/);
  await osm.request("record_start", { source: live.slice(7), seconds: 15 });
  await wait(1000);
  await osm.request("noise_stop");
  await wait(1200);
  const { samples, wanted, sampleRate } = await osm.request<any>("record_state");
  assert.equal(samples, wanted);
  near(samples / sampleRate, 1.3, 0.6, "seconds");
  const part = await osm.request<any>("record_data", { from: 0, count: 1000 });
  assert.equal(Buffer.from(part.mic, "base64").length, 4000);
  assert.equal(part.mic, part.reference);
  await osm.request("record_delete");
  await assert.rejects(osm.request("record_data", { from: 0, count: 10 }), /no recording/);
});

test("recorded noise and sweeps show the same curve as OSM, with delay and mic calibration", async () => {
  // a mic curve with level and phase, and a delay in OSM
  writeFileSync(join(folder, "mic.txt"), "20\t0\t0\n1000\t0\t0\n10000\t6\t40\n20000\t6\t40\n");
  assert.equal(await osm.request("invoke", { target: live, method: "loadCalibrationFile", arguments: [join(folder, "mic.txt")] }), true);
  await set({ calibration: true, delay: 48 });
  const generator = { startFrequency: 100, endFrequency: 5000, duration: 3 };
  await set(generator, "generator");
  await call("measure", { name: "as OSM", seconds: 3, ...noise });
  const recorded = JSON.parse((await call("measure", { name: "recorded", method: "recorded", seconds: 8, outputs: [1], notes: "place 1", ...noise })).split("\n")[0]!);
  const sweep = JSON.parse((await call("measure", { name: "sweep", method: "sweep", seconds: 11, ...noise })).split("\n")[0]!);
  assert.deepEqual([recorded.disturbedParts, sweep.disturbedParts], [[], []]);
  assert.match(sweep.method, /^2 sweeps of 5\.\d+ s$/);
  assert.equal(sweep.generatorLevel, noise.level - 13);
  near(sweep.micPeak, noise.level - 13, 1, "the sweep is as loud as the noise, with lower peaks");
  await set({ calibration: false, delay: 0 });

  const want = (await readCurve(osm, "as OSM")).data;
  for (const name of ["recorded", "sweep"]) {
    const { data } = await readCurve(osm, name);
    assert.equal(data.frequency.length, want.frequency.length);
    for (const f of [60, 200, 1000, 3000, 10000, 15000]) {
      const i = want.frequency.findIndex((x) => x >= f);
      near(data.frequency[i]!, want.frequency[i]!, 0.01);
      // the loop is flat, so what remains is exactly the mic curve
      near(data.magnitude[i]!, -6 * Math.min(1, Math.max(0, (f - 1000) / 9000)), 0.05, `${name}, ${f} Hz, dB`);
      near(data.magnitude[i]!, want.magnitude[i]!, 0.1, `${name}, ${f} Hz, dB as OSM`);
      const turn = data.phase[i]! - want.phase[i]!;
      near(turn - 360 * Math.round(turn / 360), 0, 1.5, `${name}, ${f} Hz, degrees as OSM`);
      assert.ok(data.coherence[i]! > 0.99, `${name}, ${f} Hz: coherence ${data.coherence[i]}`);
    }
  }
  // the notes carry what the other tools need, the recording is gone, the generator is as before
  assert.match(await notes("recorded"), /^place 1\nPink noise[\s\S]*DSP settings: \{"1"[\s\S]*delay: 1\.0/);
  const file = (await notes("sweep")).match(/Impulse response: (\S+) (\d+) Hz/)!;
  assert.ok(existsSync(join(sessions, file[1]!)));
  await assert.rejects(osm.request("record_state"), /no recording/);
  assert.deepEqual(await osm.request("get", { target: "generator", names: Object.keys(generator) }), generator);
  assert.equal(readdirSync(tmpdir()).some((n) => n.startsWith("osm-curve-")), false, "no temporary files are left");
});

test("OSM's live curve is right at fractions of the sample rate, where an offset in the signal used to show up", async () => {
  await set({ delay: 48 });
  await osm.request("noise_start", { ...noise, duration: 40, type: "Pink" });
  const errors: number[] = [];
  try {
    for (let i = 0; i < 28; i++) {
      await wait(1000);
      await osm.request("ping");
      if (i < 11 || i % 4) continue;
      const { data } = await readCurve(osm, live.slice(7));
      // 6000, 7500, ... 19500 Hz at 48 kHz
      for (let k = 8192; k <= 26624; k += 2048) errors.push(Math.abs(data.magnitude[k]!));
    }
  } finally {
    await osm.request("noise_stop");
    await set({ delay: 0 });
    await wait(1000);
  }
  // half of them were wrong by more than 0.1 dB. Elsewhere it is one of 500 points, because OSM averages |mic| / |reference|
  const wrong = errors.filter((e) => e > 0.1).length;
  assert.ok(wrong <= 2, `${wrong} of ${errors.length} points are wrong by more than 0.1 dB, the worst by ${Math.max(...errors).toFixed(2)} dB`);
});

test("no signal at the mic: clear message, noise off", async () => {
  await set({ dataChanel: 0 });
  try {
    await assert.rejects(call("measure", { name: "nothing", method: "recorded", seconds: 4, ...noise }), /does not hear the noise/);
  } finally {
    await set({ dataChanel: 64 });
  }
  assert.equal((await osm.request<any>("status")).noise.running, false);
});

// LR-24 as complex numbers on the points of FFT16 at 48 kHz
const STEP = 48000 / 65536;
type Z = [number, number];
const mul = (a: Z, b: Z): Z => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
const late = (f: number, ms: number): Z => [Math.cos((2 * Math.PI * f * ms) / 1000), -Math.sin((2 * Math.PI * f * ms) / 1000)];
function crossover(f: number, high: boolean): Z {
  const x = f / 100, [re, im] = [1 - x * x, Math.SQRT2 * x], power = re * re + im * im;
  const one: Z = [re / power, -im / power];
  const squared = mul(one, one);
  return high ? [squared[0] * x ** 4, squared[1] * x ** 4] : squared;
}
async function importCurve(name: string, z: (f: number) => Z, text = ""): Promise<void> {
  const lines = Array.from({ length: 32768 }, (_, i) => {
    const [re, im] = z(i * STEP);
    return `${(i * STEP).toFixed(6)}\t${(20 * Math.log10(Math.hypot(re, im) + 1e-7)).toFixed(4)}\t${((Math.atan2(im, re) * 180) / Math.PI).toFixed(3)}\t1`;
  });
  writeFileSync(join(folder, name), lines.join("\n") + "\n");
  assert.equal(await osm.request("invoke", { target: "list", method: "import", arguments: [join(folder, name), 0] }), true);
  if (text) await set({ notes: text }, `source:${(await find(name)).uuid}`);
}

test("sub_top: finds the delay at several places, also with another delay in OSM, and turns it into settings", async () => {
  const add = (a: Z, b: Z): Z => [a[0] + b[0], a[1] + b[1]];
  const places = [];
  for (const [i, difference] of [0, 0.4, -0.4].entries()) {
    const sub = (f: number) => mul(crossover(f, false), late(f, 14 + difference));
    const top = (f: number) => mul(crossover(f, true), late(f, 9));
    await importCurve(`sub${i}`, sub);
    // somebody has changed the delay in OSM by 3 ms between both measurements: the curve is turned, the sound is the same
    await importCurve(`top${i}`, i === 1 ? (f) => mul(top(f), late(f, -3)) : top, i === 1 ? "FFT power 16\tdelay: 3.00ms gain: 0.00dB" : "");
    await importCurve(`both${i}`, (f) => add(sub(f), top(f)));
    places.push({ sub: `sub${i}`, top: `top${i}`, both: `both${i}` });
  }
  await osm.request("dsp_apply", { changes: { "out1.delay": 0, "out2.delay": 1, "out3.delay": 0, "out3.invert": false }, reason: "test" });
  const answer = await call("sub_top", { places, subOutputs: [3], topOutputs: [1, 2] });
  const { best, changesForDspApply } = JSON.parse(answer.split("\n")[0]!);
  near(best.subLaterMs, -5, 0.11);
  assert.equal(best.invertSub, false);
  assert.ok(best.worstPlaceDb > -0.2);
  // the sub has no delay which could be taken away, so both ways of the top wait
  assert.deepEqual(Object.keys(changesForDspApply), ["out1.delay", "out2.delay"]);
  near(changesForDspApply["out1.delay"], 5, 0.11);
  near(changesForDspApply["out2.delay"], 6, 0.11);
  for (const row of answer.split("\n").filter((l) => /^sub\d,/.test(l))) near(Number(row.split(",")[5]), 0, 0.05, "check with both");

  // a planned delay is part of the calculation. Without notes from measure that is not possible
  await assert.rejects(call("sub_top", { places, subOutputs: [3], topOutputs: [1], changes: { "out1.delay": 5 } }), /do not contain the DSP settings of output 3/);
  const settings = (n: number) => `DSP settings: {"${n}":{"highPass":["off",100],"lowPass":["off",100],"gain":0,"delay":0,"invert":false,"eq":[]}}`;
  for (const [i] of places.entries()) {
    await set({ notes: settings(3) }, `source:${(await find(`sub${i}`)).uuid}`);
    await set({ notes: `${settings(1)}${i === 1 ? "\ndelay: 3.00ms" : ""}` }, `source:${(await find(`top${i}`)).uuid}`);
  }
  await osm.request("dsp_apply", { changes: { "out3.highPass.type": "off", "out3.lowPass.type": "off", "out1.highPass.type": "off", "out1.lowPass.type": "off" }, reason: "test" }).catch(() => {});
  const planned = JSON.parse((await call("sub_top", { places, subOutputs: [3], topOutputs: [1], changes: { "out1.delay": 5 } })).split("\n")[0]!);
  near(planned.best.subLaterMs, 0, 0.11);
});

test("positions: real levels and another reference", async () => {
  await importCurve("loud", () => [2, 0]);
  await importCurve("quiet", () => [1, 0]);
  const args = { traces: ["loud", "quiet"], fmin: 40, fmax: 100, resolution: 3 };
  const real = (await call("positions", { ...args, reference: "none" })).split("\n");
  assert.equal(real[1], "Hz,average,lowest,highest,spread");
  near(Number(real[2]!.split(",")[3]) - Number(real[2]!.split(",")[2]), 6, 0.11);
  const relative = rows(await call("positions", { ...args, reference: [40, 100] }));
  assert.ok(relative.every((r) => Number(r[4]) === 0));
});

test("reverberation: a calculated room with a mode", async () => {
  // deterministic noise, 0.9 s, and 45 Hz ringing for 2.5 s
  const h = new Float32Array(2 ** 18);
  let seed = 1;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647 - 0.5;
  for (let i = 0; i < h.length - 1000; i++) {
    const t = i / 48000;
    h[i + 1000] = 0.05 * random() * 10 ** ((-3 * t) / 0.9) + 0.012 * Math.sin(2 * Math.PI * 45 * t) * 10 ** ((-3 * t) / 2.5);
  }
  h[1000] = 1;
  mkdirSync(sessions, { recursive: true });
  writeFileSync(join(sessions, "calculated-long-impulse.f32"), Buffer.from(h.buffer));
  await importCurve("room", () => [1, 0], "Impulse response: calculated-long-impulse.f32 48000 Hz");
  const answer = await call("reverberation", { trace: "room", volume: 500 });
  const table = rows(answer);
  for (const f of ["500", "1000", "2000", "4000"]) near(Number(table.find((r) => r[0] === f)![1]), 0.9, 0.12, `${f} Hz`);
  const modes = answer.match(/^Modes: ([\d.]+) Hz \((\d+) ms\)$/m)!;
  near(Number(modes[1]), 45, 3);
  near(Number(modes[2]), 833, 200);
  near(Number(answer.match(/Schroeder frequency: (\d+)/)![1]), 2000 * Math.sqrt(0.9 / 500), 8);
  // without the file the short one of OSM is used, and imported curves have none
  await importCurve("only a curve", () => [1, 0]);
  await assert.rejects(call("reverberation", { trace: "only a curve" }), /no impulse response/);
});

test("sound_level: one line per second, right level, goes on without the bridge", async () => {
  await assert.rejects(call("sound_level", { action: "read" }), /no log yet/);
  await osm.request("noise_start", { ...noise, duration: 30, type: "Pink" });
  const beat = setInterval(() => osm.request("ping").catch(() => {}), 1000);
  try {
    await wait(5000); // fade-in and a full second
    await call("sound_level", { action: "start" });
    await assert.rejects(call("sound_level", { action: "start" }), /already running/);
    await wait(4500);
    await set({ gain: 10 });
    await wait(4500);
  } finally {
    clearInterval(beat);
    await osm.request("noise_stop");
  }
  const answer = await call("sound_level", { action: "stop" });
  await set({ gain: 0 });
  const [name] = readdirSync(join(folder, "levels"));
  const lines = readFileSync(join(folder, "levels", name!), "utf8").trim().split("\n").slice(1).map((l) => l.split(","));
  assert.ok(lines.length >= 8, `${lines.length} lines`);
  const seconds = lines.map((l) => Date.parse(l[0]!) / 1000);
  seconds.slice(1).forEach((s, i) => assert.equal(s - seconds[i]!, 1, "no second is missing"));
  // compared once with a recording and the A weighting of the standard: 99.7 dB(A) with -20 dBFS
  near(Number(lines[1]![1]), 79.7, 0.5, "LAeq");
  near(Number(lines.at(-2)![1]) - Number(lines[1]![1]), 10, 0.5, "10 dB more gain");
  for (const [, a, c] of lines) assert.ok(Number(c) > Number(a) + 6 && Number(c) < Number(a) + 25, `peak ${c}, average ${a}`);
  assert.match(answer, /"running":false.*"ended":"stopped by Claude"/);
  assert.equal(rows(await call("sound_level", { action: "read", file: name })).length >= 1, true);
  await assert.rejects(call("sound_level", { action: "read", file: "../control.json" }));
});

test("limiter_test: the loop does not limit, so there is no answer, and everything is as before", async () => {
  const before = await osm.request("get", { target: "generator", names: ["startFrequency", "endFrequency", "duration", "type"] });
  await osm.request("dsp_apply", { changes: { "out1.mute": true, "out2.mute": false }, reason: "test" });
  const answer = await call("limiter_test", { output: 1, noAmpConnected: true, from: -50, to: -38, channels: [63] });
  assert.match(answer, /^No result: the limiter did not reduce/);
  const table = answer.split("\n").filter((l) => /^(sweep|noise),/.test(l)).map((l) => l.split(","));
  assert.equal(table.length, 10);
  for (const [name, , reduction] of table) near(Number(reduction), 0, 0.1, name);
  for (let i = 1; i < 5; i++) near(Number(table[i]![1]) - Number(table[i - 1]![1]), 3, 0.2, "3 dB steps");
  assert.deepEqual((await osm.request<any>("dsp_state")).state.outputs.slice(0, 2).map((o: any) => o.mute), [true, false]);
  assert.deepEqual(await osm.request("get", { target: "generator", names: ["startFrequency", "endFrequency", "duration", "type"] }), before);
  await assert.rejects(call("limiter_test", { output: 1, noAmpConnected: false }));
});
