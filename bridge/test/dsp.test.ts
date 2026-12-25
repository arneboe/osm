// The DSP control with a real OSM: rules for Claude, list of changes, presets, and the driver of the 4x4 Mini against a
// copy of the device in memory. Never touches a real DSP, because OSM_DSP fixes the device.
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { OsmClient } from "../src/osm/client.ts";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const near = (actual: number, expected: number, tolerance: number) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} instead of ${expected}`);

class Osm {
  readonly folder = mkdtempSync(join(tmpdir(), "osm-dsp-"));
  readonly #mcp = new Client({ name: "test", version: "1" });
  #program: ChildProcess | undefined;
  /** plays the user, only possible with a simulated device */
  readonly #direct = new OsmClient(async () => JSON.parse(readFileSync(join(this.folder, "control.json"), "utf8")));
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
    assert.equal(state.limiterUnlocked, false);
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

  test("the limiter is locked on every path", async () => {
    await assert.rejects(osm.apply({ "out1.limiter.threshold": 5 }), /limiter.*locked/);
    await assert.rejects(osm.apply({ "out1.gain": -1, "out1.limiter.attack": 5 }), /limiter.*locked/);
    await assert.rejects(osm.ok("osm_set", { target: "dsp", values: { limiterUnlocked: true } }), /unknown target/);
  });

  test("the crossover needs the limits of the speaker", async () => {
    await assert.rejects(osm.apply({ "out1.highPass.type": "LR-24", "out1.highPass.frequency": 80 }), /high pass limit of output 1 is unknown/);
    await osm.ok("dsp_speaker", { output: 1, speaker: "Test top", highPassMin: 80, lowPassMax: "none", source: "user" });
    await osm.apply({ "out1.highPass.type": "LR-24", "out1.highPass.frequency": 80 });
    await assert.rejects(osm.apply({ "out1.highPass.frequency": 60 }), /at least 80 Hz/);
    await assert.rejects(osm.apply({ "out1.highPass.type": "off" }), /has to stay on/);
    await osm.apply({ "out1.lowPass.type": "BW-12", "out1.lowPass.frequency": 5000 });
    await assert.rejects(osm.ok("dsp_speaker", { output: 1, highPassMin: 20 }), /only the user can change it/);
    assert.equal((await osm.ok("dsp_state")).speakers["1"].highPassMin, 80);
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
    await assert.rejects(osm.ok("dsp_revert", { backup: backups.at(-1) }), /has to stay on/, "the first state had no high pass");
    await assert.rejects(osm.ok("dsp_revert", { backup: "../control.json" }), /no backup/);
    await assert.rejects(osm.ok("dsp_revert", { undo: 9999 }), /no change with the id/);
  });

  test("presets of the user are not overwritten", async () => {
    await osm.apply({ "out1.gain": -5 });
    await osm.ok("dsp_preset", { action: "store", preset: 2, name: "Claude" });
    assert.deepEqual((await osm.ok("dsp_state")).presets, ["", "Claude", "", ""]);
    await assert.rejects(osm.ok("dsp_preset", { action: "store", preset: 2, name: "again" }), /belongs to the user/);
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

  test("the user may change the limiter, Claude only while it is unlocked", async () => {
    await osm.user({ set: { "out2.limiter.threshold": 3 } });
    await wait(100);
    assert.equal((await osm.state()).outputs[1].limiter.threshold, 3);
    const { history } = await osm.ok("dsp_history");
    await assert.rejects(osm.ok("dsp_revert", { undo: history.at(-1).id }), /limiter.*locked/);
    const { id } = await osm.apply({ "in2.gain": -1 });
    await osm.ok("dsp_revert", { backTo: history.at(-1).id });
    assert.ok(id);
    const kept = await osm.state();
    assert.deepEqual([kept.inputs[1].gain, kept.outputs[1].limiter.threshold], [0, 3], "goes back, but leaves the limiter");
    await osm.user({ unlock: true });
    await osm.apply({ "out2.limiter.threshold": 6 });
    await osm.user({ unlock: false });
    await assert.rejects(osm.apply({ "out2.limiter.threshold": 5 }), /limiter.*locked/);
    await assert.rejects(osm.ok("dsp_preset", { action: "recall", preset: 2 }), /limiter.*locked/, "a preset with another limiter");
  });

  test("a crossover change stops the noise first", async () => {
    await osm.ok("osm_set", { target: "limits", values: { allowedTypes: ["White"] } });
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

  test("every kind of value arrives", async () => {
    for (const output of [2, 4]) await osm.ok("dsp_speaker", { output, highPassMin: "none", lowPassMax: "none", source: "user" });
    const changes = {
      "in2.name": "Right", "in2.gain": -3.5, "in2.mute": true, "in2.invert": true,
      "in2.gate.threshold": -70, "in2.gate.attack": 5, "in2.gate.hold": 20, "in2.gate.release": 300,
      "out2.name": "Sub", "out2.sources": [1, 2], "out2.gain": -22.5, "out2.mute": true, "out2.invert": true,
      "out2.delay": 12.5, "out2.eqBypass": true,
      "out2.highPass.type": "BW-24", "out2.lowPass.type": "LR-24",
      "out2.eq7.type": "highShelf", "out2.eq7.gain": -4.3, "out2.eq7.bypass": true, "out4.eqBypass": true, "out4.eq1.bypass": true,
      "testTone.signal": "sine", "testTone.frequency": 1000,
    };
    const result = await osm.apply(changes);
    assert.equal(result.warning, undefined);
    const got = Object.fromEntries(result.changes.map((c: any) => [c.value, c.to]));
    for (const [path, value] of Object.entries(changes)) assert.deepEqual(got[path], value, path);
    const { state } = await osm.ok("dsp_state");
    assert.equal(state.outputs[1].eq[6].type, "highShelf");
    assert.equal(state.outputs[0].eq[6].type, "peak", "the neighbour is untouched");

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

  test("the limiter stays locked", async () => {
    await assert.rejects(osm.apply({ "out1.limiter.ratio": "1:4" }), /limiter.*locked/);
    assert.equal((await osm.state()).outputs[0].limiter.ratio, "1:1");
  });
});
