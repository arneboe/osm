// Reads traces from OSM as exact values and keeps full copies in bridge/sessions.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Curve, Impulse } from "../analysis.ts";
import type { OsmClient } from "./client.ts";

interface Source {
  uuid: string;
  name: string;
  type: string;
  sources?: Source[];
}

interface Data {
  name: string;
  type: string;
  total: number;
  columns: Record<string, string>;
}

export interface Trace<T> {
  uuid: string;
  name: string;
  type: string;
  data: T;
}

/** Copies of traces and impulse responses. Not part of the repository. */
export const folder = process.env.OSM_SESSIONS ?? join(import.meta.dirname, "../../sessions");

/** Saves the open project before something is deleted from it. */
export async function saveBackup(osm: OsmClient): Promise<string> {
  mkdirSync(folder, { recursive: true });
  const time = new Date().toISOString().replace(/[:.]/g, "-");
  const path = join(folder, `backup-${time}.osm`);
  if (!(await osm.request<boolean>("invoke", { target: "list", method: "save", arguments: [path] }))) {
    throw new Error(`Nothing was changed, because the project could not be saved first: ${path}`);
  }
  return path;
}

/** Accepts the id or the name of a trace, if only one has this name. */
async function find(osm: OsmClient, wanted: string): Promise<Source> {
  const flat = (list: Source[]): Source[] => list.flatMap((s) => [s, ...flat(s.sources ?? [])]);
  const all = flat((await osm.request<{ sources: Source[] }>("status")).sources);
  const matches = all.filter((s) => s.uuid === wanted || s.name === wanted);
  if (matches.length === 1) return matches[0]!;
  const list = all.map((s) => `${s.name} ${s.uuid}`).join(", ");
  throw new Error(`${matches.length ? "Several traces are" : "No trace is"} called ${wanted}. Traces: ${list}`);
}

function floats(base64: string | undefined): Float32Array {
  const bytes = Buffer.from(base64 ?? "", "base64");
  return new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
}

export async function readCurve(osm: OsmClient, wanted: string): Promise<Trace<Curve>> {
  const { uuid } = await find(osm, wanted);
  const { name, type, total, columns } = await osm.request<Data>("data", { source: uuid, domain: "frequency" });
  if (!total) throw new Error(`${name} has no curve.`);
  const data: Curve = {
    frequency: floats(columns.frequency),
    magnitude: floats(columns.magnitude),
    phase: floats(columns.phase),
    coherence: floats(columns.coherence),
    spectrum: floats(columns.spectrum),
  };
  if (!data.magnitude.some(Number.isFinite)) {
    throw new Error(`${name} has no values yet. OSM only calculates and measures traces that are switched on (active = true).`);
  }
  return { uuid, name, type, data };
}

export async function readImpulse(osm: OsmClient, wanted: string): Promise<Trace<Impulse>> {
  const { uuid } = await find(osm, wanted);
  const { name, type, total, columns } = await osm.request<Data>("data", { source: uuid, domain: "impulse" });
  if (!total) throw new Error(`${name} has no impulse response.`);
  return { uuid, name, type, data: { time: floats(columns.time), value: floats(columns.value) } };
}

/** Writes all points as CSV. The same data always gets the same file name, so nothing is written twice. */
export function save(trace: Trace<Curve> | Trace<Impulse>): string {
  const columns = Object.entries(trace.data) as [string, Float32Array][];
  const lines = [columns.map(([name]) => name).join(",")];
  for (let i = 0; i < columns[0]![1].length; i++) lines.push(columns.map(([, values]) => String(values[i])).join(","));
  const text = lines.join("\n") + "\n";
  const hash = createHash("sha256").update(text).digest("hex").slice(0, 8);
  const kind = "time" in trace.data ? "impulse" : "curve";
  const path = join(folder, `${trace.name.replace(/[^\p{L}\p{N}_-]+/gu, "_").slice(0, 60)}-${kind}-${hash}.csv`);
  if (!existsSync(path)) {
    mkdirSync(folder, { recursive: true });
    writeFileSync(path, text);
  }
  return path;
}
