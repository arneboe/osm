// The DSP settings during a measurement, as one line in the notes of its trace. So they stay with it in the project.
import type { OsmClient } from "./client.ts";
import type { Trace } from "./trace.ts";

type Band = 0 | [type: string, frequency: number, gain: number, q: number];
interface Output {
  highPass: [type: string, frequency: number];
  lowPass: [type: string, frequency: number];
  gain: number;
  delay: number;
  invert: boolean;
  /** only for devices which have a switch for the whole EQ. Its effect is already contained in eq */
  eqBypass?: false;
  /** 0 = band without effect */
  eq: Band[];
}
export type Settings = Record<string, Output>;
export interface Filter {
  /** Hz, dB, degrees without the delay */
  rows: [number, number, number][];
  /** ms */
  delay: number;
}

const START = "DSP settings: ";
const withoutEffect = (b: any, off: boolean): boolean =>
  off || b.bypass || (b.gain === 0 && ["peak", "lowShelf", "highShelf"].includes(b.type));

/** state: as in dsp_state */
export function encode(state: any, outputs: number[]): string {
  const settings: Settings = {};
  for (const n of outputs) {
    const o = state.outputs[n - 1];
    settings[n] = {
      highPass: [o.highPass.type, o.highPass.frequency], lowPass: [o.lowPass.type, o.lowPass.frequency],
      gain: o.gain, delay: o.delay, invert: o.invert, ...("eqBypass" in o ? { eqBypass: false } : {}),
      eq: o.eq.map((b: any): Band => (withoutEffect(b, o.eqBypass) ? 0 : [b.type, b.frequency, b.gain, b.q])),
    };
  }
  return START + JSON.stringify(settings);
}

export function decode(notes: string): Settings | null {
  const line = notes.split("\n").find((l) => l.startsWith(START));
  return line ? (JSON.parse(line.slice(START.length)) as Settings) : null;
}

export function changesFor(settings: Settings, output: number): Record<string, unknown> {
  const o = settings[output]!;
  const p = `out${output}.`;
  const changes: Record<string, unknown> = {
    [p + "highPass.type"]: o.highPass[0], [p + "highPass.frequency"]: o.highPass[1],
    [p + "lowPass.type"]: o.lowPass[0], [p + "lowPass.frequency"]: o.lowPass[1],
    [p + "gain"]: o.gain, [p + "invert"]: o.invert, ...("eqBypass" in o ? { [p + "eqBypass"]: false } : {}),
  };
  o.eq.forEach((band, i) => {
    const b = `${p}eq${i + 1}.`;
    changes[b + "bypass"] = band === 0;
    if (band) Object.assign(changes, { [b + "type"]: band[0], [b + "frequency"]: band[1], [b + "gain"]: band[2], [b + "q"]: band[3] });
  });
  return changes;
}

/** Curve of an output with the present settings of the DSP, or with changes. Calculated by OSM. */
export async function curveOf(osm: OsmClient, output: number, changes: Record<string, unknown> = {}): Promise<[number, number, number][]> {
  const range = { fmin: 10, fmax: 23000, resolution: 48, delay: false };
  return (await osm.request<{ rows: [number, number, number][] }>("dsp_curve", { output, ...range, changes })).rows;
}

/** Filter of an output while this trace was measured. */
export async function filterOf(osm: OsmClient, trace: Trace<unknown>, output: number): Promise<Filter> {
  const { notes } = await osm.request<{ notes?: string }>("get", { target: `source:${trace.uuid}`, names: ["notes"] }).catch(() => ({ notes: "" }));
  const settings = decode(notes ?? "");
  if (!settings?.[output]) {
    throw new Error(`The notes of "${trace.name}" do not contain the DSP settings of output ${output}. The tool measure writes them there.`);
  }
  return { rows: await curveOf(osm, output, changesFor(settings, output)), delay: settings[output].delay };
}
