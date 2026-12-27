// Tests with a real OSM and the complete path Claude uses (MCP -> bridge -> OSM).
// Uses its own data folder. OSM_EXE is the program to test.
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { connect } from "node:net";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { OsmClient } from "../src/osm/client.ts";

const exe = process.env.OSM_EXE ?? "";
const folder = mkdtempSync(join(tmpdir(), "osm-test-"));
const controlFile = join(folder, "control.json");
const mcp = new Client({ name: "test", version: "1" });
let osm: ChildProcess;

type Content = { type: string; text?: string; data?: string }[];
async function call(name: string, args: object = {}): Promise<{ error: boolean; content: Content }> {
  const result = await mcp.callTool({ name, arguments: args as Record<string, unknown> });
  return { error: result.isError === true, content: result.content as Content };
}
async function ok(name: string, args: object = {}): Promise<any> {
  const { error, content } = await call(name, args);
  assert.equal(error, false, content[0]?.text);
  return JSON.parse(content[0]!.text!);
}
async function fails(pattern: RegExp, name: string, args: object = {}): Promise<void> {
  const { error, content } = await call(name, args);
  assert.equal(error, true, "expected an error, got " + content[0]?.text);
  assert.match(content[0]!.text!, pattern);
}
/** a call for which the user answers the popup. Returns what it showed, and the result or the error */
async function answered(allow: boolean, name: string, args: object): Promise<{ actions: string[]; result?: any; error?: string }> {
  const user = new OsmClient(async () => JSON.parse(await readFile(controlFile, "utf8")));
  const running = call(name, args);
  try {
    for (let i = 0; i < 40; i++, await wait(50)) {
      const { actions } = await user.request<any>("test_answer");
      if (!actions) continue;
      await user.request("test_answer", { allow });
      const { error, content } = await running;
      return error ? { actions, error: content[0]!.text! } : { actions, result: JSON.parse(content[0]!.text!) };
    }
    throw new Error("OSM does not ask the user");
  } finally {
    user.close();
  }
}
/** a call for which the user clicks "Allow" in the popup */
async function allowed(name: string, args: object): Promise<any> {
  const user = new OsmClient(async () => JSON.parse(await readFile(controlFile, "utf8")));
  const call = ok(name, args);
  try {
    for (let i = 0; i < 40; i++, await wait(50)) {
      if ((await user.request<any>("test_answer")).actions) {
        await user.request("test_answer", { allow: true });
        return await call;
      }
    }
    throw new Error("OSM does not ask the user");
  } finally {
    user.close();
  }
}
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

before(async () => {
  assert.ok(existsSync(exe), "set OSM_EXE to OpenSoundMeter.exe");
  osm = spawn(exe, { env: { ...process.env, OSM_DATA_FOLDER: folder.replaceAll("\\", "/") }, stdio: "ignore" });
  for (let i = 0; i < 100 && !existsSync(controlFile); i++) await wait(100);
  await mcp.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [join(import.meta.dirname, "../src/server.ts")],
      env: { ...(process.env as Record<string, string>), OSM_CONTROL_FILE: controlFile, OSM_SESSIONS: join(folder, "sessions") },
    }),
  );
});

after(async () => {
  await mcp.close();
  const closed = new Promise((resolve) => osm.once("exit", resolve));
  osm.kill();
  await closed;
  if (process.env.KEEP !== "1") rmSync(folder, { recursive: true, force: true });
});

test("status shows the default measurement and one chart", async () => {
  const status = await ok("osm_status");
  assert.equal(status.version, "v1.5.2");
  assert.equal(status.sources[0].type, "Measurement");
  assert.equal(status.charts.length, 1);
  assert.equal(status.generator.enabled, false);
});

test("describe lists enum values and methods, but no destroy", async () => {
  const uuid = (await ok("osm_status")).sources[0].uuid;
  const info = await ok("osm_describe", { target: `source:${uuid}` });
  assert.ok(info.properties.some((p: any) => p.name === "delay" && p.writable));
  assert.ok(info.methods.some((m: string) => m.includes("resetAverage")));
  assert.ok(!info.methods.some((m: string) => /destroy|deleteLater/.test(m)));
});

test("measurement settings are written with the right type", async () => {
  const uuid = (await ok("osm_status")).sources[0].uuid;
  const target = `source:${uuid}`;
  const values = { name: "Prüfung 1", delay: 480, gain: 1.5, mode: 6, averageType: 2, average: 10, polarity: true, color: "#ff112233" };
  assert.deepEqual(await ok("osm_set", { target, values }), values);
  const names = Object.keys(values);
  assert.deepEqual(await ok("osm_get", { target, names }), values);
});

test("wrong values are refused and nothing is written", async () => {
  const uuid = (await ok("osm_status")).sources[0].uuid;
  const target = `source:${uuid}`;
  await fails(/wrong value for delay/, "osm_set", { target, values: { average: 7, delay: "far" } });
  assert.equal((await ok("osm_get", { target, names: ["average"] })).average, 10);
  await fails(/unknown property/, "osm_set", { target, values: { nope: 1 } });
  await fails(/read only/, "osm_set", { target, values: { uuid: "x" } });
  await fails(/no source/, "osm_get", { target: "source:{00000000-0000-0000-0000-000000000001}" });
});

test("add, store, hide, group and delete traces", async () => {
  const first = (await ok("osm_status")).sources[0].uuid;
  await ok("osm_invoke", { target: "list", method: "storeItem", arguments: [first] });
  const eq = await ok("osm_invoke", { target: "list", method: "addEqualizer" });
  const group = await ok("osm_invoke", { target: "list", method: "addGroup" });
  let sources = (await ok("osm_status")).sources;
  assert.deepEqual(sources.map((s: any) => s.type), ["Measurement", "Stored", "Equalizer", "Group"]);

  const stored = sources[1].uuid;
  assert.equal((await ok("osm_set", { target: `source:${stored}`, values: { active: false } })).active, false);
  await ok("osm_invoke", { target: "list", method: "moveToGroup", arguments: [stored, group] });
  sources = (await ok("osm_status")).sources;
  assert.equal(sources.find((s: any) => s.uuid === group).sources[0].uuid, stored);

  // filter inside an equalizer: not possible with the stock protocol
  const filter = await ok("osm_invoke", { target: `list:${eq}`, method: "addFilter" });
  assert.equal((await ok("osm_status")).sources.find((s: any) => s.uuid === eq).sources[0].uuid, filter);
  const values = { cornerFrequency: 125, gain: -6, q: 2 };
  assert.deepEqual(await ok("osm_set", { target: `source:${filter}`, values }), values);

  for (const uuid of [eq, group]) await ok("osm_invoke", { target: "list", method: "removeItem", arguments: [uuid] });
  assert.equal((await ok("osm_status")).sources.length, 1);
});

test("charts: number, type, zoom", async () => {
  assert.equal((await ok("osm_set", { target: "charts", values: { count: 2 } })).count, 2);
  await ok("osm_set", { target: "chart:1", values: { type: "Magnitude" } });
  await ok("osm_set", { target: "chart:2", values: { type: "Phase" } });
  assert.deepEqual((await ok("osm_status")).charts, ["Magnitude", "Phase"]);
  const zoom = { xmin: 80, xmax: 160 };
  assert.deepEqual(await ok("osm_set", { target: "plot:1", values: zoom }), zoom);
  await fails(/no chart/, "osm_get", { target: "chart:4" });
});

test("target curve, generator settings, generator stays off", async () => {
  assert.equal((await ok("osm_set", { target: "target", values: { show: true } })).show, true);
  assert.deepEqual((await ok("osm_set", { target: "generator", values: { channels: [0, 1], type: 0 } })).channels, [0, 1]);
  // the generator takes values over in its own thread, the answer must still show the new ones
  for (const type of [1, 2, 0, 1, 0]) {
    const values = { type, frequency: 500 + type, channels: [type] };
    assert.deepEqual(await ok("osm_set", { target: "generator", values }), values);
  }
  await fails(/use noise_start/, "osm_set", { target: "generator", values: { enabled: true } });
  await fails(/use noise_start/, "osm_set", { target: "generator", values: { gain: 0 } });
  await fails(/unknown method/, "osm_invoke", { target: "generator", method: "setEnabled", arguments: [true] });
  assert.equal((await ok("osm_status")).generator.enabled, false);
});

test("limits: possible range, saved in the project, default without them", async () => {
  const defaults = { ceiling: -12, startLevel: -50, fadeRate: 4, maxLevel: 85, maxDuration: 60, allowedTypes: ["Pink", "Music-Noise", "SineSweep"] };
  assert.deepEqual((await ok("osm_status")).limits, defaults);

  const own = { ceiling: -30, startLevel: -60, fadeRate: 2, maxLevel: 90, maxDuration: 20, allowedTypes: ["Pink"] };
  assert.deepEqual(await allowed("osm_set", { target: "limits", values: own }), own);
  assert.equal((await allowed("osm_set", { target: "limits", values: { ceiling: 6 } })).ceiling, 0);
  await fails(/wrong value for allowedTypes/, "osm_set", { target: "limits", values: { ceiling: -30, allowedTypes: [1] } });
  await allowed("osm_set", { target: "limits", values: own });

  const file = join(folder, "limits.osm");
  assert.equal(await ok("osm_invoke", { target: "list", method: "save", arguments: [file] }), true);
  const project = JSON.parse(await readFile(file, "utf8"));
  assert.deepEqual(project.claudeControl.limits, own);

  // a project brings its own limits, so loading one asks for every limit which changes. First a project of stock OSM
  const load = (path: string) => ({ target: "list", method: "load", arguments: [path] });
  delete project.claudeControl;
  const stock = join(folder, "stock.osm");
  writeFileSync(stock, JSON.stringify(project));
  const refused = await answered(false, "osm_invoke", load(stock));
  assert.match(refused.error!, /the user has not allowed this/);
  assert.equal(refused.actions.length, 6);
  assert.ok(refused.actions.includes("Load project stock.osm. Limit for noise, highest level, dBFS: -30 → -12"), refused.actions.join("\n"));
  assert.deepEqual((await ok("osm_status")).limits, own, "refused, so nothing is loaded");
  assert.equal((await answered(true, "osm_invoke", load(stock))).result, true);
  assert.deepEqual((await ok("osm_status")).limits, defaults);
  assert.equal(await ok("osm_invoke", load(stock)), true, "the same limits again need no question");

  // damaged limits: only what changes is asked, the rest becomes the default within the possible range
  const damaged = join(folder, "damaged.osm");
  writeFileSync(damaged, JSON.stringify({ ...project, claudeControl: { limits: { ceiling: 40, maxDuration: "long" } } }));
  const fixed = await answered(true, "osm_invoke", load(damaged));
  assert.deepEqual(fixed.actions, ["Load project damaged.osm. Limit for noise, highest level, dBFS: -12 → 0"]);
  assert.deepEqual((await ok("osm_status")).limits, { ...defaults, ceiling: 0 });

  // limits of speakers: a frequency where none was known is free, "none" and removing one are asked
  const speakers = join(folder, "speakers.osm");
  writeFileSync(speakers, JSON.stringify({ ...project, claudeControl: { limits: { ceiling: 0 }, speakers: { 1: { highPassMin: 80, lowPassMax: "none" } } } }));
  assert.deepEqual((await answered(true, "osm_invoke", load(speakers))).actions,
    ["Load project speakers.osm. Out 1, limit of the speaker for the low pass: unknown → none"]);
  const removed = await answered(true, "osm_invoke", load(damaged));
  assert.deepEqual(removed.actions, [
    "Load project damaged.osm. Out 1, limit of the speaker for the high pass: 80 → unknown",
    "Load project damaged.osm. Out 1, limit of the speaker for the low pass: none → unknown",
  ]);

  assert.equal((await answered(true, "osm_invoke", load(file))).actions.length, 6);
  assert.deepEqual((await ok("osm_status")).limits, own);
  // a new project has the default limits
  const empty = await answered(true, "osm_invoke", { target: "list", method: "reset" });
  assert.equal(empty.actions.length, 6);
  assert.match(empty.actions[0]!, /^New project\. Limit for noise/);
  assert.deepEqual((await ok("osm_status")).limits, defaults);
  // back to the project with the measurement of the other tests
  assert.equal((await answered(true, "osm_invoke", load(file))).actions.length, 6);
  await allowed("osm_invoke", { target: "limits", method: "reset" });
  assert.deepEqual((await ok("osm_status")).limits, defaults);
});

test("a project keeps the name of an interface which is not plugged in", async () => {
  const file = join(folder, "device.osm");
  assert.equal(await ok("osm_invoke", { target: "list", method: "save", arguments: [file] }), true);
  const project = JSON.parse(await readFile(file, "utf8"));
  project.list[0].data.deviceName = "Unplugged interface";
  writeFileSync(file, JSON.stringify(project));
  assert.equal(await ok("osm_invoke", { target: "list", method: "load", arguments: [file] }), true);
  const { uuid, missingDevice } = (await ok("osm_status")).sources[0];
  assert.equal(missingDevice, "Unplugged interface");
  assert.equal(await ok("osm_invoke", { target: "list", method: "save", arguments: [file] }), true);
  assert.equal(JSON.parse(await readFile(file, "utf8")).list[0].data.deviceName, "Unplugged interface");
  const input = (await ok("osm_devices")).find((device: any) => device.inputs.length);
  if (input) {
    await ok("osm_set", { target: `source:${uuid}`, values: { deviceId: input.id } });
    assert.equal((await ok("osm_status")).sources[0].missingDevice, undefined);
  }
});

test("settings window", async () => {
  await fails(/not visible/, "osm_image", { window: "settings" });
  for (const page of [0, 1]) {
    await ok("osm_set", { target: "settings", values: { visible: true, page } });
    await wait(400);
    const { error, content } = await call("osm_image", { window: "settings" });
    assert.equal(error, false, content[0]?.text);
    if (process.env.KEEP_IMAGES) writeFileSync(join(process.env.KEEP_IMAGES, `test-settings${page}.png`), Buffer.from(content[0]!.data!, "base64"));
  }
  // showing the limits must not change them
  assert.equal((await ok("osm_status")).limits.ceiling, -12);
  await ok("osm_set", { target: "settings", values: { visible: false } });
});

test("save and open a project", async () => {
  const file = join(folder, "Prüfung.osm");
  assert.equal(await ok("osm_invoke", { target: "list", method: "save", arguments: [file] }), true);
  await ok("osm_invoke", { target: "list", method: "addMeasurement" });
  assert.equal(await ok("osm_invoke", { target: "list", method: "load", arguments: [file] }), true);
  const status = await ok("osm_status");
  assert.deepEqual(status.sources.map((s: any) => s.name), ["Prüfung 1"]);
});

test("before deleting, the project is saved", async () => {
  const added = await ok("osm_invoke", { target: "list", method: "addMeasurement" });
  await ok("osm_set", { target: `source:${added}`, values: { name: "to delete" } });
  const { content } = await call("osm_invoke", { target: "list", method: "removeItem", arguments: [added] });
  const file = content[1]!.text!.replace(/^.*saved as /, "");
  const saved = JSON.parse(await readFile(file, "utf8"));
  assert.ok(saved.list.some((s: any) => s.data.name === "to delete"));
  assert.ok(readdirSync(join(folder, "sessions")).length > 1, "every backup has its own file");
});

test("audio devices", async () => {
  const devices = await ok("osm_devices");
  assert.ok(Array.isArray(devices));
  for (const d of devices) assert.ok(d.id && d.name && d.inputs.length + d.outputs.length > 0, JSON.stringify(d));
  const output = devices.find((d: any) => d.outputs.length > 0);
  if (output) {
    assert.equal((await ok("osm_set", { target: "generator", values: { deviceId: output.id } })).deviceId, output.id);
  }
});

test("mic calibration", async () => {
  const target = `source:${(await ok("osm_status")).sources[0].uuid}`;
  const file = join(folder, "mic.txt");
  writeFileSync(file, "Test mic\n20\t-1.5\n1000\t0\n20000\t3\n");
  assert.equal(await ok("osm_invoke", { target, method: "loadCalibrationFile", arguments: [file] }), true);
  assert.deepEqual(await ok("osm_set", { target, values: { calibration: true } }), { calibration: true });
  assert.equal((await ok("osm_get", { target, names: ["calibrationLoaded"] })).calibrationLoaded, true);
  await ok("osm_set", { target, values: { calibration: false } });
  assert.equal(await ok("osm_invoke", { target, method: "loadCalibrationFile", arguments: [join(folder, "none.txt")] }), false);
});

test("target curve: points", async () => {
  const size = await ok("osm_invoke", { target: "target", method: "size" });
  assert.ok(size >= 2);
  await ok("osm_invoke", { target: "target", method: "setGain", arguments: [0, 4.5] });
  assert.equal(await ok("osm_invoke", { target: "target", method: "gain", arguments: [0] }), 4.5);
});

test("math source, equalizer and windowing work on other traces", async () => {
  const add = (method: string, target = "list") => ok("osm_invoke", { target, method });
  const [f1, f2, sum, window, eq] = [await add("addFilter"), await add("addFilter"), await add("addUnion"), await add("addWindowing"), await add("addEqualizer")];
  await ok("osm_set", { target: `source:${sum}`, values: { count: 2, operation: "Summation", type: "Vector" } });
  for (const [i, f] of [f1, f2].entries()) {
    assert.equal(await ok("osm_invoke", { target: `source:${sum}`, method: "setSource", arguments: [i, f] }), true);
  }
  assert.equal(await ok("osm_invoke", { target: `source:${sum}`, method: "getSourceId", arguments: [1] }), f2);
  assert.equal((await ok("osm_set", { target: `source:${window}`, values: { source: f1, wide: 5 } })).source, f1);
  // OSM creates math sources switched off
  assert.match((await call("read_curve", { source: sum })).content[0]!.text!, /switched on/);
  await ok("osm_set", { target: `source:${sum}`, values: { active: true } });
  await add("addFilter", `list:${eq}`);
  await add("addFilter", `list:${eq}`);
  await wait(500);

  // the sum of two identical filters is 6 dB louder than one
  const { content } = await call("compare", { a: sum, b: f1, resolution: 6, fmin: 100, fmax: 5000 });
  assert.ok(Math.abs(JSON.parse(content[0]!.text!.split("\n")[0]!).averageDb - 6.02) < 0.05, content[0]!.text!.slice(0, 200));
  assert.equal((await ok("osm_status")).sources.find((s: any) => s.uuid === eq).sources.length, 2);
  const stored = (await ok("osm_status")).sources.length;
  await ok("osm_invoke", { target: "list", method: "storeItem", arguments: [sum] });
  assert.equal((await ok("osm_status")).sources.length, stored + 1);
});

test("image of the window and of one chart", async () => {
  await wait(500);
  for (const [name, args] of [["window", {}], ["chart", { chart: 1 }]] as const) {
    const { error, content } = await call("osm_image", args);
    assert.equal(error, false, content[0]?.text);
    const png = Buffer.from(content[0]!.data!, "base64");
    assert.equal(png.subarray(1, 4).toString(), "PNG");
    if (process.env.KEEP_IMAGES) writeFileSync(join(process.env.KEEP_IMAGES, `test-${name}.png`), png);
  }
});

test("without the token nothing is possible", async () => {
  const { port } = JSON.parse(await readFile(controlFile, "utf8"));
  const answer = await new Promise<string>((resolve, reject) => {
    const socket = connect({ host: "127.0.0.1", port }, () => {
      socket.write('{"id":1,"method":"status"}\n{"id":2,"method":"hello","params":{"token":"wrong"}}\n');
    });
    let text = "";
    socket.on("data", (data) => {
      text += data;
      if (text.split("\n").length > 2) {
        socket.destroy();
        resolve(text);
      }
    });
    socket.on("error", reject);
  });
  assert.match(answer, /say hello first/);
  assert.match(answer, /wrong token/);
  assert.doesNotMatch(answer, /result/);
});
