// Tests of the connection against a simulated OSM. No OSM needed.
import assert from "node:assert/strict";
import { createServer, type AddressInfo, type Server, type Socket } from "node:net";
import { afterEach, test } from "node:test";
import { OsmClient, OsmError } from "../src/osm/client.ts";
import { delaysFor } from "../src/tools/subtop.ts";

type Handler = (request: { id: number; method: string; params: Record<string, unknown> }, socket: Socket) => void;
let server: Server | undefined;
let client: OsmClient | undefined;

async function start(handler: Handler, timeoutMs = 500): Promise<OsmClient> {
  server = createServer((socket) => {
    let buffer = "";
    socket.on("error", () => {});
    socket.on("data", (data) => {
      buffer += data;
      const lines = buffer.split("\n");
      buffer = lines.pop()!;
      for (const line of lines) {
        const request = JSON.parse(line);
        if (request.method === "hello") {
          const ok = request.params.token === "secret";
          socket.write(JSON.stringify({ id: request.id, ...(ok ? { result: {} } : { error: "wrong token" }) }) + "\n");
        } else handler(request, socket);
      }
    });
  });
  await new Promise<void>((resolve) => server!.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  client = new OsmClient(async () => ({ port, token: "secret" }), timeoutMs);
  return client;
}

afterEach(() => {
  client?.close();
  server?.close();
});

test("answers are matched by id, not by order", async () => {
  const held: string[] = [];
  const osm = await start((request, socket) => {
    held.push(JSON.stringify({ id: request.id, result: request.method }) + "\n");
    if (held.length === 3) socket.write(held.reverse().join(""));
  });
  assert.deepEqual(await Promise.all(["a", "b", "c"].map((m) => osm.request(m))), ["a", "b", "c"]);
});

test("an answer split into many packets is put together, including umlauts", async () => {
  const osm = await start(async (request, socket) => {
    const bytes = Buffer.from(JSON.stringify({ id: request.id, result: "Tür ".repeat(50) }) + "\n");
    for (let i = 0; i < bytes.length; i += 7) {
      socket.write(bytes.subarray(i, i + 7));
      await new Promise((resolve) => setImmediate(resolve));
    }
  });
  assert.equal(await osm.request("x"), "Tür ".repeat(50));
});

test("an error from OSM is passed on", async () => {
  const osm = await start((request, socket) => socket.write(JSON.stringify({ id: request.id, error: "no" }) + "\n"));
  await assert.rejects(osm.request("x"), (error) => error instanceof OsmError && error.message === "no");
});

test("no answer leads to an error instead of waiting forever", async () => {
  const osm = await start(() => {}, 100);
  await assert.rejects(osm.request("x"), /in time/);
});

test("if OSM closes, open requests fail and the next one reconnects", async () => {
  let first = true;
  const osm = await start((request, socket) => {
    if (first) {
      first = false;
      socket.destroy();
    } else socket.write(JSON.stringify({ id: request.id, result: "again" }) + "\n");
  });
  await assert.rejects(osm.request("x"), /closed/);
  assert.equal(await osm.request("x"), "again");
});

test("OSM not running gives a clear message", async () => {
  const osm = new OsmClient(async () => ({ port: 1, token: "" }));
  await assert.rejects(osm.request("x"), /not running/);
});

test("sub and top: delay is taken away before some is added", () => {
  const now: Record<string, any> = { "out1.delay": 1, "out2.delay": 0.5, "out3.delay": 3, "out4.delay": 3, "out3.invert": false, "out4.invert": true };
  const get = (shift: number, invert = false) => delaysFor(shift, invert, [3, 4], [1, 2], (key) => now[key]);
  assert.deepEqual(get(2), { "out3.delay": 5, "out4.delay": 5 });
  assert.deepEqual(get(-2), { "out3.delay": 1, "out4.delay": 1 });
  assert.deepEqual(get(-5), { "out3.delay": 0, "out4.delay": 0, "out1.delay": 3, "out2.delay": 2.5 });
  assert.deepEqual(get(0, true), { "out3.invert": true, "out4.invert": false });
});
