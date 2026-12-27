// Reverberation, sound level over the evening, and what a limiter reacts to. The maths is in bridge/analysis/signals.py.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { endpointPath, type OsmClient } from "../osm/client.ts";
import { liveMeasurement, silence, solo, wait } from "../osm/noise.ts";
import { impulseFile, notesOf, record, useSweep } from "../osm/record.ts";
import { readImpulse } from "../osm/trace.ts";
import { python } from "../python.ts";

type Run = (action: () => Promise<CallToolResult["content"]>) => Promise<CallToolResult>;

const round = (value: number | null | undefined, digits = 1): number | null => (value === null || value === undefined ? null : Number(value.toFixed(digits)));
const text = (...lines: string[]): CallToolResult["content"] => [{ type: "text", text: lines.join("\n") }];

export function registerRoomTools(server: McpServer, osm: OsmClient, run: Run, keepAlive: () => void): void {
  server.registerTool(
    "reverberation",
    {
      description:
        "Reverberation time per octave (T20, T30, EDT after ISO 3382) and frequencies which ring longer than their neighbours " +
        "(room modes), from a trace measured with the tool measure and method 'sweep'. An empty value means that the noise in the " +
        "room was too loud for it: T20 needs 35 dB, T30 45 dB of range. Use several places and average them, 'scatter' is the usual " +
        "difference between places in percent. The speaker has to play the range; a speaker which aims at people gives shorter times.",
      inputSchema: { trace: z.string().describe("id or name"), volume: z.number().positive().optional().describe("of the room in cubic meters, for the Schroeder frequency") },
      annotations: { readOnlyHint: true },
    },
    (args) =>
      run(async () => {
        const { sources } = await osm.request<any>("status");
        const uuid = sources.find((s: any) => [s.name, s.uuid].includes(args.trace))?.uuid;
        const long = uuid && impulseFile(await notesOf(osm, uuid));
        let impulse: string, rate: number;
        const hints: string[] = [];
        if (long && existsSync(long.file)) {
          impulse = readFileSync(long.file).toString("base64");
          rate = long.rate;
        } else {
          const { time, value } = (await readImpulse(osm, args.trace)).data;
          rate = Math.round(((time.length - 1) * 1000) / (time.at(-1)! - time[0]!));
          impulse = Buffer.from(value.buffer, value.byteOffset, value.byteLength).toString("base64");
          hints.push("This is OSM's short impulse response. For long times and for the bass measure with method 'sweep'.");
        }
        const r = await python<any>("decay", { impulse, rate });
        if (args.volume) {
          const middle = r.octaves.filter((o: any) => [500, 1000].includes(o.Hz) && o.t20).map((o: any) => o.t20);
          if (middle.length) {
            const t = middle.reduce((a: number, b: number) => a + b) / middle.length;
            hints.push(`Schroeder frequency: ${Math.round(2000 * Math.sqrt(t / args.volume))} Hz. Below that single modes decide, above that statistics.`);
          }
        }
        const modes = r.ringing.filter((x: any) => x.mode).map((x: any) => `${round(x.Hz)} Hz (${Math.round(x.ms)} ms)`);
        return text(
          ...hints, `Modes: ${modes.length ? modes.join(", ") : "none stands out"}`,
          "Hz,T20,T30,EDT,rangeDb,scatterPercent",
          ...r.octaves.map((o: any) => [o.Hz, round(o.t20, 2) ?? "", round(o.t30, 2) ?? "", round(o.edt, 2) ?? "", round(o.range_db), o.scatter ? Math.round(o.scatter * 100) : ""].join(",")),
          "Ringing, time until 20 dB less in a narrow band. 'shortest' is the limit of this calculation:",
          "Hz,dB,ms,cycles,shortestMs",
          ...r.ringing.map((x: any) => [round(x.Hz), round(x.level), Number.isFinite(x.ms) ? Math.round(x.ms) : "", Number.isFinite(x.ms) ? round(x.cycles) : "", Math.round(x.shortest)].join(",")),
        );
      }),
  );

  server.registerTool(
    "sound_level",
    {
      description:
        "Sound level over the evening as in DIN 15905-5: LAeq of every half hour beginning at the full and half hour, highest " +
        "LCpeak, and how loud the rest of this half hour may be. 'start' lets OSM write one line per second into a file (levels only, " +
        "no sound); it goes on without Claude until 'stop', or until OSM is closed. 'read' evaluates the running or the last log. Only right " +
        "if the level of the mic is calibrated: ask the user. An aid, not an official measurement: that needs a class 2 meter.",
      inputSchema: {
        action: z.enum(["start", "read", "stop"]), source: z.string().optional().describe("the live measurement, if more than one is switched on"),
        correctionA: z.number().min(-10).max(30).default(0).describe("dB(A) at the loudest place of the audience minus dB(A) at the mic"),
        correctionC: z.number().min(-10).max(30).default(0).describe("the same for dB(C)"),
        limit: z.number().min(60).max(110).default(99).describe("dB(A) for a half hour"),
        file: z.string().regex(/^[\d_-]+\.csv$/).optional().describe("read an older log"),
      },
    },
    (args) =>
      run(async () => {
        if (args.action === "start") {
          const { sources } = await osm.request<any>("status");
          const live = sources.filter((s: any) => s.type === "Measurement" && s.active && (!args.source || [s.name, s.uuid].includes(args.source)));
          if (live.length !== 1) throw new Error("Choose a measurement which is switched on with 'source'.");
          const { file } = await osm.request<any>("level_start", { source: live[0].uuid });
          return text(`The log is running: ${basename(file)}`);
        }
        const status = await osm.request<any>(args.action === "stop" ? "level_stop" : "level_status");
        const folder = join(dirname(endpointPath()), "levels");
        const name = args.file ?? (status.file ? basename(status.file.replaceAll("\\", "/")) : existsSync(folder) && readdirSync(folder).filter((n) => n.endsWith(".csv")).sort().at(-1));
        if (!name || !existsSync(join(folder, name))) throw new Error("There is no log yet. Begin with 'start'.");
        const { correctionA, correctionC, limit } = args;
        const r = await python<any>("sound_level", { log: readFileSync(join(folder, name), "utf8"), now: Date.now() / 1000, correctionA, correctionC, limit });
        const running = status.running && !args.file;
        const current = running && r.now.age < 5;
        return text(
          JSON.stringify({
            file: name, running, ...(status.ended && !running && !args.file ? { ended: status.ended } : {}), LAeqLastMinute: round(r.now.LAeq_last_minute), LAeqLast30min: round(r.now.LAeq_last_30min),
            secondsInLast30min: r.now.seconds_in_last_30min, LCpeakHighest: round(r.now.LCpeak_highest),
          }),
          ...(running && !current ? [`The last value is ${Math.round(r.now.age)} s old. Is the measurement switched on and the interface connected?`] : []),
          ...(current ? [r.rest.exceeded ? `This half hour is already above ${limit} dB(A), whatever comes now.`
            : `The remaining ${Math.floor(r.rest.seconds / 60)} min ${r.rest.seconds % 60} s of this half hour may have ${round(r.rest.allowed)} dB(A) on average to stay at ${limit}.`] : []),
          ...(r.now.LCpeak_highest > 135 ? ["LCpeak was above 135 dB(C)."] : []),
          "from,LAeq,LCpeak,seconds",
          ...r.blocks.map((b: any) => [b.start, round(b.LAeq), round(b.LCpeak), b.seconds].join(",")),
        );
      }),
  );

  server.registerTool(
    "limiter_test",
    {
      description:
        "Finds out whether a limiter of the DSP reacts to the average or to the peak, by playing a sweep and pink noise at rising " +
        "level and measuring the gain. For this the output of the DSP goes by cable into the mic input of the interface, phantom " +
        "power off. NO AMP or speaker may be connected to this output: ask the user and wait for the answer. Set the limiter before " +
        "(asks the user): attack as short and release as long as possible, threshold about 15 dB below the highest level. Does not " +
        "change the limiter. Takes about a minute.",
      inputSchema: {
        output: z.number().int().min(1), noAmpConnected: z.literal(true).describe("only after the user has confirmed it"),
        from: z.number().min(-70).max(0).default(-42).describe("dBFS, well below the threshold"), to: z.number().min(-70).max(0).default(-12),
        source: z.string().optional(), channels: z.array(z.number().int().min(0)).optional(),
      },
    },
    (args) =>
      run(async () => {
        const live = await liveMeasurement(osm, args.source);
        const { limits } = await osm.request<any>("status");
        const { state } = await osm.request<any>("dsp_state");
        const limiter = state?.outputs[args.output - 1]?.limiter;
        const to = Math.min(args.to, limits.ceiling);
        const levels = Array.from({ length: Math.floor((to - args.from) / 3) + 1 }, (_, i) => args.from + 3 * i);
        if (levels.length < 5) throw new Error(`At least 12 dB between the lowest and the highest level are needed. The limit for noise is ${limits.ceiling} dBFS.`);
        let overload = false;
        const { result: series } = await solo(osm, [args.output], "limiter test", async () => {
          const all: Record<string, { mic: string; reference: string }[]> = {};
          // in the middle of the range, so that the crossover of the output does not matter much
          const restore = await useSweep(osm, 500, 2000, 1);
          try {
            for (const [name, type] of [["sweep", "SineSweep"], ["noise", "Pink"]] as const) {
              const steps: { mic: string; reference: string }[] = (all[name] = []);
              for (const level of levels) {
                const noise = await osm.request<any>("noise_start", {
                  level, duration: 20, type, reason: "Limiter test without amp", ...(args.channels ? { channels: args.channels } : {}),
                });
                keepAlive();
                await wait(noise.fadeIn * 1000 + 400);
                const { mic, reference, micPeak } = await record(osm, live.uuid, 1);
                if (micPeak > -1) {
                  overload = true;
                  break;
                }
                steps.push({ mic, reference });
              }
              await silence(osm);
            }
          } finally {
            await restore();
          }
          return all;
        });
        if (Object.values(series).some((s) => s.length < 3)) throw new Error("The input of the interface is overloaded almost from the beginning. Lower its gain.");
        const r = await python<any>("limiter", { series });
        const problem = r.sweep.problem ?? r.noise.problem;
        const answer = problem ? `No result: ${problem}.`
          : !r.reacts_to ? "No result: the limiter did not reduce both signals by 3 dB. Set a lower threshold for the test."
          : r.reacts_to === "average" ? "The limiter reacts to the AVERAGE: noise and sweep are held at the same RMS level. Peaks go through."
          : r.reacts_to === "peak" ? "The limiter reacts to the PEAK: signals with high peaks are held at a lower RMS level."
          : "Not clear: with this attack and release it behaves like something in between. Repeat it with the shortest attack and a release of 1 s or more.";
        return text(
          answer,
          JSON.stringify({ limiter, ...(r.reacts_to ? { noiseHeldLowerThanSweepDb: round(r.difference) } : {}), crestDb: { sweep: round(r.sweep.crest), noise: round(r.noise.crest) } }),
          ...(overload ? ["The highest levels are missing, because the input of the interface was overloaded."] : []),
          "signal,levelBeforeLimiter,reductionDb",
          ...["sweep", "noise"].flatMap((n) => r[n].rows.map((x: any) => [n, round(x.before), round(x.reduction)].join(","))),
        );
      }),
  );
}
