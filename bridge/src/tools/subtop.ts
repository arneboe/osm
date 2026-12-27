// Delay and polarity between subwoofer and top, at several places at once.
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import type { OsmClient } from "../osm/client.ts";
import { delayOf, notesOf } from "../osm/record.ts";
import { curveOf, filterOf, type Filter } from "../osm/settings.ts";
import { readCurve } from "../osm/trace.ts";
import { pack, python } from "../python.ts";

type Run = (action: () => Promise<CallToolResult["content"]>) => Promise<CallToolResult>;
interface Choice {
  sub_later_ms: number;
  invert: boolean;
  worst: number;
  average: number;
  cycles_off: number;
  loss: number[];
}
interface Result {
  places: { from_hz: number; to_hz: number; present: number; worst_band: number; check_db: number | null }[];
  arrive_together_ms: number;
  around_hz: number;
  spread_of_arrival_ms: number;
  best: Choice | null;
  choices: Choice[];
}

const round = (value: number, digits = 1): number => Number(value.toFixed(digits));
const outputs = z.array(z.number().int().min(1)).min(1).optional();

/** Which settings of the DSP lead to the wanted shift: first less delay where there is some, then more on the other side. */
export function delaysFor(shift: number, invert: boolean, subs: number[], tops: number[], value: (key: string) => any): Record<string, unknown> {
  const changes: Record<string, unknown> = {};
  const now = Math.min(...subs.map((n) => value(`out${n}.delay`)));
  const sub = Math.max(-now, shift);
  const top = sub - shift;
  if (sub) for (const n of subs) changes[`out${n}.delay`] = round(value(`out${n}.delay`) + sub, 2);
  if (top > 0) for (const n of tops) changes[`out${n}.delay`] = round(value(`out${n}.delay`) + top, 2);
  if (invert) for (const n of subs) changes[`out${n}.invert`] = !value(`out${n}.invert`);
  return changes;
}

export function registerSubTopTool(server: McpServer, osm: OsmClient, run: Run): void {
  server.registerTool(
    "sub_top",
    {
      description:
        "Subwoofer to top: finds the delay and polarity whose worst place is best, over 3 to 8 mic positions. Per place it needs " +
        "the sub alone and the top alone, and for a check both together, all with the same time reference (cable to the second " +
        "input, ASIO) and the mic not moved in between. Finish level, EQ and crossover first, or give them as 'changes' for the " +
        "calculation (needs the outputs and traces from the tool measure). Loss: how much quieter the sum is than with both " +
        "exactly in phase, in the range where both are about equally loud; -1 dB is good. 'cyclesOff' far from 0 means a whole cycle " +
        "off: it looks good at the crossover, but blurs the kick. With 'subOutputs' and 'topOutputs' the answer contains the changes for " +
        "dsp_apply. Afterwards measure both together at two places.",
      inputSchema: {
        places: z.array(z.object({ sub: z.string(), top: z.string(), both: z.string().optional() })).min(1).describe("traces, id or name"),
        subOutputs: outputs.describe("DSP outputs of the subs"),
        topOutputs: outputs.describe("DSP outputs of the tops, first the one which plays down to the crossover, then the others (tweeter)"),
        changes: z.record(z.string(), z.any()).optional().describe("planned changes of the DSP as in dsp_apply, only for the calculation"),
        fmin: z.number().positive().default(40), fmax: z.number().positive().default(250),
        longest: z.number().min(1).max(50).default(20).describe("largest shift to try, ms"),
      },
      annotations: { readOnlyHint: true },
    },
    (args) =>
      run(async () => {
        const { subOutputs: subs, topOutputs: tops, changes } = args;
        if (changes && !(subs && tops)) throw new Error("Planned changes need subOutputs and topOutputs.");
        const state = subs && tops ? (await osm.request<any>("dsp_state")).state : undefined;
        const value = (key: string): any => {
          const [, n, name] = key.match(/^out(\d+)\.(\w+)$/)!;
          if (!state?.outputs[Number(n) - 1]) throw new Error("The DSP does not have this output.");
          return changes?.[key] ?? state.outputs[Number(n) - 1][name!];
        };
        const planned = async (n: number): Promise<Filter> => ({ rows: await curveOf(osm, n, changes), delay: value(`out${n}.delay`) });
        const filters = changes && { sub: await planned(subs![0]!), top: await planned(tops![0]!) };

        const places = [];
        for (const place of args.places) {
          const load = async (name: string, kind?: "sub" | "top") => {
            const t = await readCurve(osm, name);
            const extra = filters && kind ? { filter: await filterOf(osm, t, (kind === "sub" ? subs : tops)![0]!), planned: filters[kind] } : {};
            return { ...pack(t.name, t.data), osmDelay: delayOf(await notesOf(osm, t.uuid)), ...extra };
          };
          places.push({ sub: await load(place.sub, "sub"), top: await load(place.top, "top"), ...(place.both ? { both: await load(place.both) } : {}) });
        }
        const r = await python<Result>("sub_top", { places, fmin: args.fmin, fmax: args.fmax, longest: args.longest });
        const show = (c: Choice) => ({ subLaterMs: c.sub_later_ms, invertSub: c.invert, worstPlaceDb: round(c.worst, 2), averageDb: round(c.average, 2), cyclesOff: round(c.cycles_off, 2) });
        const checks = r.places.map((p) => p.check_db).filter((x) => x !== null);
        const best = r.best;
        const warnings = [
          !checks.length && "No measurement of both together was given, so the calculation is not checked.",
          checks.some((x) => x > 1.5) && "At a place with checkDb above 1.5 the sum of the single measurements does not fit the measurement of both. Do not use the result, find the cause: moved mic, changed settings, unstable time reference, limiter.",
          !best && "No setting within the range is better than its neighbours. Check the traces.",
          best && best.worst < -3 && "Even the best setting loses more than 3 dB at the worst place. Look for another place for the sub.",
          best && r.choices.some((c) => c !== best && c.worst > best.worst - 0.5 && Math.abs(c.cycles_off) < Math.abs(best.cycles_off) + 0.3 && c.sub_later_ms !== best.sub_later_ms) &&
            "Another setting is about as good (see the table). Compare both by ear with a kick drum.",
        ].filter((x): x is string => Boolean(x));
        return [{
          type: "text",
          text: [
            JSON.stringify({
              best: best && show(best), aroundHz: round(r.around_hz, 0), wavePacketsArriveTogetherMs: r.arrive_together_ms,
              spreadOfArrivalMs: round(r.spread_of_arrival_ms), ...(best && state ? { changesForDspApply: delaysFor(best.sub_later_ms, best.invert, subs!, tops!, value) } : {}),
            }),
            ...warnings,
            "Settings to choose from. Sub later in ms, less than 0: delay the tops instead. Loss in dB per place:",
            ["ms", "inverted", "worst", "average", "cyclesOff", ...args.places.map((p) => p.sub)].join(","),
            ...r.choices.map((c) => [c.sub_later_ms, c.invert ? "yes" : "no", round(c.worst, 2), round(c.average, 2), round(c.cycles_off, 2), ...c.loss.map((x) => round(x, 2))].join(",")),
            `Now${changes ? ", with the planned changes" : ""}:`,
            "place,fromHz,toHz,loss,worstBand,checkDb",
            ...r.places.map((p, i) => [args.places[i]!.sub, round(p.from_hz, 0), round(p.to_hz, 0), round(p.present, 2), round(p.worst_band, 2), p.check_db === null ? "" : round(p.check_db, 2)].join(",")),
          ].join("\n"),
        }];
      }),
  );
}
