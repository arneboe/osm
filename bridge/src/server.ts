// MCP server: gives Claude access to Open Sound Meter. Standard output belongs to MCP, log to stderr only.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { OsmClient } from "./osm/client.ts";
import { saveBackup } from "./osm/trace.ts";
import { registerDataTools } from "./tools/data.ts";
import { registerDspTools } from "./tools/dsp.ts";
import { registerMeasureTools } from "./tools/measure.ts";
import { registerRoomTools } from "./tools/room.ts";
import { registerSubTopTool } from "./tools/subtop.ts";

const osm = new OsmClient();
const server = new McpServer({ name: "osm-bridge", version: "0.1.0" });

const target = z.string().describe(
  "What to address: 'generator', 'target' (target curve), 'appearance', 'charts' (count = number of charts), " +
    "'limits' (limits for noise, the user has to allow every change in a popup), 'settings' (settings window: visible, page), " +
    "'dspWindow' (DSP window: visible, page 0-2 = channel, presets, changes, kind 'in' or 'out', channel from 0), " +
    "'chart:1'..'chart:3' (type), 'plot:1'..'plot:3' (axes and options of that chart), " +
    "'source:<uuid>' (a trace), 'list' (all traces) or 'list:<uuid>' (content of a group or equalizer)",
);

async function run(action: () => Promise<CallToolResult["content"]>): Promise<CallToolResult> {
  try {
    return { content: await action() };
  } catch (error) {
    return { isError: true, content: [{ type: "text", text: error instanceof Error ? error.message : String(error) }] };
  }
}

const json = (value: unknown): CallToolResult["content"] => [{ type: "text", text: JSON.stringify(value) }];

server.registerTool(
  "osm_status",
  {
    description: "Overview of OSM: traces with their ids, generator, limits for noise, visible charts, open project file.",
    annotations: { readOnlyHint: true },
  },
  () => run(async () => json(await osm.request("status"))),
);

server.registerTool(
  "osm_describe",
  {
    description: "Lists all properties (with type, current value and allowed enum values) and methods of a target.",
    inputSchema: { target },
    annotations: { readOnlyHint: true },
  },
  (args) => run(async () => json(await osm.request("describe", args))),
);

server.registerTool(
  "osm_get",
  {
    description: "Reads properties of a target. Without names, all of them.",
    inputSchema: { target, names: z.array(z.string()).optional() },
    annotations: { readOnlyHint: true },
  },
  (args) => run(async () => json(await osm.request("get", args))),
);

server.registerTool(
  "osm_set",
  {
    description:
      "Writes properties of a target and returns the values OSM has afterwards. They can differ from the request, " +
      "because OSM rounds or limits some values.",
    inputSchema: { target, values: z.record(z.string(), z.any()), reason: z.string().optional().describe("shown to the user if they have to allow it") },
  },
  (args) => run(async () => json(await osm.request("set", args))),
);

server.registerTool(
  "osm_invoke",
  {
    description:
      "Calls a method of a target, e.g. target 'list', method 'addMeasurement'. Traces are passed and returned as " +
      "uuid. osm_describe lists the methods. Before traces are deleted or another project is opened, the current " +
      "project is saved automatically.",
    inputSchema: { target, method: z.string(), arguments: z.array(z.any()).optional() },
    annotations: { destructiveHint: true },
  },
  (args) =>
    run(async () => {
      const replaces = args.target.startsWith("list") && ["load", "reset", "clean", "removeItem", "pop"].includes(args.method);
      const backup = replaces ? await saveBackup(osm) : undefined;
      const content = json(await osm.request("invoke", args));
      return backup ? [...content, { type: "text", text: `Before that, the project was saved as ${backup}` }] : content;
    }),
);

server.registerTool(
  "osm_devices",
  {
    description:
      "Audio devices with their channels. Select one by writing its id to 'deviceId' of a measurement or of the " +
      "generator. Channels count from 0.",
    annotations: { readOnlyHint: true },
  },
  () => run(async () => json(await osm.request("devices"))),
);

server.registerTool(
  "osm_image",
  {
    description: "Image of the OSM window, of a single chart, of the settings window or of the DSP window. Shows exactly what the user sees.",
    inputSchema: { chart: z.number().int().min(1).max(3).optional(), window: z.enum(["main", "settings", "dsp"]).optional() },
    annotations: { readOnlyHint: true },
  },
  (args) =>
    run(async () => {
      const image = await osm.request<{ png: string }>("image", args);
      return [{ type: "image", data: image.png, mimeType: "image/png" }];
    }),
);

// OSM turns the noise off if it hears nothing for 5 s, or if the connection is lost
let heartbeat: NodeJS.Timeout | undefined;
function keepAlive(): void {
  clearInterval(heartbeat);
  heartbeat = setInterval(async () => {
    const { running } = await osm.request<{ running: boolean }>("ping").catch(() => ({ running: false }));
    if (!running) clearInterval(heartbeat);
  }, 1000);
}

server.registerTool(
  "noise_start",
  {
    description:
      "Starts the generator: fade-in, then the given level, then off by itself after the duration (which includes " +
      "the fade-in). Returns immediately, fadeIn tells how many seconds the fade-in takes. Call it again to change " +
      "level or duration while it runs. Beyond the limits in osm_status a popup in OSM asks the user every time, and this " +
      "waits for the answer. The answer contains the output device: check that it is the right one. If a noise ended with " +
      "'STOP pressed by the user' (osm_status, noise.ended), do not start again until the user says so.",
    inputSchema: {
      level: z.number().max(0).describe("generator level in dBFS"),
      duration: z.number().positive().describe("seconds"),
      type: z.string().optional().describe("signal, e.g. 'Pink'. Default: the one selected in OSM"),
      channels: z.array(z.number().int().min(0)).optional().describe("output channels, 0 = first"),
      reason: z.string().optional().describe("shown to the user if they have to allow it"),
    },
  },
  (args) =>
    run(async () => {
      const result = await osm.request("noise_start", args);
      keepAlive();
      return json(result);
    }),
);

server.registerTool(
  "noise_stop",
  { description: "Turns the generator off, also if the user has started it. Fades out in less than half a second." },
  () => run(async () => json(await osm.request("noise_stop"))),
);

registerDataTools(server, osm, run);
registerDspTools(server, osm, run);
registerMeasureTools(server, osm, run, keepAlive);
registerSubTopTool(server, osm, run);
registerRoomTools(server, osm, run, keepAlive);

// without Claude there must be no bridge, otherwise it would keep the noise alive
process.stdin.on("end", () => process.exit(0));
process.stdin.on("close", () => process.exit(0));

await server.connect(new StdioServerTransport());
