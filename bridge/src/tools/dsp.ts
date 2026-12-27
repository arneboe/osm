import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import type { OsmClient } from "../osm/client.ts";

type Run = (action: () => Promise<CallToolResult["content"]>) => Promise<CallToolResult>;

const json = (value: unknown): CallToolResult["content"] => [{ type: "text", text: JSON.stringify(value) }];
const round = (value: number, digits: number): number => Number(value.toFixed(digits));

const output = z.number().int().min(1).describe("number of the output, counts from 1");
const reason = z.string().min(1).describe("why, in one sentence. The user reads it in the list of changes");
const changes = z
  .record(z.string(), z.union([z.number(), z.boolean(), z.string(), z.array(z.number())]))
  .describe(
    "values by path, channels and bands count from 1: {\"out2.eq3.gain\": -4, \"out2.eq3.frequency\": 160, " +
      "\"in1.mute\": true, \"out1.highPass.type\": \"LR-24\", \"out1.sources\": [1, 2], \"out1.delay\": 2.5}. " +
      "Paths as in dsp_state, ranges in dsp_describe. Units: dB, Hz, ms",
  );

/** What the user has to allow first is decided in OSM, src/dsp/controller.h. */
export function registerDspTools(server: McpServer, osm: OsmClient, run: Run): void {
  const readOnly = { readOnlyHint: true };

  server.registerTool(
    "dsp_state",
    {
      description:
        "The DSP between mixer and amps: connection, all settings, levels, presets, limits of the speakers. " +
        "'link' is the number of the first channel of a linked group; linked channels change together. " +
        "Answers of all DSP tools contain 'userChanges' if the user or somebody at the device has changed something since " +
        "the last answer.",
      annotations: readOnly,
    },
    () => run(async () => json(await osm.request("dsp_state"))),
  );

  server.registerTool(
    "dsp_describe",
    { description: "What the connected DSP can do: ranges, steps, units and choices of its values, number of presets.", annotations: readOnly },
    () => run(async () => json(await osm.request("dsp_describe"))),
  );

  server.registerTool(
    "dsp_apply",
    {
      description:
        "Changes values in the real DSP, all or nothing if a value is not possible. Reads the DSP afterwards and returns what " +
        "it reports; it rounds to its own steps. Everything is allowed. For the limiter, for a crossover beyond the " +
        "limits of the speaker, and for turning off or loosening a high pass or low pass whose limit is unknown, a popup in OSM asks the user, and this waits for the answer; do not ask in the chat as well. " +
        "If the user refuses, do not try again unless they say so. Crossover, delay, polarity and routing stop a running noise before the change. Do not use a " +
        "flatter high pass slope for a speaker without checking its datasheet.",
      inputSchema: { changes, reason },
      annotations: { destructiveHint: true },
    },
    (args) => run(async () => json(await osm.request("dsp_apply", args))),
  );

  server.registerTool(
    "dsp_propose",
    {
      description:
        "Shows changes in the DSP window next to the current curve without making them, for example to explain an idea. The user " +
        "can apply them there. Not needed before dsp_apply.",
      inputSchema: { changes, reason },
    },
    (args) => run(async () => json(await osm.request("dsp_propose", args))),
  );

  server.registerTool(
    "dsp_history",
    { description: "All changes since OSM connected to the DSP (who, why, old and new values) and the saved backups.", annotations: readOnly },
    () => run(async () => json(await osm.request("dsp_history"))),
  );

  server.registerTool(
    "dsp_revert",
    {
      description:
        "Takes back changes. Give exactly one of: undo (only this change), backTo (settings before this change, takes back " +
        "all later ones too), backup (settings from a backup file, names in dsp_history). If this changes the " +
        "limiter, a popup in OSM asks the user.",
      inputSchema: {
        undo: z.number().int().optional().describe("id of a change"),
        backTo: z.number().int().optional().describe("id of a change"),
        backup: z.string().optional(),
        reason: reason.optional(),
      },
      annotations: { destructiveHint: true },
    },
    (args) =>
      run(async () => {
        if ([args.undo, args.backTo, args.backup].filter((v) => v !== undefined).length !== 1) {
          throw new Error("give exactly one of undo, backTo and backup");
        }
        if (args.undo !== undefined) return json(await osm.request("dsp_undo", { id: args.undo, reason: args.reason }));
        if (args.backTo !== undefined) return json(await osm.request("dsp_go_back", { id: args.backTo, reason: args.reason }));
        return json(await osm.request("dsp_restore", { backup: args.backup, reason: args.reason }));
      }),
  );

  server.registerTool(
    "dsp_preset",
    {
      description:
        "Presets inside the DSP. read: content and differences to the current settings, changes nothing. recall: makes it " +
        "active. The 4x4 Mini cannot show a preset without recalling it, so read only works there for presets which OSM has " +
        "stored or recalled since the connection, and for recalling another one, or the factory preset 0, a popup in OSM asks " +
        "the user. store: saves the current settings. Without asking the user only into a free preset or the one selected for " +
        "results ('resultPreset' in dsp_state). Without storing, changes may be lost when the DSP is switched off. Presets count from " +
        "1, an empty name means free.",
      inputSchema: {
        action: z.enum(["read", "recall", "store"]),
        preset: z.number().int().min(0),
        name: z.string().optional().describe("for store"),
        reason: reason.optional(),
      },
      annotations: { destructiveHint: true },
    },
    ({ action, ...args }) => run(async () => json(await osm.request(action === "read" ? "dsp_read_preset" : `dsp_${action}`, args))),
  );

  server.registerTool(
    "dsp_curve",
    {
      description:
        "Calculated frequency response of an output (crossover, EQ, gain, polarity, delay), with changes also the one it would " +
        "have. For planning: measured curve + difference of the two = expected result. Limiter and gate are not included.",
      inputSchema: {
        output,
        changes: changes.optional(),
        fmin: z.number().positive().default(20).describe("Hz"),
        fmax: z.number().positive().default(20000).describe("Hz"),
        resolution: z.number().int().min(1).max(48).default(6).describe("points per octave"),
        delay: z.boolean().default(true).describe("include the delay in the phase"),
      },
      annotations: readOnly,
    },
    ({ changes: planned, ...args }) =>
      run(async () => {
        type Curve = { name: string; rows: [number, number, number][] };
        const now = await osm.request<Curve>("dsp_curve", args);
        const then = planned && (await osm.request<Curve>("dsp_curve", { ...args, changes: planned }));
        const lines = now.rows.map(([f, dB, deg], i) => {
          const values = [Number(f.toPrecision(5)), round(dB, 2), round(deg, 1)];
          const other = then?.rows[i];
          if (other) values.push(round(other[1], 2), round(other[2], 1), round(other[1] - dB, 2));
          return values.join(",");
        });
        const header = then ? "Hz,dB now,deg now,dB then,deg then,change in dB" : "Hz,dB,deg";
        return [{ type: "text", text: [`output ${args.output} "${now.name}", calculated`, header, ...lines].join("\n") }];
      }),
  );

  server.registerTool(
    "dsp_trace",
    {
      description:
        "Puts the calculated curve of an output into OSM's list of traces. It has the same points as the live measurement, so OSM's " +
        "math sources can combine both, e.g. Apply. Without changes it follows the DSP; with changes it shows a plan and stays as it is.",
      inputSchema: { output, changes: changes.optional(), name: z.string().max(24).optional().describe("name of the trace of a plan") },
    },
    (args) => run(async () => json(await osm.request("dsp_trace", args))),
  );

  server.registerTool(
    "dsp_speaker",
    {
      description:
        "Notes in the project which speaker is connected to an output and within which limits the crossover may be moved. " +
        "Never guess limits: ask the user for the exact model and look for its datasheet, or ask for the limit. The user has " +
        "to allow changes of a limit which is already set, and \"none\", in a popup in OSM.",
      inputSchema: {
        output,
        speaker: z.string().optional().describe("model, and way if it is a multi-way speaker"),
        highPassMin: z.union([z.number().positive(), z.literal("none"), z.null()]).optional().describe("lowest allowed high pass frequency in Hz. \"none\": the speaker needs no high pass. null: unknown again, then OSM asks before a high pass is lowered or turned off"),
        lowPassMax: z.union([z.number().positive(), z.literal("none"), z.null()]).optional().describe("highest allowed low pass frequency in Hz. \"none\" and null as for highPassMin"),
        source: z.string().optional().describe("where the limits are from: datasheet with link or page, or 'user'"),
        reason: reason.optional(),
      },
    },
    ({ output: number, reason, ...values }) => run(async () => json(await osm.request("dsp_speaker", { output: number, values, reason }))),
  );

  server.registerTool(
    "dsp_device",
    {
      description: "Selects the DSP which OSM connects to. 'simulated' exists only in memory, for trying things out.",
      inputSchema: { type: z.enum(["mini", "simulated", "off"]) },
    },
    (args) => run(async () => json(await osm.request("dsp_device", args))),
  );
}
