// The DSP control with a real OSM: rules for Claude, list of changes, presets, and the driver of the 4x4 Mini against a
// copy of the device in memory. Never touches a real DSP, because OSM_DSP fixes the device.
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { OsmClient } from "../src/osm/client.ts";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const near = (actual: number, expected: number, tolerance: number) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} instead of ${expected}`);

// Measured at output 1 of a real 4x4 Mini on 2026-12-25, relative to the same output with all bands off.
// type, frequency, gain, Q, then [dB, degrees] at MEASURED_AT
const MEASURED_AT = [63, 125, 200, 315, 500, 800, 1250, 2000];
type Measured = [string, number, number, number, [number, number][]];
const MEASURED: Measured[] = [
  ["peak", 500.2, 12, 2.011, [[0.23, 10.5], [1.01, 20.3], [2.53, 30.0], [6.19, 36.7], [12.01, 0.0], [6.09, -36.8], [2.52, -30.0], [0.98, -20.2]]],
  ["peak", 500.2, 6, 2.011, [[0.11, 2.9], [0.21, 7.2], [0.64, 12.0], [2.13, 18.6], [6.0, 0], [2.08, -18.5], [0.63, -11.9], [0.21, -7.3]]],
  ["peak", 500.2, -6, 2.011, [[-0.08, -3.6], [-0.21, -7.2], [-0.63, -11.9], [-2.13, -18.6], [-6.01, 0.0], [-2.08, 18.5], [-0.64, 12.0], [-0.22, 7.2]]],
  ["peak", 500.2, -12, 2.011, [[-0.27, -10.8], [-0.99, -20.2], [-2.53, -30.0], [-6.2, -36.7], [-12.0, 0], [-6.09, 36.8], [-2.52, 30.0], [-0.98, 20.2]]],
  ["peak", 500.2, 6, 8.03, [[-0.01, 0.7], [0.02, 2.0], [0.05, 3.4], [0.21, 7.2], [6.0, 0], [0.2, -7.0], [0.04, -3.3], [0.01, -1.9]]],
  ["lowShelf", 198.52, 9, 0.712, [[8.94, -11.2], [8.48, -24.2], [6.47, -37.9], [2.87, -38.8], [0.65, -25.8], [0.1, -14.9], [0.01, -9.0], [0.0, -5.5]]],
  ["lowShelf", 198.52, -9, 0.712, [[-8.99, 10.7], [-8.47, 24.2], [-6.48, 37.8], [-2.87, 38.8], [-0.65, 25.8], [-0.1, 14.9], [-0.02, 9.1], [0, 5.5]]],
  ["lowShelf", 198.52, 9, 2.011, [[9.48, -4.7], [11.24, -15.2], [11.97, -66.7], [-2.01, -75.2], [-2.52, -17.6], [-0.91, -6.6], [-0.36, -3.5], [-0.14, -2.0]]],
  ["highShelf", 500.2, 9, 0.712, [[-0.01, 7.1], [0.11, 15.0], [0.67, 26.0], [2.87, 38.8], [6.52, 37.6], [8.49, 24.0], [8.92, 14.2], [8.99, 8.4]]],
  ["highShelf", 500.2, -9, 0.712, [[0.0, -7.6], [-0.11, -15.0], [-0.67, -26.0], [-2.87, -38.8], [-6.53, -37.6], [-8.5, -24.0], [-8.93, -14.2], [-9.0, -8.4]]],
  ["lowPass", 500.2, 0, 0.712, [[-0.03, -10.5], [-0.01, -20.5], [-0.09, -33.8], [-0.6, -55.8], [-2.96, -90.0], [-8.76, -124.8], [-16.05, -146.2], [-24.2, -159.6]]],
  ["highPass", 198.52, 0, 0.712, [[-20.01, 153.3], [-8.66, 124.3], [-2.89, 89.4], [-0.6, 55.8], [-0.09, 33.5], [-0.01, 20.4], [0, 12.9], [0.0, 8.0]]],
  ["allPass1", 500.2, 0, 0.712, [[-0.02, 165.2], [-0.01, 152.0], [0.0, 136.4], [0, 115.6], [0, 90.0], [0, 64.0], [0, 43.5], [0, 27.9]]],
  ["allPass2", 500.2, 0, 2.011, [[-0.03, -7.6], [0.01, -15.0], [0.0, -26.7], [0.01, -54.9], [0.0, 180.0], [0.0, 54.0], [0, 26.6], [0, 15.0]]],
];

// The same for the crossover: type of both filters, high pass, low pass, then [dB, degrees] at CROSSOVER_AT
const CROSSOVER_AT = [63, 125, 250, 500, 1000, 2000, 4000, 8000];
const CROSSOVERS: [string, number, number, [number, number][]][] = [
  ["BW-6", 198.52, 3032.15, [[-10.39, 71.2], [-5.47, 55.4], [-2.15, 33.8], [-0.75, 12.4], [-0.61, -6.8], [-1.59, -27.6], [-4.44, -50.3], [-9.66, -69.5]]],
  ["BL-6", 198.52, 3032.15, [[-10.4, 71.1], [-5.47, 55.5], [-2.15, 33.8], [-0.75, 12.4], [-0.61, -6.8], [-1.59, -27.6], [-4.44, -50.3], [-9.66, -69.5]]],
  ["BW-12", 198.52, 3032.15, [[-19.94, 152.2], [-8.66, 120.8], [-1.45, 65.1], [-0.11, 20.3], [-0.06, -11.0], [-0.73, -50.3], [-6.19, -108.5], [-18.39, -148.9]]],
  ["BL-12", 198.52, 3032.15, [[-16.55, 138.7], [-6.96, 101.3], [-1.89, 54.2], [-0.51, 18.2], [-0.4, -10.0], [-1.28, -42.8], [-5.19, -89.3], [-15.06, -134.6]]],
  ["LR-12", 198.52, 3032.15, [[-20.82, 142.5], [-10.96, 110.9], [-4.3, 67.6], [-1.5, 24.8], [-1.21, -13.7], [-3.18, -55.2], [-8.89, -100.7], [-19.32, -139.0]]],
  ["BW-18", 198.52, 3032.15, [[-29.94, -130.1], [-12.28, -173.2], [-0.97, 94.1], [-0.02, 28.1], [-0.01, -15.2], [-0.33, -70.8], [-8.2, -167.8], [-27.5, 133.4]]],
  ["BL-18", 198.52, 3032.15, [[-21.96, -155.5], [-7.97, 143.5], [-1.84, 71.3], [-0.5, 23.5], [-0.39, -12.9], [-1.23, -55.9], [-5.6, -123.8], [-19.84, 161.3]]],
  ["BW-24", 198.52, 3032.15, [[-39.89, -52.6], [-16.17, -107.4], [-0.63, 122.3], [-0.0, 36.4], [-0.0, -19.8], [-0.14, -91.2], [-10.39, 132.5], [-36.61, 56.6]]],
  ["BL-24", 198.52, 3032.15, [[-26.65, -90.6], [-8.39, -179.6], [-1.85, 86.2], [-0.52, 28.3], [-0.41, -15.5], [-1.25, -67.4], [-5.71, -153.3], [-23.71, 99.7]]],
  ["LR-24", 198.52, 3032.15, [[-40.09, -57.1], [-17.32, -118.3], [-2.9, 130.3], [-0.22, 40.7], [-0.11, -22.1], [-1.47, -100.6], [-12.37, 143.1], [-36.73, 62.2]]],
];

class Osm {
  readonly folder = mkdtempSync(join(tmpdir(), "osm-dsp-"));
  readonly #mcp = new Client({ name: "test", version: "1" });
  #program: ChildProcess | undefined;
  /** plays the user, only possible with a simulated device */
  readonly #direct = new OsmClient(async () => JSON.parse(readFileSync(join(this.folder, "control.json"), "utf8")));
  direct(command: string, params: object): Promise<any> {
    return this.#direct.request(command, params);
  }
  user(params: object): Promise<any> {
    return this.#direct.request("dsp_test_user", params);
  }

  async start(dsp: string): Promise<void> {
    const controlFile = join(this.folder, "control.json");
    this.#program = spawn(process.env.OSM_EXE ?? "", {
      env: { ...process.env, OSM_DATA_FOLDER: this.folder.replaceAll("\\", "/"), OSM_DSP: dsp },
      stdio: "ignore",
    });
    for (let i = 0; i < 100 && !existsSync(controlFile); i++) await wait(100);
    assert.ok(existsSync(controlFile), "OSM did not start, see log.txt in " + this.folder);
    await this.#mcp.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [join(import.meta.dirname, "../src/server.ts")],
        env: { ...(process.env as Record<string, string>), OSM_CONTROL_FILE: controlFile, OSM_SESSIONS: join(this.folder, "sessions") },
      }),
    );
    for (let i = 0; i < 50 && !(await this.ok("dsp_state")).connected; i++) await wait(100);
  }

  async stop(): Promise<void> {
    await this.#mcp.close();
    this.#direct.close();
    const closed = new Promise((resolve) => this.#program?.once("exit", resolve));
    this.#program?.kill();
    await closed;
    rmSync(this.folder, { recursive: true, force: true });
  }

  async text(name: string, args: object = {}): Promise<string> {
    const result = await this.#mcp.callTool({ name, arguments: args as Record<string, unknown> });
    const text = (result.content as { text: string }[])[0]!.text;
    if (result.isError) throw new Error(text);
    return text;
  }
  async ok(name: string, args: object = {}): Promise<any> {
    return JSON.parse(await this.text(name, args));
  }
  /** the popup which asks the user: waits for it, answers, returns what it showed */
  async answer(allow: boolean): Promise<string[]> {
    for (let i = 0; i < 40; i++) {
      const { actions } = await this.direct("test_answer", {});
      if (actions) {
        await this.direct("test_answer", { allow });
        return actions;
      }
      await wait(50);
    }
    throw new Error("OSM does not ask the user");
  }
  /** refuses first, then allows the same call. Returns what the user saw and the result */
  async asks(name: string, args: object): Promise<{ actions: string[]; result: any }> {
    const old = await this.ok("dsp_state");
    const refused = assert.rejects(this.ok(name, args), /the user has not allowed this/);
    const actions = await this.answer(false);
    await refused;
    const { state, speakers, presets } = await this.ok("dsp_state");
    assert.deepEqual([state, speakers, presets], [old.state, old.speakers, old.presets], "refused, so nothing has changed");
    const allowed = this.ok(name, args);
    assert.deepEqual(await this.answer(true), actions);
    const result = await allowed;
    assert.deepEqual(await this.direct("test_answer", {}), {}, "asked only once");
    return { actions, result };
  }
  apply(changes: object, reason = "test"): Promise<any> {
    return this.ok("dsp_apply", { changes, reason });
  }
  async state(): Promise<any> {
    return (await this.ok("dsp_state")).state;
  }
}

describe("simulated DSP", () => {
  const osm = new Osm();
  before(() => osm.start("simulated"));
  after(() => osm.stop());

  test("connects and describes itself", async () => {
    const state = await osm.ok("dsp_state");
    assert.equal(state.connected, true);
    assert.equal(state.state.outputs.length, 3);
    assert.equal((await osm.ok("dsp_describe")).ranges["out.eq.gain"].max, 15);
    assert.equal(readdirSync(join(osm.folder, "dsp-backups")).length, 1, "a backup of the first state");
  });

  test("changes values, rounds, and reports old and new ones", async () => {
    const result = await osm.apply({ "out2.eq3.gain": -4.2, "out2.eq3.frequency": 160.4, "out2.name": "Sub" });
    assert.deepEqual(result.changes, [
      { value: "out2.eq3.frequency", from: 613, to: 160 },
      { value: "out2.eq3.gain", from: 0, to: -4 },
      { value: "out2.name", from: "Out 2", to: "Sub" },
    ]);
    assert.equal((await osm.state()).outputs[1].eq[2].gain, -4);
    assert.match((await osm.apply({ "out2.eq3.gain": -4 })).note, /nothing to change/);
  });

  test("refuses impossible values and then changes nothing", async () => {
    const old = await osm.state();
    await assert.rejects(osm.apply({ "out1.gain": -3, "out1.eq1.gain": 16 }), /allows -15 to 15 dB/);
    await assert.rejects(osm.apply({ "out1.eq1.type": "bell" }), /choices: peak, lowShelf, highShelf/);
    await assert.rejects(osm.apply({ "out4.gain": 0 }), /no value out4.gain/);
    await assert.rejects(osm.apply({ "out1.volume": 0 }), /no value out1.volume/);
    await assert.rejects(osm.apply({ "out1.mute": 1 }), /needs a value like off/);
    await assert.rejects(osm.apply({ "out1.sources": [3] }), /count from 1 to 2/);
    assert.deepEqual(await osm.state(), old);
  });

  test("restores a backup", async () => {
    await osm.apply({ "in1.gain": -10 });
    await osm.ok("dsp_revert", { backup: (await osm.ok("dsp_history")).backups.at(-1) });
    const { inputs, outputs } = await osm.state();
    assert.deepEqual([inputs[0].gain, outputs[1].name], [0, "Out 2"]);
  });

  test("the limiter needs the permission of the user", async () => {
    const { actions, result } = await osm.asks("dsp_apply", { changes: { "out1.gain": -1, "out1.limiter.threshold": 5 }, reason: "test" });
    assert.equal(actions.length, 1, "only the limiter, not the gain");
    assert.match(actions[0]!, /Out 1.*limiter threshold: .* → 5/);
    assert.equal(result.changes.length, 2);
    await osm.asks("dsp_revert", { undo: result.id });
    await assert.rejects(osm.ok("osm_set", { target: "dsp", values: { limiterUnlocked: true } }), /unknown target/);
  });

  test("a question which is out of date is asked again", async () => {
    const call = osm.apply({ "out1.limiter.threshold": 4 });
    for (let i = 0; i < 40 && !(await osm.direct("test_answer", {})).actions; i++) await wait(50);
    await osm.user({ set: { "out1.limiter.threshold": 7 } });
    await wait(150);
    assert.doesNotMatch((await osm.answer(true))[0]!, / 7 →/);
    assert.match((await osm.answer(true))[0]!, / 7 → 4/);
    await call;
    assert.equal((await osm.state()).outputs[0].limiter.threshold, 4);
  });

  test("the crossover: unknown limits and limits of the speaker", async () => {
    const free = await osm.apply({ "out1.highPass.type": "LR-24", "out1.highPass.frequency": 80 });
    assert.match(free.note, /unknown for: high pass of output 1/);
    await osm.apply({ "out1.highPass.frequency": 100, "out1.lowPass.type": "LR-24", "out1.lowPass.frequency": 6000 });
    await osm.apply({ "out1.lowPass.frequency": 5000 });
    // without a limit the filter which is there may protect the speaker
    const loosen = await osm.asks("dsp_apply", { changes: { "out1.highPass.frequency": 80, "out1.lowPass.frequency": 5500 }, reason: "test" });
    assert.match(loosen.actions[0]!, /Out 1: high pass 100 Hz → 80 Hz.*no limit is entered/);
    assert.match(loosen.actions[1]!, /Out 1: low pass 5000 Hz → 5500 Hz/);
    const without = await osm.asks("dsp_apply", { changes: { "out1.highPass.type": "off", "out1.lowPass.type": "off" }, reason: "test" });
    assert.match(without.actions.join(), /high pass 80 Hz → off.*low pass 5500 Hz → off/);
    await osm.ok("dsp_revert", { backTo: without.result.id });
    await osm.ok("dsp_revert", { undo: loosen.result.id });
    const { highPass, lowPass } = (await osm.state()).outputs[0];
    assert.deepEqual([highPass.frequency, lowPass.frequency], [100, 5000], "more protection needs no question");
    // a limit from the datasheet where none was known is free, but "none" lets every filter change pass: that needs the user
    const opened = await osm.asks("dsp_speaker", { output: 1, speaker: "Test top", highPassMin: 80, lowPassMax: "none", source: "user" });
    assert.equal(opened.actions.length, 1);
    assert.match(opened.actions[0]!, /^Out 1, limit of the speaker for the low pass: unknown → none$/);
    assert.deepEqual([opened.result.highPassMin, opened.result.lowPassMax], [80, "none"]);
    assert.equal((await osm.apply({ "out1.highPass.frequency": 90 })).note, undefined);
    const lower = await osm.asks("dsp_apply", { changes: { "out1.highPass.frequency": 60 }, reason: "test" });
    assert.match(lower.actions[0]!, /Out 1: high pass 90 Hz → 60 Hz, limit of the speaker: at least 80 Hz/);
    const off = await osm.asks("dsp_apply", { changes: { "out1.highPass.type": "off" }, reason: "test" });
    assert.match(off.actions[0]!, /high pass 60 Hz → off/);
    await osm.apply({ "out1.lowPass.type": "BW-12", "out1.lowPass.frequency": 5000 });
    await osm.asks("dsp_speaker", { output: 1, highPassMin: 20 });
    await osm.asks("dsp_speaker", { output: 1, highPassMin: null });
    assert.equal((await osm.ok("dsp_state")).speakers["1"].highPassMin, undefined);
    // from unknown to a frequency is free, also on another output
    assert.equal((await osm.ok("dsp_speaker", { output: 2, lowPassMax: 120 })).lowPassMax, 120);
  });

  test("undo and going back", async () => {
    const start = await osm.state();
    const first = await osm.apply({ "out3.gain": -6 });
    await osm.apply({ "out3.delay": 2.5 });
    await osm.ok("dsp_revert", { undo: first.id });
    assert.equal((await osm.state()).outputs[2].gain, 0);
    assert.equal((await osm.state()).outputs[2].delay, 2.5);
    await osm.ok("dsp_revert", { backTo: first.id });
    assert.deepEqual(await osm.state(), start);
    const { history, backups } = await osm.ok("dsp_history");
    assert.deepEqual([history.at(-1).who, history.at(-4).reason], ["claude", "test"]);
    assert.ok(backups.length > 0);
    await assert.rejects(osm.ok("dsp_revert", { backup: "../control.json" }), /no backup/);
    await assert.rejects(osm.ok("dsp_revert", { undo: 9999 }), /no change with the id/);
  });

  test("presets of the user are only overwritten after a question", async () => {
    await osm.apply({ "out1.gain": -5 });
    await osm.ok("dsp_preset", { action: "store", preset: 2, name: "Claude" });
    assert.deepEqual((await osm.ok("dsp_state")).presets, ["", "Claude", "", ""]);
    const { actions } = await osm.asks("dsp_preset", { action: "store", preset: 2, name: "Claude 2" });
    assert.match(actions[0]!, /Overwrite preset 2 "Claude"/);
    await assert.rejects(osm.ok("dsp_preset", { action: "recall", preset: 1 }), /is empty/);
    await osm.apply({ "out1.gain": -8 });
    const { differences } = await osm.ok("dsp_preset", { action: "read", preset: 2 });
    assert.deepEqual(differences, [{ value: "out1.gain", from: -8, to: -5 }]);
    await osm.ok("dsp_preset", { action: "recall", preset: 2 });
    assert.equal((await osm.state()).outputs[0].gain, -5);
  });

  test("calculated curves", async () => {
    const flat = await osm.state();
    assert.ok(flat);
    const rows = (await osm.text("dsp_curve", { output: 3, changes: { "out3.eq1.gain": 6, "out3.eq1.frequency": 1000, "out3.gain": -2 }, fmin: 1000, fmax: 2000, resolution: 1 }))
      .split("\n").slice(2).map((line) => line.split(",").map(Number));
    near(rows[0]![1]!, 0, 0.01);
    near(rows[0]![3]!, 4, 0.01);
    const { trace } = await osm.ok("dsp_trace", { output: 3 });
    const level = async () => Number((await osm.text("read_curve", { source: trace, fmin: 900, fmax: 1100, resolution: 3 })).split("\n")[2]!.split(",")[1]);
    near(await level(), 0, 0.05);
    await osm.apply({ "out3.gain": -7 });
    near(await level(), -7, 0.05);
  });

  test("a proposal changes nothing in the DSP", async () => {
    const old = await osm.state();
    const { changes } = await osm.ok("dsp_propose", { changes: { "out3.gain": -1 }, reason: "idea" });
    assert.deepEqual(changes, [{ value: "out3.gain", from: -7, to: -1 }]);
    assert.deepEqual(await osm.state(), old);
  });

  test("dragging by the user is one change, and Claude hears about it", async () => {
    await osm.state();
    const before = (await osm.ok("dsp_history")).history.length;
    for (let i = 1; i <= 10; i++) {
      await osm.user({ set: { "out1.eq4.gain": i, "out1.eq4.frequency": 1000 + 10 * i } });
      await wait(20);
    }
    await wait(300);
    const { state, userChanges } = await osm.ok("dsp_state");
    assert.deepEqual([state.outputs[0].eq[3].gain, state.outputs[0].eq[3].frequency], [10, 1100]);
    assert.equal(userChanges.length, 1);
    assert.equal(userChanges[0].who, "user");
    assert.equal(userChanges[0].changes.find((c: any) => c.value === "out1.eq4.gain").from, 0);
    const { history, userChanges: again } = await osm.ok("dsp_history");
    assert.equal(history.length, before + 1);
    assert.equal(again, undefined, "reported once");
    await osm.user({ set: { "out1.eq4.gain": 99 } });
    assert.match((await osm.user({})).error, /allows -15 to 15/);
  });

  test("going back and presets ask if they change the limiter", async () => {
    await osm.user({ set: { "out2.limiter.threshold": 3 } });
    await wait(100);
    assert.equal((await osm.state()).outputs[1].limiter.threshold, 3, "the user is not asked");
    assert.deepEqual(await osm.direct("test_answer", {}), {});
    const { history } = await osm.ok("dsp_history");
    await osm.apply({ "in2.gain": -1 });
    const recall = await osm.asks("dsp_preset", { action: "recall", preset: 2 });
    assert.match(recall.actions.join(), /Out 2.*limiter threshold: 3 →/);
    await osm.user({ set: { "out2.limiter.threshold": 3 } });
    await wait(100);
    await osm.asks("dsp_revert", { backTo: history.at(-1).id });
    assert.notEqual((await osm.state()).outputs[1].limiter.threshold, 3);
  });

  test("a question disappears together with the one who asked", async () => {
    const other = new OsmClient(async () => JSON.parse(readFileSync(join(osm.folder, "control.json"), "utf8")));
    const call = other.request("dsp_apply", { changes: { "out3.limiter.threshold": 2 }, reason: "test" }).catch((error: Error) => error.message);
    for (let i = 0; i < 40 && !(await osm.direct("test_answer", {})).actions; i++) await wait(50);
    other.close();
    assert.match(String(await call), /closed/);
    await wait(100);
    assert.deepEqual(await osm.direct("test_answer", {}), {});
  });

  test("the popup", async () => {
    const call = osm.ok("dsp_apply", { changes: { "out1.limiter.threshold": 1, "out2.limiter.threshold": 2 }, reason: "The amp clips above this level." });
    await wait(900);
    const { png } = await osm.direct("image", { window: "approval" });
    if (process.env.KEEP_IMAGES) writeFileSync(join(process.env.KEEP_IMAGES, "approval.png"), Buffer.from(png, "base64"));
    await osm.answer(true);
    await call;
    await wait(100);
    await assert.rejects(osm.direct("image", { window: "approval" }), /not visible/);
  });

  test("a crossover change stops the noise first", async () => {
    const set = osm.ok("osm_set", { target: "limits", values: { allowedTypes: ["White"] } });
    assert.match((await osm.answer(true))[0]!, /allowed signals/);
    await set;
    // the output channel does not exist, so this is silent
    await osm.ok("noise_start", { level: -30, duration: 10, type: "White", channels: [63] });
    assert.equal((await osm.apply({ "out3.eq1.gain": 1 })).noise, undefined);
    assert.match((await osm.apply({ "out3.delay": 1 })).noise, /stopped/);
    assert.equal((await osm.ok("osm_status")).noise.running, false);
  });
});

describe("4x4 Mini, protocol level", () => {
  const osm = new Osm();
  before(() => osm.start("mini-test"));
  after(() => osm.stop());

  test("reads the factory settings", async () => {
    const { connected, state, levels, presets } = await osm.ok("dsp_state");
    assert.equal(connected, true);
    assert.equal(presets.length, 30);
    assert.equal(presets.join(""), "");
    assert.equal(state.outputs[0].gain, 0);
    assert.equal(state.outputs[2].name, "Out3");
    assert.deepEqual(state.outputs[1].sources, [2]);
    assert.equal(state.outputs[0].eq.length, 7);
    assert.equal(state.outputs[0].limiter.ratio, "1:1");
    await wait(300);
    near((await osm.ok("dsp_state")).levels?.inputs[0] ?? levels.inputs[0], 0, 0.01);
  });

  test("calculated curves are those of the real device", async () => {
    const channel = (await osm.ok("dsp_state")).state.outputs[0].eq as unknown[];
    const flat = { ...Object.fromEntries(channel.map((_, i) => [`out1.eq${i + 1}.bypass`, true])), "out1.highPass.type": "off", "out1.lowPass.type": "off",
      "out1.gain": 0, "out1.invert": false, "out1.delay": 0 };
    const compare = async (name: string, changes: object, frequencies: number[], measured: [number, number][]) => {
      for (const [i, [level, phase]] of measured.entries()) {
        const f = frequencies[i]!;
        const [, l, p] = (await osm.direct("dsp_curve", { output: 1, changes: { ...flat, ...changes }, fmin: f, fmax: f * 1.5, resolution: 1 })).rows[0];
        // far below the passband there is more noise in the measurement
        assert.ok(Math.abs(l - level) < (level < -15 ? 0.3 : 0.15), `${name} at ${f} Hz: ${l} instead of ${level} dB`);
        assert.ok(Math.abs(((p - phase + 540) % 360) - 180) < 2, `${name} at ${f} Hz: ${p} instead of ${phase} degrees`);
      }
    };
    for (const [type, frequency, gain, q, values] of MEASURED) {
      const band = { "out1.eq1.bypass": false, "out1.eq1.type": type, "out1.eq1.frequency": frequency, "out1.eq1.gain": gain, "out1.eq1.q": q };
      await compare(`${type} ${gain} dB Q ${q}`, band, MEASURED_AT, values);
    }
    for (const [type, high, low, values] of CROSSOVERS) {
      const filters = { "out1.highPass.type": type, "out1.highPass.frequency": high, "out1.lowPass.type": type, "out1.lowPass.frequency": low };
      await compare(type, filters, CROSSOVER_AT, values);
    }
  });

  test("every kind of value arrives", async () => {
    for (const output of [2, 4]) {
      const { actions } = await osm.asks("dsp_speaker", { output, highPassMin: "none", lowPassMax: "none", source: "user" });
      assert.equal(actions.length, 2);
    }
    const changes = {
      "in2.name": "Right", "in2.gain": -3.5, "in2.mute": true, "in2.invert": true,
      "in2.gate.threshold": -70, "in2.gate.attack": 5, "in2.gate.hold": 20, "in2.gate.release": 300,
      "out2.name": "Sub", "out2.sources": [1, 2], "out2.gain": -22.5, "out2.mute": true, "out2.invert": true,
      "out2.delay": 12.5, "out2.eqBypass": true,
      "out2.highPass.type": "BW-24", "out2.lowPass.type": "LR-24",
      "out2.eq7.type": "highShelf", "out2.eq7.gain": -4.3, "out2.eq7.bypass": true, "out4.eqBypass": true, "out4.eq1.bypass": true,
      "testTone.signal": "sine", "testTone.frequency": 1000,
    };
    // the test tone is noise which OSM's limits do not control
    const { actions, result } = await osm.asks("dsp_apply", { changes, reason: "test" });
    assert.deepEqual(actions.length, 1);
    assert.match(actions[0]!, /^Test tone of the DSP: off → sine 1000 Hz\. OSM's limits for noise/);
    assert.equal(result.warning, undefined);
    const got = Object.fromEntries(result.changes.map((c: any) => [c.value, c.to]));
    for (const [path, value] of Object.entries(changes)) assert.deepEqual(got[path], value, path);
    const { state } = await osm.ok("dsp_state");
    assert.equal(state.outputs[1].eq[6].type, "highShelf");
    assert.equal(state.outputs[0].eq[6].type, "peak", "the neighbour is untouched");

    const other = await osm.asks("dsp_apply", { changes: { "testTone.frequency": 63 }, reason: "test" });
    assert.match(other.actions[0]!, /sine 1000 Hz → sine 63 Hz/);
    assert.equal((await osm.apply({ "testTone.signal": "off" })).changes.length, 1, "turning it off is free");
    assert.equal((await osm.apply({ "testTone.frequency": 500 })).changes.length, 1, "while it is off as well");

    const inexact = await osm.apply({ "out2.highPass.frequency": 100, "out2.lowPass.frequency": 1500, "out2.eq1.frequency": 63, "out2.eq1.q": 2 });
    assert.equal(inexact.warning, undefined);
    for (const { value, to } of inexact.changes) {
      const wanted = { "out2.highPass.frequency": 100, "out2.lowPass.frequency": 1500, "out2.eq1.frequency": 63, "out2.eq1.q": 2 }[value as string]!;
      near(to / wanted, 1, 0.03);
    }
  });

  test("linked channels follow each other", async () => {
    await osm.apply({ "out3.gain": -9 });
    const linked = await osm.apply({ "out4.link": 3 });
    assert.ok(linked.changes.some((c: any) => c.value === "out4.gain" && c.to === -9), "takes over the settings of the first");
    await osm.apply({ "out4.eq2.gain": 3 });
    let { outputs } = await osm.state();
    assert.deepEqual([outputs[2].eq[1].gain, outputs[3].eq[1].gain], [3, 3]);
    assert.deepEqual([outputs[2].name, outputs[3].name], ["Out3", "Out4"]);
    await assert.rejects(osm.apply({ "out3.gain": 1, "out4.gain": 2 }), /linked/);
    await assert.rejects(osm.apply({ "out3.link": 4 }), /first channel of the group/);
    await osm.apply({ "out4.link": 4 });
    await osm.apply({ "out4.eq2.gain": 0 });
    ({ outputs } = await osm.state());
    assert.equal(outputs[2].eq[1].gain, 3);
  });

  test("presets", async () => {
    await assert.rejects(osm.ok("dsp_preset", { action: "store", preset: 3, name: "a name that is too long" }), /at most 14/);
    await osm.ok("dsp_preset", { action: "store", preset: 3, name: "Claude test" });
    const { presets, activePreset, state } = await osm.ok("dsp_state");
    assert.equal(presets[2], "Claude test");
    assert.equal(activePreset, 3);
    await osm.apply({ "out1.gain": -12 });
    const read = await osm.ok("dsp_preset", { action: "read", preset: 3 });
    assert.equal(read.differences.length, 1);
    assert.equal((await osm.state()).outputs[0].gain, -12, "reading must not recall it");
    await osm.ok("dsp_preset", { action: "recall", preset: 3 });
    assert.deepEqual(await osm.state(), state);
    await assert.rejects(osm.ok("dsp_preset", { action: "recall", preset: 5 }), /empty/);
    await assert.rejects(osm.ok("dsp_preset", { action: "store", preset: 31, name: "x" }), /no preset 31/);
  });

  test("limiter, factory preset and a preset which OSM has not seen", async () => {
    await osm.asks("dsp_apply", { changes: { "out1.limiter.ratio": "1:4" }, reason: "test" });
    assert.equal((await osm.state()).outputs[0].limiter.ratio, "1:4");
    const { actions } = await osm.asks("dsp_preset", { action: "recall", preset: 0 });
    assert.match(actions[0]!, /factory preset. OSM does not know its content/);
    assert.equal((await osm.state()).outputs[0].limiter.ratio, "1:1");
  });
});
