// Reading traces from a real OSM, compared with OSM's own export and with filters whose shape is known.
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const folder = mkdtempSync(join(tmpdir(), "osm-data-"));
const sessions = join(folder, "sessions");
const controlFile = join(folder, "control.json");
const mcp = new Client({ name: "test", version: "1" });
let osm: ChildProcess;

async function call(name: string, args: object): Promise<string> {
  const result = await mcp.callTool({ name, arguments: args as Record<string, unknown> });
  const text = (result.content as { text: string }[])[0]!.text;
  if (result.isError) throw new Error(text);
  return text;
}
const json = async (name: string, args: object = {}): Promise<any> => JSON.parse(await call(name, args));
/** rows of numbers, without the title and the header */
const rows = (text: string): number[][] => text.split("\n").slice(2).map((line) => line.split(",").map(Number));
const near = (actual: number, expected: number, tolerance: number, what = "") =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${what} ${actual} instead of ${expected}`);

const N = 6000;
const imported = (i: number) => ({ f: (i + 1) * 4, m: 6 * Math.sin(i / 40), p: ((i * 7) % 360) - 180, c: 0.5 + (i % 100) / 200 });

before(async () => {
  osm = spawn(process.env.OSM_EXE ?? "", { env: { ...process.env, OSM_DATA_FOLDER: folder.replaceAll("\\", "/") }, stdio: "ignore" });
  for (let i = 0; i < 100 && !existsSync(controlFile); i++) await new Promise((resolve) => setTimeout(resolve, 100));
  await mcp.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [join(import.meta.dirname, "../src/server.ts")],
      env: { ...(process.env as Record<string, string>), OSM_CONTROL_FILE: controlFile, OSM_SESSIONS: sessions },
    }),
  );
  const lines = Array.from({ length: N }, (_, i) => imported(i)).map((r) => `${r.f}\t${r.m.toFixed(5)}\t${r.p}\t${r.c}`);
  writeFileSync(join(folder, "known.txt"), lines.join("\n") + "\n");
  assert.equal(await json("osm_invoke", { target: "list", method: "import", arguments: [join(folder, "known.txt"), 0] }), true);
});

after(async () => {
  await mcp.close();
  const closed = new Promise((resolve) => osm.once("exit", resolve));
  osm.kill();
  await closed;
  rmSync(folder, { recursive: true, force: true });
});

test("imported values come back unchanged, also zoomed in", async () => {
  const text = await call("read_curve", { source: "known.txt", fmin: 1000, fmax: 1100, resolution: "raw" });
  const values = rows(text);
  assert.equal(values.length, 26);
  for (const [f, m, p, c] of values) {
    const want = imported(f! / 4 - 1);
    near(m!, want.m, 0.006, `${f} Hz dB`);
    near(Math.abs(p! - want.p) % 360, 0, 0.06, `${f} Hz deg`);
    near(c!, want.c, 0.001, `${f} Hz coherence`);
  }
});

test("too many points: clear message, and the complete trace is in the file", async () => {
  await assert.rejects(call("read_curve", { source: "known.txt", resolution: "raw" }), /at most 1000 per call/);
  await call("read_curve", { source: "known.txt" });
  const files = readdirSync(sessions);
  assert.equal(files.length, 1, "the same trace must not be saved twice");
  assert.equal(readFileSync(join(sessions, files[0]!), "utf8").trim().split("\n").length, N + 1);
});

test("same values as OSM's own export", async () => {
  const uuid = (await json("osm_status")).sources.find((s: any) => s.name === "known.txt").uuid;
  const file = join(folder, "export.csv");
  assert.equal(await json("osm_invoke", { target: `source:${uuid}`, method: "saveCSV", arguments: [file] }), true);
  const exported = readFileSync(file, "utf8").trim().split("\n").map((line) => line.split(",").map(Number));
  assert.equal(exported.length, N);
  const all = readFileSync(join(sessions, readdirSync(sessions)[0]!), "utf8").trim().split("\n").slice(1).map((line) => line.split(",").map(Number));
  exported.forEach((row, i) => row.forEach((value, k) => {
    if (Number.isFinite(value)) near(all[i]![k]!, value, Math.abs(value) * 1e-5 + 1e-5, `row ${i} column ${k}`);
  }));
});

test("filter of OSM has the known shape, and analyze finds it", async () => {
  const eq = await json("osm_invoke", { target: "list", method: "addFilter" });
  const info = await json("osm_describe", { target: `source:${eq}` });
  const type = info.properties.find((p: any) => p.name === "type");
  const types = info.properties.find((p: any) => p.name === "types")?.value;
  assert.ok(Array.isArray(types), "types: " + JSON.stringify(type));
  const index = types.findIndex((t: string) => /peak/i.test(t));
  assert.ok(index >= 0, "no peak filter in " + types);
  await json("osm_set", { target: `source:${eq}`, values: { cornerFrequency: 1000, gain: -9, q: 4, type: index } });
  // after the other values, because they change the name
  await json("osm_set", { target: `source:${eq}`, values: { name: "peak" } });
  await new Promise((resolve) => setTimeout(resolve, 500));

  // digital peak filter (RBJ cookbook)
  const { sampleRate } = await json("osm_get", { target: `source:${eq}`, names: ["sampleRate"] });
  const A = 10 ** (-9 / 40);
  const w0 = (2 * Math.PI * 1000) / sampleRate;
  const alpha = Math.sin(w0) / 8;
  const size = (b: number[], w: number) =>
    Math.hypot(b[0]! + b[1]! * Math.cos(w) + b[2]! * Math.cos(2 * w), b[1]! * Math.sin(w) + b[2]! * Math.sin(2 * w));
  const shape = (f: number) => {
    const w = (2 * Math.PI * f) / sampleRate;
    const c = -2 * Math.cos(w0);
    return 20 * Math.log10(size([1 + alpha * A, c, 1 - alpha * A], w) / size([1 + alpha / A, c, 1 - alpha / A], w));
  };
  const values = rows(await call("read_curve", { source: "peak", fmin: 300, fmax: 3000, resolution: "raw" }));
  assert.ok(values.length > 20, "points: " + values.length);
  for (const [f, m] of values) near(m!, shape(f!), 0.05, `${f} Hz`);

  const found = await json("analyze", { source: "peak" });
  assert.equal(found.dips.length, 1);
  assert.equal(found.peaks.length, 0);
  near(found.dips[0].Hz, 1000, 40);
  // compared with the value at 1/2 octave distance, see analysis.test.ts
  near(found.dips[0].dB, -9 - shape(1000 * 2 ** 0.5), 0.4);
});

test("compare: a trace with itself, and with 3 dB more", async () => {
  const same = await call("compare", { a: "peak", b: "peak" });
  const summary = JSON.parse(same.split("\n")[0]!);
  assert.equal(summary.averageDb, 0);
  assert.equal(summary.spreadDb, 0);
  assert.equal(summary.delayMs, 0);

  const uuid = (await json("osm_status")).sources.find((s: any) => s.name === "known.txt").uuid;
  await json("osm_invoke", { target: "list", method: "cloneItem", arguments: [uuid] });
  const copy = (await json("osm_status")).sources.find((s: any) => s.uuid !== uuid && s.type === "Stored");
  await json("osm_set", { target: `source:${copy.uuid}`, values: { name: "louder", gain: 3 } });
  const louder = JSON.parse((await call("compare", { a: "louder", b: "known.txt", resolution: 6 })).split("\n")[0]!);
  near(louder.averageDb, 3, 0.01);
  near(louder.spreadDb, 0, 0.01);
});

test("clear messages: unknown name, no impulse response", async () => {
  await assert.rejects(call("read_curve", { source: "nothing" }), /No trace is called nothing. Traces: .*known\.txt/);
  await assert.rejects(call("read_impulse", { source: "known.txt" }), /has no impulse response/);
});
