// The tools for measuring with a real OSM and a simulated DSP. Makes no sound: the output channel does not exist, and mic
// and reference are both OSM's internal loop from the generator, so the result has to be a flat line at 0 dB.
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { OsmClient } from "../src/osm/client.ts";
import { changesFor, curveOf, decode } from "../src/osm/settings.ts";
import { readCurve } from "../src/osm/trace.ts";

const folder = mkdtempSync(join(tmpdir(), "osm-measure-"));
const controlFile = join(folder, "control.json");
const osm = new OsmClient(async () => JSON.parse(readFileSync(controlFile, "utf8")));
const mcp = new Client({ name: "test", version: "1" });
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const near = (actual: number, expected: number, tolerance: number, what = "") =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${what} ${actual} instead of ${expected}`);
let program: ChildProcess;
let live = "";

async function call(name: string, args: object): Promise<string> {
  const result = await mcp.callTool({ name, arguments: args as Record<string, unknown> });
  const text = (result.content as { text: string }[])[0]!.text;
  if (result.isError) throw new Error(text);
  return text;
}
const rows = (table: string): number[][] => table.split("\n").filter((l) => /^-?\d/.test(l)).map((l) => l.split(",").map(Number));
const state = async () => (await osm.request<any>("dsp_state")).state;
const apply = (changes: object) => osm.request("dsp_apply", { changes, reason: "test" });
before(async () => {
  program = spawn(process.env.OSM_EXE ?? "", { env: { ...process.env, OSM_DATA_FOLDER: folder.replaceAll("\\", "/"), OSM_DSP: "simulated" }, stdio: "ignore" });
  for (let i = 0; i < 100 && !existsSync(controlFile); i++) await wait(100);
  await mcp.connect(new StdioClientTransport({
    command: process.execPath, args: [join(import.meta.dirname, "../src/server.ts")],
    env: { ...(process.env as Record<string, string>), OSM_CONTROL_FILE: controlFile, OSM_SESSIONS: join(folder, "sessions") },
  }));
  for (let i = 0; i < 50 && !(await osm.request<any>("dsp_state")).connected; i++) await wait(100);
  live = "source:" + (await osm.request<any>("status")).sources[0].uuid;
  await osm.request("set", { target: live, values: { dataChanel: 64, referenceChanel: 64, mode: 6, name: "loop" } });
});

after(async () => {
  await mcp.close();
  osm.close();
  const closed = new Promise((resolve) => program.once("exit", resolve));
  program.kill();
  await closed;
  rmSync(folder, { recursive: true, force: true });
});

const noise = { level: -40, seconds: 3, channels: [63] };

test("measure: stores a trace with the DSP settings, noise off and mutes as before", async () => {
  await apply({ "out1.mute": true, "out2.mute": false, "out1.lowPass.type": "LR-24", "out1.lowPass.frequency": 1600, "out1.eq2.type": "peak",
    "out1.eq2.frequency": 500, "out1.eq2.gain": -4, "out1.eq2.q": 2, "out1.delay": 1 });
  let during: boolean[] = [];
  const running = call("measure", { name: "first", outputs: [1], notes: "test", ...noise });
  for (let i = 0; i < 100 && during.length === 0; i++, await wait(100)) {
    if ((await osm.request<any>("status")).noise.running) during = (await state()).outputs.map((o: any) => o.mute);
  }
  const [summary, ...table] = (await running).split("\n");
  assert.deepEqual(during.slice(0, 2), [false, true], "only output 1 while measuring");
  assert.deepEqual((await state()).outputs.slice(0, 2).map((o: any) => o.mute), [true, false]);
  const status = await osm.request<any>("status");
  assert.equal(status.noise.running, false);
  assert.ok(JSON.parse(summary!).readings >= 2);
  for (const [low, , level, , coherence] of rows(table.join("\n"))) {
    near(level!, 0, 0.1, `${low} Hz`);
    near(coherence!, 1, 0.02);
  }

  // the notes describe the filter completely, also after the DSP has changed
  const { uuid } = status.sources.find((s: any) => s.name === "first");
  const { notes } = await osm.request<any>("get", { target: `source:${uuid}`, names: ["notes"] });
  const settings = decode(notes)!;
  assert.equal(settings[1]!.delay, (await state()).outputs[0].delay);
  const then = await curveOf(osm, 1);
  await apply({ "out1.eq2.gain": 6, "out1.eq3.type": "lowShelf", "out1.eq3.frequency": 200, "out1.eq3.gain": 5, "out1.gain": -3 });
  assert.notDeepEqual(await curveOf(osm, 1), then);
  (await curveOf(osm, 1, changesFor(settings, 1))).forEach((row, i) => row.forEach((value, k) => near(value, then[i]![k]!, 1e-6)));
});

test("check_change: the loop does not contain the DSP, so nothing has changed although 5 dB were expected", async () => {
  await call("measure", { name: "second", outputs: [1], ...noise });
  const table = rows(await call("check_change", { before: "first", after: "second", output: 1, fmin: 50, fmax: 100, resolution: 3 }));
  // expected: the power average over the third octave of the change between the settings in the notes of both traces,
  // here from OSM's curves on an even grid in Hz like the bins of the FFT
  const settingsOf = async (name: string) => {
    const { uuid } = (await osm.request<any>("status")).sources.find((s: any) => s.name === name);
    return decode((await osm.request<any>("get", { target: `source:${uuid}`, names: ["notes"] })).notes)!;
  };
  const [from, to] = [await curveOf(osm, 1, changesFor(await settingsOf("first"), 1)), await curveOf(osm, 1, changesFor(await settingsOf("second"), 1))];
  const at = (rows: [number, number, number][], f: number) => {
    const i = rows.findIndex((r) => r[0] >= f);
    const [f0, l0] = rows[i - 1]!, [f1, l1] = rows[i]!;
    return l0 + ((l1 - l0) * Math.log(f / f0)) / Math.log(f1 / f0);
  };
  const expectedIn = (centre: number) => {
    const half = 2 ** (1 / 6);
    const grid = Array.from({ length: 400 }, (_, i) => (centre / half) + ((i + 0.5) / 400) * (centre * half - centre / half));
    return 10 * Math.log10(grid.reduce((sum, f) => sum + 10 ** ((at(to, f) - at(from, f)) / 10), 0) / grid.length);
  };
  for (const [f, measured, corrected, expected] of table) {
    near(measured!, 0, 0.1, `${f} Hz`);
    near(corrected!, 0, 0.1);
    // lowShelf +5 dB at 200 Hz and -3 dB of gain, a little of the peak at 500 Hz
    near(expected!, expectedIn(f!), 0.06, `expected at ${f} Hz`); // the table is rounded to 0.1 dB
  }
  assert.equal(table.length, 3); // 62.5, 79 and 99 Hz
});

test("positions and show_traces", async () => {
  for (const [, average, , , spread] of rows(await call("positions", { traces: ["first", "second"], resolution: 1 }))) {
    near(average!, 0, 0.1);
    near(spread!, 0, 0.1);
  }
  await call("show_traces", { names: ["second"] });
  const shown = (await osm.request<any>("status")).sources.filter((s: any) => s.active).map((s: any) => s.name);
  assert.deepEqual(shown, ["loop", "second"]);
});

test("measure refuses: used name, mic without signal, high pass below the limit of the speaker", async () => {
  await assert.rejects(call("measure", { name: "first", ...noise }), /already a trace called first/);
  await osm.request("dsp_speaker", { output: 2, values: { highPassMin: 1000 }, reason: "test" });
  await assert.rejects(call("measure", { name: "third", outputs: [2], ...noise }), /at least 1000 Hz, now it is off/);
  assert.equal((await osm.request<any>("status")).noise.running, false);
  await osm.request("set", { target: live, values: { dataChanel: 0 } });
  await assert.rejects(call("measure", { name: "third", outputs: [1], ...noise }), /does not hear the noise/);
  assert.equal((await osm.request<any>("status")).noise.running, false);
  assert.deepEqual((await state()).outputs.slice(0, 2).map((o: any) => o.mute), [true, false]);
});

test("a trace without DSP settings: clear message", async () => {
  await assert.rejects(call("closed_box", { trace: "loop", output: 1 }), /do not contain the DSP settings of output 1/);
});

test("the curve of the DSP and a plan can be combined with a measurement", async () => {
  const add = async (operation: string, type: string, sources: string[], values: object = {}) => {
    const union = await osm.request<string>("invoke", { target: "list", method: "addUnion" });
    await osm.request("set", { target: `source:${union}`, values: { count: sources.length, operation, type, autoName: false, ...values } });
    for (const [i, s] of sources.entries()) await osm.request("invoke", { target: `source:${union}`, method: "setSource", arguments: [i, s] });
    await osm.request("set", { target: `source:${union}`, values: { active: true } });
    return union;
  };
  const first = (await osm.request<any>("status")).sources.find((s: any) => s.name === "first").uuid;
  await osm.request("set", { target: live, values: { dataChanel: 64 } });
  await apply({ "out3.eq1.type": "peak", "out3.eq1.frequency": 1000, "out3.eq1.gain": 6, "out3.eq1.q": 2, "out3.delay": 0 });
  const { trace: now } = await osm.request<any>("dsp_trace", { output: 3 });
  const { trace: plan } = JSON.parse(await call("dsp_trace", { output: 3, changes: { "out3.eq1.gain": -6 }, name: "plan" }));
  const [sumNow, sumPlan] = [await add("Apply", "Vector", [first, now]), await add("Apply", "Vector", [first, plan])];
  const at = async (source: string, f: number) => {
    const { data } = await readCurve(osm, source);
    return data.magnitude[data.frequency.findIndex((x) => x >= f)]!;
  };
  await wait(1000);
  near(await at(sumNow, 1000), 6, 0.1);
  near(await at(sumPlan, 1000), -6, 0.1);
  // the first one follows the DSP, the plan does not
  await apply({ "out3.eq1.gain": 3 });
  await wait(1000);
  near(await at(sumNow, 1000), 3, 0.1);
  near(await at(sumPlan, 1000), -6, 0.1);
  assert.equal((await osm.request<any>("get", { target: `source:${sumNow}`, names: ["active"] })).active, true);

  // positions: a copy which is 10 dB quieter everywhere has the same shape
  await osm.request("invoke", { target: "list", method: "cloneItem", arguments: [plan] });
  const quiet = (await osm.request<any>("status")).sources.find((s: any) => s.type === "Stored" && s.uuid !== plan && s.name.startsWith("plan")).uuid;
  await osm.request("set", { target: `source:${quiet}`, values: { gain: -10 } });
  const flat = await add("Avg", "Power", [plan, quiet]);
  const matched = await add("Avg", "Power", [plan, quiet], { matchLevels: true });
  const same = await add("Spread", "dB", [plan, quiet]);
  const different = await add("Spread", "dB", [plan, now]);
  await wait(1500);
  near(await at(matched, 1000), -6, 0.05, "matched");
  near(await at(flat, 1000), -6 + 10 * Math.log10((1 + 0.1) / 2), 0.05, "not matched");
  near(await at(same, 1000), 0, 0.02, "same shape");
  // the same as the calculation in Python, which has its own implementation
  const table = rows(await call("positions", { traces: [plan, now], fmin: 200, fmax: 8000, resolution: 6 }));
  for (const [f, , , , spread] of table) near(await at(different, f!), spread!, 0.25, `spread at ${f} Hz`);
  assert.ok(Math.max(...table.map((r) => r[4]!)) > 4);
});
