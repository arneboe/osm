import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import * as a from "../analysis.ts";
import type { OsmClient } from "../osm/client.ts";
import { readCurve, readImpulse, save } from "../osm/trace.ts";

type Run = (action: () => Promise<CallToolResult["content"]>) => Promise<CallToolResult>;

const MAX_ROWS = 1000;
const source = z.string().describe("id or name of the trace, see osm_status");
const fmin = z.number().min(0).default(20).describe("Hz");
const fmax = z.number().positive().default(20000).describe("Hz");
const resolution = z
  .union([z.literal("raw"), z.literal([1, 2, 3, 6, 12, 24, 48])])
  .default(12)
  .describe("points per octave, or 'raw' for every measured point. Zooming in with raw shows all there is.");

const text = (value: string): CallToolResult["content"] => [{ type: "text", text: value }];
const round = (value: number, digits: number): number => Number(value.toFixed(digits));
const hz = (value: number): number => Number(value.toPrecision(5));

function table(header: string, rows: number[][], file: string): string {
  if (rows.length > MAX_ROWS) {
    throw new Error(
      `${rows.length} points in this range, at most ${MAX_ROWS} per call. Choose a smaller range or a lower resolution. ` +
        `All points are in ${file}`,
    );
  }
  return [header, ...rows.map((r) => r.join(","))].join("\n");
}

export function registerDataTools(server: McpServer, osm: OsmClient, run: Run): void {
  const annotations = { readOnlyHint: true };

  server.registerTool(
    "read_curve",
    {
      description:
        "Frequency response of a trace as numbers: magnitude (dB), phase (degrees), coherence (OSM's |gamma|, not " +
        "squared) and spectrum (level of the measured signal, dBFS). Averaged like OSM's charts. Bands without a " +
        "measured point are left out. The complete trace is saved as CSV for own calculations.",
      inputSchema: { source, fmin, fmax, resolution },
      annotations,
    },
    (args) =>
      run(async () => {
        const trace = await readCurve(osm, args.source);
        const file = save(trace);
        const rows =
          args.resolution === "raw"
            ? a.rawRows(trace.data, args.fmin, args.fmax)
            : a.bandRows(trace.data, args.resolution, args.fmin, args.fmax);
        const body = table(
          "Hz,dB,deg,coherence,dBFS",
          rows.map((r) => [hz(r.frequency), round(r.magnitude, 2), round(r.phase, 1), round(r.coherence, 3), round(r.spectrum, 1)]),
          file,
        );
        return text(`${trace.name} (${trace.type}), ${trace.data.frequency.length} points in total, file ${file}\n${body}`);
      }),
  );

  server.registerTool(
    "read_impulse",
    {
      description: "Impulse response of a trace as numbers, every sample in the time range. Complete one saved as CSV.",
      inputSchema: {
        source,
        from: z.number().default(-2).describe("ms"),
        to: z.number().default(10).describe("ms"),
      },
      annotations,
    },
    (args) =>
      run(async () => {
        const trace = await readImpulse(osm, args.source);
        const file = save(trace);
        const { time, value } = trace.data;
        const rows: number[][] = [];
        time.forEach((t, i) => {
          if (t >= args.from && t <= args.to) rows.push([round(t, 4), Number(value[i]!.toPrecision(4))]);
        });
        return text(`${trace.name}, ${time.length} samples in total, file ${file}\n${table("ms,value", rows, file)}`);
      }),
  );

  server.registerTool(
    "analyze",
    {
      description:
        "Calculations on all points of a trace: level per octave, peaks and dips compared with the two octaves around them " +
        "(with coherence and approximate Q, a matching filter is somewhat wider), a regular comb filter (delay and detour of the second path), and arrivals in the " +
        "impulse response. Results are hints from one position, not a reason for EQ on their own.",
      inputSchema: { source, fmin, fmax, minDb: z.number().positive().default(3).describe("smallest peak or dip") },
      annotations,
    },
    (args) =>
      run(async () => {
        const trace = await readCurve(osm, args.source);
        const { peaks, dips } = a.findFeatures(trace.data, args.fmin, args.fmax, args.minDb);
        const show = (f: a.Feature) => ({
          Hz: hz(f.frequency),
          dB: round(f.deviation, 1),
          q: round(f.q, 1),
          coherence: round(f.coherence, 2),
        });
        const comb = a.findComb(trace.data, args.fmin, args.fmax);
        const impulse = await readImpulse(osm, trace.uuid).catch(() => null);
        const arrivals = impulse && a.findArrivals(impulse.data);
        return text(
          JSON.stringify({
            trace: trace.name,
            octaves: a.bandRows(trace.data, 1, args.fmin, args.fmax).map((r) => ({
              Hz: hz(r.frequency),
              dB: round(r.magnitude, 1),
              coherence: round(r.coherence, 2),
            })),
            peaks: peaks.slice(0, 12).map(show),
            dips: dips.slice(0, 12).map(show),
            comb: comb && {
              delayMs: round(comb.delayMs, 2),
              distanceM: round(comb.distanceM, 2),
              firstNotchHz: hz(comb.firstNotch),
              reflectionDb: round(comb.reflectionDb, 1),
            },
            impulse: arrivals && {
              mainMs: round(arrivals.mainMs, 3),
              polarity: arrivals.polarity,
              reflections: arrivals.reflections.map((r) => ({
                afterMs: round(r.timeMs, 2),
                dB: round(r.levelDb, 1),
                distanceM: round(r.distanceM, 2),
              })),
            },
          }),
        );
      }),
  );

  server.registerTool(
    "compare",
    {
      description:
        "Compares two traces: level a - b, phase a - b, and the level of a + b as vectors (what both speakers together " +
        "should give at this position). Also average and largest difference, frequencies where both are equally loud, " +
        "and the time difference from the phase (positive: a arrives later).",
      inputSchema: { a: source, b: source, fmin, fmax, resolution },
      annotations,
    },
    (args) =>
      run(async () => {
        const [first, second] = [await readCurve(osm, args.a), await readCurve(osm, args.b)];
        const rows = a.compare(first.data, second.data, args.resolution, args.fmin, args.fmax);
        if (!rows.length) throw new Error("Both traces have no common points in this range.");
        const average = a.mean(rows.map((r) => r.difference));
        const largest = rows.reduce((x, r) => (Math.abs(r.difference) > Math.abs(x.difference) ? r : x));
        const delay = a.delayFromPhase(rows);
        const summary = {
          a: first.name,
          b: second.name,
          averageDb: round(average, 2),
          spreadDb: round(Math.sqrt(a.mean(rows.map((r) => (r.difference - average) ** 2))), 2),
          largest: { Hz: hz(largest.frequency), dB: round(largest.difference, 2) },
          equallyLoudAt: a.crossings(rows).slice(0, 12).map((r) => ({ Hz: hz(r.frequency), deg: round(r.phase, 0) })),
          delayMs: delay === null ? null : round(delay, 3),
        };
        const body = table(
          "Hz,a-b dB,a-b deg,a+b dB,coherence",
          rows.map((r) => [hz(r.frequency), round(r.difference, 2), round(r.phase, 1), round(r.sum, 2), round(r.coherence, 3)]),
          `${save(first)} and ${save(second)}`,
        );
        return text(`${JSON.stringify(summary)}\n${body}`);
      }),
  );
}
