// The chat for OSM's panel with the real Claude. Needs internet and a login, and uses a few cents of the plan.
// Works in a folder of its own, so it never touches the chats about this repository.
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { after, describe, test } from "node:test";
import { chatFile, openElsewhere } from "../src/chat/history.ts";

const folder = realpathSync.native(mkdtempSync(join(tmpdir(), "osm-chat-")));
mkdirSync(join(folder, ".claude"));
writeFileSync(join(folder, ".claude/settings.json"), JSON.stringify({ permissions: { ask: ["Bash", "PowerShell"] } }));

class Host {
  events: any[] = [];
  #child: ChildProcess;
  #ended = false;
  #wake = () => {};
  constructor() {
    hosts.push(this);
    this.#child = spawn(process.execPath, [join(import.meta.dirname, "../src/chat/host.ts")], {
      env: { ...process.env, OSM_CHAT_FOLDER: folder, OSM_CHAT_MODEL: process.env.OSM_CHAT_MODEL ?? "haiku", OSM_CONTROL_FILE: join(folder, "control.json") },
      stdio: ["pipe", "pipe", "inherit"],
    });
    createInterface({ input: this.#child.stdout! }).on("line", (line) => {
      this.events.push(JSON.parse(line));
      this.#wake();
    });
  }
  send(cmd: string, values: object = {}) {
    this.#child.stdin!.write(JSON.stringify({ cmd, ...values }) + "\n");
  }
  /** The next event that fits. Events before it are dropped. */
  async next(name: string, fits: (event: any) => boolean = () => true): Promise<any> {
    const end = Date.now() + 30_000;
    const seen: any[] = [];
    while (Date.now() < end) {
      while (this.events.length) {
        const event = this.events.shift();
        seen.push(event);
        if (event.event === name && fits(event)) return event;
      }
      await new Promise<void>((resolve) => {
        this.#wake = resolve;
        setTimeout(resolve, 500);
      });
    }
    assert.fail(`no ${name}, but ${JSON.stringify(seen).slice(-1500)}`);
  }
  item = (role: string, text: RegExp) => this.next("items", (e) => e.items.some((i: any) => i.role === role && text.test(i.text)));
  idle = () => this.next("state", (e) => !e.busy);
  async end() {
    if (this.#ended) return;
    this.#ended = true;
    const closed = new Promise((resolve) => this.#child.once("exit", resolve));
    this.#child.stdin!.end();
    await closed;
  }
}

const hosts: Host[] = [];
const ids: string[] = [];

/** A host with a new chat that has answered its first message. */
async function newChat(first: string): Promise<{ host: Host; id: string }> {
  const host = new Host();
  host.send("open", { id: "" });
  await host.next("opened", (e) => e.id === "");
  await host.idle();
  host.send("send", { text: first });
  await host.next("state", (e) => e.busy);
  const { id } = await host.next("opened");
  ids.push(id);
  await host.item("claude", /pong/i);
  await host.idle();
  return { host, id };
}

after(async () => {
  await Promise.all(hosts.map((host) => host.end()));
  for (const id of ids) {
    const file = chatFile(id);
    if (file) rmSync(dirname(file), { recursive: true, force: true });
  }
  rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
});

// independent of each other, so they run at the same time
describe("chat", { concurrency: true }, () => {
  test("a chat is used only once at a time and goes on after a restart", async () => {
    const { host, id } = await newChat("Remember the word kumquat. Reply with exactly: pong");
    const second = new Host();
    second.send("open", { id });
    await second.item("user", /kumquat/);
    second.send("send", { text: "hello" });
    assert.equal((await second.next("refused")).text, "hello");
    await second.item("error", /still open/);
    await host.end();
    assert.equal(openElsewhere(id), undefined);

    second.send("list");
    assert.ok((await second.next("chats")).chats.some((c: any) => c.id === id));
    second.send("send", { text: "Which word should you remember? Reply with that word only." });
    await second.item("claude", /kumquat/i);
    await second.idle();
  });

  test("OSM tools run without asking, other commands ask, a question can be answered", async () => {
    const { host } = await newChat("Reply with exactly: pong");
    host.send("send", { text: "Call the osm_status tool of the osm MCP server once and tell me the result in one sentence." });
    await host.item("tool", /^OSM: status/);
    assert.ok(!host.events.some((e) => e.event === "ask"));
    await host.item("claude", /not running|connect|OSM/i);
    await host.idle();

    host.send("send", { text: "Run the shell command `echo banana42` with your Bash tool. Reply with its output only." });
    const permission = await host.next("ask");
    assert.match(permission.detail, /banana42/);
    host.send("answer", { id: permission.id, allow: true });
    await host.next("asked");
    await host.item("claude", /banana42/);
    await host.idle();

    host.send("send", { text: "Use the AskUserQuestion tool to ask me whether I prefer red or blue. Then reply with my choice only." });
    const { id: question, questions } = await host.next("ask");
    host.send("answer", { id: question, allow: true, answers: { [questions[0].question]: "Blue" } });
    await host.item("claude", /blue/i);
    await host.idle();
  });

  test("an answer arrives piece by piece and can be stopped", async () => {
    const { host } = await newChat("Reply with exactly: pong");
    host.send("send", { text: "Write the numbers from 1 to 2000 as words, one per line, without any tool." });
    const first = await host.next("delta");
    const later = await host.next("delta");
    assert.ok(later.text.length > first.text.length);
    host.send("stop");
    await host.item("note", /Stopped/);
    await host.idle();
    host.send("send", { text: "Reply with exactly: still here" });
    await host.item("claude", /still here/i);
    await host.idle();
  });
});
