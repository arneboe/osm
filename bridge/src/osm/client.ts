// Connection to the control module in OSM (src/control/controlserver.h).
import { readFile } from "node:fs/promises";
import { connect, type Socket } from "node:net";
import { join } from "node:path";

export interface Endpoint {
  port: number;
  token: string;
}

interface Pending {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
}

/** An error text from OSM itself, as opposed to a broken connection. */
export class OsmError extends Error {}

export function endpointPath(): string {
  const base = process.env.LOCALAPPDATA;
  if (!base) throw new Error("LOCALAPPDATA is not set");
  return process.env.OSM_CONTROL_FILE ?? join(base, "opensoundmeter", "OpenSoundMeter", "control.json");
}

async function readEndpoint(): Promise<Endpoint> {
  try {
    return JSON.parse(await readFile(endpointPath(), "utf8")) as Endpoint;
  } catch {
    throw new Error("OSM is not running, \"Claude may connect\" is off in its settings, or it is a version without the Claude extension.");
  }
}

export class OsmClient {
  #socket: Socket | undefined;
  #connecting: Promise<void> | undefined;
  #pending = new Map<number, Pending>();
  #nextId = 1;
  #buffer = "";
  readonly #endpoint: () => Promise<Endpoint>;
  readonly #timeoutMs: number;

  constructor(endpoint: () => Promise<Endpoint> = readEndpoint, timeoutMs = 10_000) {
    this.#endpoint = endpoint;
    this.#timeoutMs = timeoutMs;
  }

  /** Sends a request. Connects first if necessary, so OSM may be restarted at any time. */
  async request<T = unknown>(method: string, params: object = {}): Promise<T> {
    if (!this.#socket) {
      this.#connecting ??= this.#connect().finally(() => (this.#connecting = undefined));
      await this.#connecting;
    }
    return (await this.#send(method, params)) as T;
  }

  close(): void {
    this.#socket?.destroy();
  }

  async #connect(): Promise<void> {
    const { port, token } = await this.#endpoint();
    const socket = connect({ host: "127.0.0.1", port });
    await new Promise<void>((resolve, reject) => {
      socket.once("connect", resolve);
      socket.once("error", () => reject(new Error("OSM is not running.")));
    });
    socket.setEncoding("utf8");
    socket.setNoDelay(true);
    this.#buffer = "";
    this.#socket = socket;
    socket.on("data", (text: string) => this.#onData(text));
    socket.on("error", () => {}); // "close" follows and handles it
    socket.on("close", () => this.#onClose(socket));
    try {
      await this.#send("hello", { token });
    } catch (error) {
      socket.destroy();
      throw error;
    }
  }

  #send(method: string, params: object): Promise<unknown> {
    const socket = this.#socket;
    if (!socket) return Promise.reject(new Error("The connection to OSM was closed."));
    const id = this.#nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#pending.delete(id);
        reject(new Error(`OSM did not answer "${method}" in time.`));
      }, this.#timeoutMs);
      this.#pending.set(id, { resolve, reject, timer });
      socket.write(JSON.stringify({ id, method, params }) + "\n");
    });
  }

  #onData(text: string): void {
    this.#buffer += text;
    let end: number;
    while ((end = this.#buffer.indexOf("\n")) >= 0) {
      const line = this.#buffer.slice(0, end);
      this.#buffer = this.#buffer.slice(end + 1);
      const message = JSON.parse(line) as { id: number; result?: unknown; error?: string; waiting?: boolean };
      const pending = this.#pending.get(message.id);
      if (!pending) continue;
      if (message.waiting) {
        // the user has to allow it in a popup. OSM answers in any case, also if nobody clicks
        clearTimeout(pending.timer);
        continue;
      }
      this.#pending.delete(message.id);
      clearTimeout(pending.timer);
      if (message.error !== undefined) pending.reject(new OsmError(message.error));
      else pending.resolve(message.result);
    }
  }

  #onClose(socket: Socket): void {
    if (this.#socket !== socket) return;
    this.#socket = undefined;
    for (const pending of this.#pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(new Error("The connection to OSM was closed."));
    }
    this.#pending.clear();
  }
}
