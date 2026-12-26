// Calls the calculations in bridge/analysis (numpy, scipy).
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Curve } from "./analysis.ts";

const folder = join(import.meta.dirname, "..");
const program = process.env.OSM_PYTHON ?? join(folder, ".venv", process.platform === "win32" ? "Scripts/python.exe" : "bin/python");

const base64 = (values: Float32Array): string => Buffer.from(values.buffer, values.byteOffset, values.byteLength).toString("base64");

/** A trace in the form analysis/run.py expects. */
export const pack = (name: string, c: Curve) => ({
  name, frequency: base64(c.frequency), magnitude: base64(c.magnitude), phase: base64(c.phase), coherence: base64(c.coherence),
});

export async function python<T>(name: string, input: object): Promise<T> {
  if (!existsSync(program)) throw new Error("The Python environment for the analysis is missing. Start build.cmd once, it creates it.");
  const child = spawn(program, [join(folder, "analysis", "run.py"), name], { stdio: ["pipe", "pipe", "pipe"], timeout: 60_000, windowsHide: true });
  const output: Buffer[] = [];
  let errors = "";
  child.stdout.on("data", (data: Buffer) => output.push(data));
  child.stderr.on("data", (data: Buffer) => (errors += data));
  child.stdin.on("error", () => {}); // if Python ends early, the exit code tells why
  const code = await new Promise<number | null>((resolve, reject) => {
    child.on("error", reject);
    child.on("close", resolve);
    child.stdin.end(JSON.stringify(input));
  });
  if (code !== 0) throw new Error(`The calculation "${name}" failed: ${errors.trim().split("\n").at(-1) || "no answer within 60 s"}`);
  const { result, error } = JSON.parse(Buffer.concat(output).toString("utf8")) as { result: T; error?: string };
  if (error) throw new Error(error);
  return result;
}
