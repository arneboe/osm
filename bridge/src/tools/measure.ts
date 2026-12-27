// Measuring with noise, and calculations for tuning speakers. The maths is in bridge/analysis.
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import type { OsmClient } from "../osm/client.ts";
import { liveMeasurement, solo } from "../osm/noise.ts";
import { fadeIn, measureRecorded, type Quality } from "../osm/record.ts";
import { curveOf, filterOf, type Filter } from "../osm/settings.ts";
import { readCurve } from "../osm/trace.ts";
import { pack, python } from "../python.ts";

type Run = (action: () => Promise<CallToolResult["content"]>) => Promise<CallToolResult>;
type Table = Record<string, number>[];

const SETTLE = 8; // seconds until OSM's average contains only the new signal, for its slowest mode (FFT16, 0.25 Hz)
const INTERVAL = 1400; // ms, one window of FFT16
const SPARE = 4; // more attempts, if the stored trace is disturbed

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const round = (value: number, digits = 1): number => Number(value.toFixed(digits));
const hz = (value: number): number => Number(value.toPrecision(4));
const text = (...lines: string[]): CallToolResult["content"] => [{ type: "text", text: lines.join("\n") }];
const csv = (rows: Table, digits: Record<string, number> = {}): string => {
  const keys = Object.keys(rows[0] ?? {});
  return [keys.join(","), ...rows.map((r) => keys.map((k) => (k === "Hz" ? hz(r[k]!) : round(r[k]!, digits[k] ?? 1))).join(","))].join("\n");
};

const table = (quality: Quality): string =>
  csv(quality.bands.map((b) => ({ fromHz: b.low, toHz: b.high, dB: b.level, rangeOfReadings: b.range, coherence: b.coherence })), { coherence: 2 });

const output = z.number().int().min(1).describe("number of the DSP output, counts from 1");
const trace = z.string().describe("id or name of a trace");
const fmin = z.number().positive();
const fmax = z.number().positive();
const resolution = z.number().int().min(1).max(24).default(6).describe("bands per octave");
const changes = z.record(z.string(), z.any()).optional().describe("planned changes of the DSP as in dsp_apply, only for the calculation");

interface Measure {
  method: "live" | "recorded" | "sweep";
  name: string;
  outputs?: number[] | undefined;
  level: number;
  seconds: number;
  notes?: string | undefined;
  source?: string | undefined;
  channels?: number[] | undefined;
}

async function measure(osm: OsmClient, keepAlive: () => void, args: Measure): Promise<CallToolResult["content"]> {
  const live = await liveMeasurement(osm, args.source, args.name);
  if (args.method !== "live") {
    const { result, settings } = await solo(osm, args.outputs, args.name, () => measureRecorded(osm, keepAlive, { ...args, sweep: args.method === "sweep" }, live));
    const { quality, ...summary } = await result.finish([settings]);
    return text(
      JSON.stringify({ trace: args.name, ...summary, disturbedParts: quality.disturbed.map((i) => i + 1), leftOut: quality.left_out?.map((i) => i + 1) }),
      ...(quality.disturbed.length && !quality.left_out ? ["Parts of the recording differ from each other. Find the cause (noise in the room, moving mic) and repeat."] : []),
      table(quality),
    );
  }

  const target = `source:${live.uuid}`;
  const readings: Awaited<ReturnType<typeof readCurve>>[] = [];
  const read = async () => {
    const { running, ended } = await osm.request<any>("ping");
    if (!running) throw new Error(`The noise ended early: ${ended}`);
    const { measurementPeak } = await osm.request<any>("get", { target, names: ["measurementPeak"] });
    if (measurementPeak > -3) throw new Error(`The mic input is almost overloaded (${round(measurementPeak)} dBFS). Lower the noise or the gain of the mic.`);
    readings.push(await readCurve(osm, live.uuid));
    return measurementPeak as number;
  };
  const evaluate = () => python<Quality>("quality", { snapshots: readings.map((r) => pack(r.name, r.data)) });
  let quality!: Quality;
  let peak = -Infinity;
  let device = "";
  let stored: string | undefined;
  const { limits } = await osm.request<any>("status");
  const { settings } = await solo(osm, args.outputs, args.name, async () => {
    // the average may only start when the noise has its full level: the fade-in comes first
    const noise = await osm.request<any>("noise_start", {
      level: args.level, duration: Math.ceil(fadeIn(limits, args.level) + SETTLE + args.seconds + (SPARE * 2 * INTERVAL) / 1000 + 8),
      type: "Pink", reason: `Measure ${args.name}`, ...(args.channels ? { channels: args.channels } : {}),
    });
    device = noise.device;
    keepAlive();
    await wait((noise.fadeIn + SETTLE) * 1000);
    const end = Date.now() + args.seconds * 1000;
    do {
      peak = Math.max(peak, await read());
      if (readings.length === 1 && !(await evaluate()).bands.some((b) => b.coherence > 0.8)) {
        throw new Error("The mic does not hear the noise: coherence is below 0.8 in every band. Check cables, amps, phantom power and the selected inputs.");
      }
      await wait(INTERVAL);
    } while (Date.now() < end);
    // the stored trace is one moment and not an average, so it is checked itself, and stored again if it is disturbed
    for (let i = 0; ; i++) {
      const old = new Set((await osm.request<any>("status")).sources.map((s: any) => s.uuid));
      await osm.request("invoke", { target: "list", method: "storeItem", arguments: [live.uuid] });
      stored = (await osm.request<any>("status")).sources.find((s: any) => !old.has(s.uuid))?.uuid;
      if (!stored) throw new Error("OSM did not store the trace.");
      readings.push(await readCurve(osm, stored));
      quality = await evaluate();
      if (i === SPARE || !quality.disturbed.includes(readings.length - 1)) break;
      await osm.request("invoke", { target: "list", method: "removeItem", arguments: [stored] });
      // the disturbed reading is gone with its trace, it must not count in the quality of the next one
      readings.pop();
      stored = undefined;
      await wait(INTERVAL);
    }
  });
  const { notes } = await osm.request<any>("get", { target: `source:${stored}`, names: ["notes"] });
  const about = [args.notes, `Pink noise ${args.level} dBFS${args.outputs?.length ? `, DSP output ${args.outputs.join(" + ")}` : ""}`, settings, notes];
  await osm.request("set", { target: `source:${stored}`, values: { name: args.name, notes: about.filter(Boolean).join("\n") } });

  const last = quality.disturbed.includes(readings.length - 1);
  return text(
    JSON.stringify({ trace: args.name, uuid: stored, device, readings: readings.length, disturbedReadings: quality.disturbed.map((i) => i + 1), micPeak: round(peak) }),
    ...(last ? ["The stored trace differs from the other readings, even after several attempts. Repeat the measurement."] : []),
    ...(quality.disturbed.length > readings.length / 3 ? ["Many readings differ from each other. Find the cause (noise in the room, moving mic) and repeat."] : []),
    table(quality),
  );
}

export function registerMeasureTools(server: McpServer, osm: OsmClient, run: Run, keepAlive: () => void): void {
  const readOnly = { readOnlyHint: true };
  const load = async (names: string[]) => {
    const list = [];
    for (const name of names) list.push(await readCurve(osm, name));
    return list;
  };

  server.registerTool(
    "measure",
    {
      description:
        "One complete measurement: mutes all DSP outputs except the given ones, plays pink noise, takes readings, stores the trace " +
        "with OSM's own Store under the given name, stops the noise and sets the mutes as they were. Takes seconds + about 12 s. " +
        "Writes the DSP settings into the notes of the trace; check_change, crossover and closed_box need them. Reports readings " +
        "that differ from the others (somebody talking, a door). Tell the user before you play noise. The limits for noise apply. " +
        "method 'live' stores what OSM shows. 'recorded' and 'sweep' record mic and reference instead and average in the complex " +
        "plane, so noise in the room averages out instead of making quiet ranges look too loud: for the bass, for noisy rooms and " +
        "where the coherence is low. 'sweep' repeats sweeps of about 5 s, is the most exact one and also gives the long impulse " +
        "response which reverberation needs. The recording is deleted after the calculation.",
      inputSchema: {
        method: z.enum(["live", "recorded", "sweep"]).default("live"),
        name: z.string().min(1).max(24).describe("name of the trace, short: OSM's list cuts off long names"),
        outputs: z.array(z.number().int().min(1)).min(1).optional().describe("DSP outputs to hear, from 1. Without it the DSP is left alone"),
        level: z.number().max(0).describe("dBFS for pink noise. A sweep is played 13 dB lower on its own, then it is as loud"),
        seconds: z.number().min(3).max(60).default(20).describe("recording time. Longer helps in the bass"),
        notes: z.string().optional().describe("speaker, position, distance, purpose"),
        source: trace.optional().describe("the live measurement, if more than one is switched on"),
        channels: z.array(z.number().int().min(0)).optional().describe("output channels of the interface, 0 = first"),
      },
    },
    (args) => run(() => measure(osm, keepAlive, args)),
  );

  server.registerTool(
    "show_traces",
    {
      description: "Shows only these traces in the charts and hides all others, except live measurements. Hidden ones are not deleted.",
      inputSchema: { names: z.array(z.string()).describe("ids or names") },
    },
    ({ names }) =>
      run(async () => {
        const { sources } = await osm.request<any>("status");
        const missing = names.filter((n) => !sources.some((s: any) => [s.name, s.uuid].includes(n)));
        if (missing.length) throw new Error(`No trace is called ${missing.join(", ")}.`);
        const visible = (s: any) => names.includes(s.name) || names.includes(s.uuid);
        for (const s of sources) {
          if (s.type !== "Measurement" && s.active !== visible(s)) await osm.request("set", { target: `source:${s.uuid}`, values: { active: visible(s) } });
        }
        return text(`visible: ${sources.filter((s: any) => visible(s) || (s.type === "Measurement" && s.active)).map((s: any) => s.name).join(", ")}`);
      }),
  );

  server.registerTool(
    "positions",
    {
      description:
        "Several mic positions together, each relative to its own level in the reference band: average, quietest, loudest, spread, " +
        "and the correction that is justified (the more the positions differ, the less it belongs to the speaker). For deciding " +
        "about an EQ. For subwoofers alone choose a reference in their range, or 'none' to compare the real levels, for example " +
        "how evenly the bass is spread with the sub at different places (then there is no correction).",
      inputSchema: {
        traces: z.array(z.string()).min(2), fmin: fmin.default(40), fmax: fmax.default(16000), resolution,
        reference: z.union([z.tuple([z.number().positive(), z.number().positive()]), z.literal("none")]).default([300, 3000]).describe("from and to in Hz"),
      },
      annotations: readOnly,
    },
    (args) =>
      run(async () => {
        const list = await load(args.traces);
        const band = args.reference === "none" ? null : args.reference;
        if (band && !(list[0]!.data.frequency.some((f) => f >= band[0] && f <= band[1]))) throw new Error("There is no measured point in the reference band.");
        const { reference, rows } = await python<{ reference: number[]; rows: Table }>("positions", { ...args, reference: band, traces: list.map((t) => pack(t.name, t.data)) });
        return text(band ? `level ${band[0]}-${band[1]} Hz: ${list.map((t, i) => `${t.name} ${round(reference[i]!)} dB`).join(", ")}` : "real levels, not relative to each other", csv(rows));
      }),
  );

  server.registerTool(
    "check_change",
    {
      description:
        "Did a change in the DSP do what it should? Compares two measurements at the same position with the calculated change of an " +
        "output. 'corrected' leaves out the share of background noise (from the coherence), which makes quiet bands look too loud. " +
        "Only valid where this output is much louder than the others. If it does not match, find out why before going on.",
      inputSchema: { before: trace, after: trace, output, fmin: fmin.default(50), fmax: fmax.default(400), resolution },
      annotations: readOnly,
    },
    (args) =>
      run(async () => {
        const [before, after] = (await load([args.before, args.after])) as [any, any];
        const rows = await python<Table>("change", {
          ...args, before: pack(before.name, before.data), after: pack(after.name, after.data),
          filterBefore: await filterOf(osm, before, args.output), filterAfter: await filterOf(osm, after, args.output),
        });
        return text(csv(rows, { coherence_before: 2, coherence_after: 2 }));
      }),
  );

  server.registerTool(
    "crossover",
    {
      description:
        "Two drivers or groups at several mic positions. Needs one measurement of each alone (same position, on axis), and per " +
        "position one of both together. Finds how much later the low one arrives, compares the measured direct sound with the " +
        "calculated one, and calculates it for the present settings of the DSP or for planned changes. 'loss' is the worst band " +
        "around the crossover compared with both exactly in phase. 'shifts' tries other delays for all positions at once. " +
        "Room reflections are cut off, so nothing below about 500 Hz: not for subwoofers.",
      inputSchema: {
        low: trace.describe("the low driver alone"), lowOutput: output, high: trace.describe("the high driver alone"), highOutput: output,
        positions: z.array(z.string()).min(1).describe("measurements of both together"), changes,
      },
      annotations: readOnly,
    },
    (args) =>
      run(async () => {
        const [low, high, ...both] = await load([args.low, args.high, ...args.positions]);
        const { state } = await osm.request<any>("dsp_state");
        const plan = args.changes ?? {};
        const planned = async (n: number): Promise<Filter> => ({ rows: await curveOf(osm, n, plan), delay: plan[`out${n}.delay`] ?? state.outputs[n - 1].delay });
        const lowPass = plan[`out${args.lowOutput}.lowPass.frequency`] ?? state.outputs[args.lowOutput - 1].lowPass.frequency;
        const highPass = plan[`out${args.highOutput}.highPass.frequency`] ?? state.outputs[args.highOutput - 1].highPass.frequency;
        const centre = Math.sqrt(lowPass * highPass);
        if (centre < 700) throw new Error(`The crossover is at ${hz(centre)} Hz. Cutting off reflections does not work that low.`);
        const positions = [];
        for (const t of both) {
          positions.push({ ...pack(t.name, t.data), filterLow: await filterOf(osm, t, args.lowOutput), filterHigh: await filterOf(osm, t, args.highOutput) });
        }
        const result = await python<any>("crossover", {
          low: { ...pack(low!.name, low!.data), filter: await filterOf(osm, low!, args.lowOutput) },
          high: { ...pack(high!.name, high!.data), filter: await filterOf(osm, high!, args.highOutput) },
          positions, plannedLow: await planned(args.lowOutput), plannedHigh: await planned(args.highOutput), crossover: centre,
        });
        const summary = result.positions.map((p: any, i: number) => ({
          position: both[i]!.name, lowArrivesLaterMs: round(p.late_ms, 3), pathCm: round(p.path_cm), misfitDb: round(p.misfit_db),
          lossAsMeasuredDb: round(p.loss_measured_settings), lossPlannedDb: round(p.loss_planned),
        }));
        return text(
          JSON.stringify({ crossoverHz: hz(centre), positions: summary, bestShiftOfLowMs: result.best_low_later_ms }),
          `A misfit above -10 dB means that the result cannot be trusted. Loss in dB if the low output is delayed by this much more (less than 0: delay the high one instead):`,
          ["ms", ...both.map((t) => t.name)].join(","),
          ...result.shifts.map((s: any) => [s.low_later_ms, ...s.loss.map((x: number) => round(x))].join(",")),
          ...result.positions.flatMap((p: any, i: number) => [`Direct sound at ${both[i]!.name}, dB:`, csv(p.rows)]),
        );
      }),
  );

  server.registerTool(
    "closed_box",
    {
      description:
        "Resonance and Q of a woofer in a closed box, from a measurement about 1 cm in front of the cone. With the datasheet of the " +
        "driver also the net volume and the resistance between amp and driver (extra_ohm). Datasheet values vary by 10-20 % between " +
        "drivers, and a Bl 10 % above the real one alone gives about 1 ohm: only several ohm with a small driver_misfit_db point to a " +
        "bad contact, cable or amp output. 0 does not prove a good contact, a Bl below the real one hides resistance.",
      inputSchema: {
        trace, output,
        driver: z.object({
          Re: z.number().describe("ohm"), Bl: z.number().describe("Tm"), Mms: z.number().describe("kg"), Cms: z.number().describe("m/N"),
          Qms: z.number(), Le: z.number().describe("H"), Vas: z.number().describe("liters"),
        }).optional(),
      },
      annotations: readOnly,
    },
    (args) =>
      run(async () => {
        const t = await readCurve(osm, args.trace);
        const result = await python<Record<string, number>>("closed_box", { trace: pack(t.name, t.data), filter: await filterOf(osm, t, args.output), driver: args.driver });
        return text(JSON.stringify(Object.fromEntries(Object.entries(result).map(([k, v]) => [k, round(v, 2)]))));
      }),
  );
}
