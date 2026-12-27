// Noise with a real OSM: limits, fade-in, time limit, dead man's switch. Makes no sound: the output channel does
// not exist, and the level is measured with OSM's internal loop from the generator.
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { OsmClient } from "../src/osm/client.ts";

const SILENT = [63];
const folder = mkdtempSync(join(tmpdir(), "osm-noise-"));
const controlFile = join(folder, "control.json");
const endpoint = async () => JSON.parse(readFileSync(controlFile, "utf8"));
const osm = new OsmClient(endpoint);
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
let program: ChildProcess;
let source = "";

const start = (params: object) => osm.request<any>("noise_start", { type: "White", channels: SILENT, ...params });
const noise = async () => (await osm.request<any>("status")).noise;
const generator = async () => (await osm.request<any>("status")).generator;
const level = async () => (await osm.request<any>("get", { target: source, names: ["referenceLevel"] })).referenceLevel as number;
/** the user in front of the popup. Returns what it showed */
async function answer(allow: boolean): Promise<string[]> {
  for (let i = 0; i < 40; i++, await wait(25)) {
    const { actions } = await osm.request<any>("test_answer");
    if (!actions) continue;
    await osm.request("test_answer", { allow });
    return actions;
  }
  throw new Error("OSM does not ask the user");
}
async function setLimits(values: object): Promise<void> {
  const call = osm.request("set", { target: "limits", values });
  await answer(true);
  await call;
}
async function refused(params: object, pattern: RegExp): Promise<void> {
  const call = assert.rejects(start(params), /the user has not allowed this/);
  assert.match((await answer(false)).join(), pattern);
  await call;
}
async function ended(maxMs = 1500): Promise<string> {
  for (const end = Date.now() + maxMs; Date.now() < end; await wait(50)) {
    const state = await noise();
    if (!state.running) return state.ended;
  }
  throw new Error("the noise is still running");
}

before(async () => {
  writeFileSync(join(folder, "settings.sosm"), "[generator]\ndeviceId=Unplugged interface\n");
  program = spawn(process.env.OSM_EXE ?? "", { env: { ...process.env, OSM_DATA_FOLDER: folder.replaceAll("\\", "/") }, stdio: "ignore" });
  for (let i = 0; i < 100 && !existsSync(controlFile); i++) await wait(100);
  source = "source:" + (await osm.request<any>("status")).sources[0].uuid;
  await osm.request("set", { target: source, values: { referenceChanel: 64 } });
  await setLimits({ allowedTypes: ["Pink", "White"], fadeRate: 20 });
});

after(async () => {
  osm.close();
  const closed = new Promise((resolve) => program.once("exit", resolve));
  program.kill();
  await closed;
  rmSync(folder, { recursive: true, force: true });
});

test("no noise on another output while the selected one is missing", async () => {
  assert.equal((await generator()).missingDevice, "Unplugged interface");
  await assert.rejects(start({ level: -30, duration: 5 }), /"Unplugged interface" is not available/);
  assert.equal((await generator()).enabled, false);
  const { id, name } = (await osm.request<any[]>("devices")).find((device) => device.default && device.outputs.length);
  await osm.request("set", { target: "generator", values: { deviceId: id } });
  await wait(100);
  assert.equal((await generator()).missingDevice, "");
  assert.equal((await start({ level: -60, duration: 5 })).device, name);
  await osm.request("noise_stop");
  await ended();
});

test("beyond the limits the user is asked, and nothing starts without permission", async () => {
  await refused({ level: -11, duration: 5 }, /-11 dBFS, limit: -12 dBFS/);
  await refused({ level: -30, duration: 61 }, /61 s, limit: 60 s/);
  await refused({ level: -30, duration: 5, type: "Sin" }, /Signal Sin, allowed: Pink, White/);
  await assert.rejects(start({ level: -30, duration: 5, type: "Sinus" }), /unknown signal/);
  await assert.rejects(start({ level: -30, duration: 5, channels: [] }), /no output channel/);
  await assert.rejects(start({ duration: 5 }), /required/);
  assert.equal((await generator()).enabled, false);
});

test("fade-in, then the time limit ends it and the level control is restored", async () => {
  const gain = (await generator()).gain;
  const first = await start({ level: -20, duration: 5 });
  assert.equal(first.fadeIn, 1.5);
  assert.equal(first.current, -50);
  assert.equal((await generator()).enabled, true);
  await wait(500);
  const early = await noise();
  assert.ok(early.current > -46 && early.current < -34, "after 0.5 s: " + early.current);
  await wait(3500);
  assert.equal(await ended(2500), "time is up");
  const after = await generator();
  assert.equal(after.enabled, false);
  assert.equal(after.gain, gain);
});

test("the real level matches", async (t) => {
  // OSM's loop needs a running measurement, and that needs any recording device
  const { error } = await osm.request<any>("get", { target: source, names: ["error"] });
  if (error) return t.skip("no recording device in Windows");
  const { fadeIn } = await start({ level: -20, duration: 15 });
  // OSM's level meter is slow, so it needs some time after the fade-in as well
  // the requests also keep the noise alive, after 5 s of silence the dead man's switch would stop it
  for (const end = Date.now() + fadeIn * 1000 + 3500; Date.now() < end; await wait(500)) await noise();
  assert.equal((await noise()).current, -20);
  // OSM's white noise is even between -peak and +peak, its RMS is peak / sqrt(3): L - 4.77 dB. A second of it at 48 kHz
  // scatters by about 0.01 dB, measured on 2026-12-27: -24.74 dB
  const measured = await level();
  const expected = -20 + 20 * Math.log10(1 / Math.sqrt(3));
  t.diagnostic(`measured ${measured.toFixed(2)} dB, expected ${expected.toFixed(2)} dB`);
  assert.ok(Math.abs(measured - expected) < 0.25, "measured " + measured);
  await osm.request("noise_stop");
  await ended();
});

test("changing the level: quieter at once, louder with fade-in, settings are locked", async () => {
  await start({ level: -30, duration: 20 });
  await wait(1200);
  assert.equal((await noise()).current, -30);
  assert.equal((await start({ level: -45, duration: 20 })).current, -45);
  const louder = await start({ level: -25, duration: 20 });
  assert.equal(louder.current, -45);
  assert.equal(louder.fadeIn, 1);
  await assert.rejects(start({ level: -30, duration: 5, type: "Pink" }), /stop the noise before/);
  await assert.rejects(osm.request("set", { target: "generator", values: { type: 2 } }), /generator is running/);
  // tighter limits apply to running noise
  await wait(1200);
  await setLimits({ ceiling: -40 });
  await wait(150);
  assert.equal((await noise()).current, -40);
  await setLimits({ ceiling: -12 });
  await osm.request("noise_stop");
  assert.equal(await ended(), "stopped by Claude");
  assert.equal((await generator()).enabled, false);
});

test("a level which the user has allowed is reached, until the limits change", async () => {
  const call = start({ level: -10, duration: 20 });
  await answer(true);
  await call;
  await wait(2300);
  assert.equal((await noise()).current, -10);
  await setLimits({ ceiling: -13 });
  await wait(150);
  assert.equal((await noise()).current, -13);
  await setLimits({ ceiling: -12 });
  await osm.request("noise_stop");
  await ended();
});

test("dead man's switch: silent bridge", async () => {
  await start({ level: -40, duration: 30 });
  await wait(5900);
  assert.equal(await ended(200), "no sign of life from the bridge");
});

test("dead man's switch: connection lost", async () => {
  await start({ level: -40, duration: 30 });
  osm.close();
  await wait(800);
  assert.equal(await ended(200), "connection to the bridge lost");
});

test("the real bridge keeps the noise alive, and it ends together with Claude", async () => {
  const bridge = spawn(process.execPath, [join(import.meta.dirname, "../src/server.ts")], {
    env: { ...process.env, OSM_CONTROL_FILE: controlFile },
    stdio: ["pipe", "pipe", "inherit"],
  });
  const exit = new Promise((resolve) => bridge.once("exit", resolve));
  const send = (message: object) => bridge.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...message }) + "\n");
  let output = "";
  bridge.stdout.on("data", (data) => (output += data));
  send({ id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } } });
  send({ method: "notifications/initialized" });
  send({ id: 2, method: "tools/call", params: { name: "noise_start", arguments: { level: -40, duration: 40, type: "White", channels: SILENT } } });
  for (let i = 0; i < 50 && !output.includes('"id":2'); i++) await wait(100);
  assert.match(output, /running/);
  osm.close(); // only the bridge is connected now
  await wait(7000);
  // own connection only for a moment, it counts as a sign of life
  assert.equal((await noise()).running, true);
  osm.close();
  bridge.stdin.end();
  await exit;
  await wait(800);
  assert.equal(await ended(200), "connection to the bridge lost");
});
