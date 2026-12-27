// What every measurement with noise has in common: which measurement, which outputs, and silence at the end.
import type { OsmClient } from "./client.ts";
import { encode } from "./settings.ts";

export const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Stops the noise and waits until it has faded out. Never fails, so that what comes after it happens in any case. */
export async function silence(osm: OsmClient): Promise<void> {
  try {
    await osm.request("noise_stop");
    for (let i = 0; i < 20 && (await osm.request<any>("ping")).running; i++) await wait(100);
  } catch {
    // OSM turns the noise off on its own when the connection is lost
  }
}

/** The live measurement to use. Fails if noise is running, or if the name for the new trace is taken. */
export async function liveMeasurement(osm: OsmClient, source?: string, newName?: string): Promise<{ uuid: string; name: string }> {
  const status = await osm.request<any>("status");
  if (status.noise.running || status.generator.enabled) throw new Error("The generator is already running.");
  if (newName !== undefined && status.sources.some((s: any) => s.name === newName)) throw new Error(`There is already a trace called ${newName}.`);
  const all = status.sources.filter((s: any) => s.type === "Measurement");
  const live = all.filter((s: any) => s.active && (!source || [s.name, s.uuid].includes(source)));
  if (live.length !== 1) throw new Error("Choose the measurement with 'source': " + all.map((s: any) => s.name).join(", "));
  return live[0];
}

/**
 * Mutes all outputs of the DSP except the given ones, runs the action, and then stops the noise and sets the mutes as they were.
 * Without outputs the DSP is left alone. settings: the line for the notes of a trace.
 */
export async function solo<T>(osm: OsmClient, outputs: number[] | undefined, name: string, action: () => Promise<T>): Promise<{ result: T; settings: string }> {
  const mutes: Record<string, boolean> = {};
  let settings = "";
  if (outputs?.length) {
    const { connected, state, speakers } = await osm.request<any>("dsp_state");
    if (!connected) throw new Error("The DSP is not connected.");
    if (outputs.some((n) => !state.outputs[n - 1])) throw new Error("The DSP does not have this output.");
    for (const n of outputs) {
      const least = speakers?.[n]?.highPassMin;
      const { type, frequency } = state.outputs[n - 1].highPass;
      if (typeof least === "number" && (type === "off" || frequency < least * 0.99)) {
        throw new Error(`No noise on output ${n}: its speaker needs a high pass of at least ${least} Hz, now it is ${type === "off" ? "off" : `${frequency} Hz`}.`);
      }
    }
    state.outputs.forEach((o: any, i: number) => (mutes[`out${i + 1}.mute`] = o.mute));
    settings = encode(state, outputs);
  }
  try {
    if (outputs?.length) {
      await osm.request("dsp_apply", {
        changes: Object.fromEntries(Object.keys(mutes).map((key, i) => [key, !outputs.includes(i + 1)])), reason: `Measure ${name}`,
      });
    }
    return { result: await action(), settings };
  } finally {
    // in this order: silence first, whatever happened
    await silence(osm);
    if (outputs?.length) {
      await osm.request("dsp_apply", { changes: mutes, reason: `Finished: ${name}, mutes as before` });
    }
  }
}
