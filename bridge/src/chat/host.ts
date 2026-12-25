// The chat with Claude for the panel in OSM. OSM starts this program and exchanges one JSON object per line with it.
//
//   from OSM: list | open {id} | send {text} | stop | answer {id, allow, always?, answers?, text?}
//   to OSM:   chats {chats} | opened {id, title} | items {items, reset?} | delta {text} | state {busy, text} | ask {...} | asked {id}
//
// Opening a chat only shows it. Claude is started with the first message, which continues the chat with its full history.
import { spawn } from "node:child_process";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { listSessions, query, type CanUseTool, type PermissionResult, type PermissionUpdate, type Query, type SDKMessage, type SDKUserMessage } from "@anthropic-ai/claude-agent-sdk";
import { claudeProgram } from "./claude.ts";
import { assistantItems, changed, chatFile, describeTool, forDisplay, openElsewhere, readHistory, type Item } from "./history.ts";

const repository = join(import.meta.dirname, "../../..");
const folder = process.env.OSM_CHAT_FOLDER || repository;
const HISTORY = 150;
const WATCH_MS = 2000;
const DELTA_MS = 150;

const PANEL = `The user is writing to you from the chat panel inside Open Sound Meter (OSM), which usually runs in fullscreen. \
They see the charts next to your messages and watch what you do there. The panel is narrow: prefer short paragraphs and lists, \
avoid wide tables and long lines of code. File links cannot be clicked there. This chat runs inside OSM: closing OSM ends it, \
and a new build cannot replace the program while OSM is running.`;

const send = (event: string, values: object = {}) => process.stdout.write(JSON.stringify({ event, ...values }) + "\n");
const show = (role: Item["role"], text: string) => send("items", { items: [{ role, text }] });
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Messages for Claude, which may be sent at any time, also while it is working. */
class Inbox implements AsyncIterable<SDKUserMessage> {
  private waiting: SDKUserMessage[] = [];
  private wake = () => {};
  private closed = false;
  push(text: string) {
    this.waiting.push({ type: "user", message: { role: "user", content: text }, parent_tool_use_id: null, origin: { kind: "human" } });
    this.wake();
  }
  close() {
    this.closed = true;
    this.wake();
  }
  async *[Symbol.asyncIterator]() {
    while (true) {
      while (this.waiting.length) yield this.waiting.shift()!;
      if (this.closed) return;
      await new Promise<void>((resolve) => (this.wake = resolve));
    }
  }
}

type Running = { query: Query; inbox: Inbox; pid?: number; errors: string; stopping: boolean; ended: Promise<unknown> };
type Question = { resolve: (result: PermissionResult) => void; input: Record<string, unknown>; suggestions?: PermissionUpdate[] };

let chat = ""; // id, empty for a new chat
let running: Running | undefined;
let busy = false;
let shown: Item[] = [];
let shownAt = 0;
const questions = new Map<string, Question>();

function setBusy(value: boolean, text = value ? "Claude is working" : "") {
  busy = value;
  send("state", { busy, text });
}

// --- streamed text ---------------------------------------------------------------------------------------------------
let streamed = "";
let timer: NodeJS.Timeout | undefined;
function stream(text: string) {
  streamed += text;
  // OSM formats the text in the same thread that draws the charts, so not for every word
  timer ??= setTimeout(() => {
    timer = undefined;
    send("delta", { text: forDisplay(streamed) });
  }, DELTA_MS);
}
function endStream() {
  clearTimeout(timer);
  timer = undefined;
  streamed = "";
}

// --- showing a chat --------------------------------------------------------------------------------------------------
async function list() {
  const sessions = await listSessions({ dir: folder, limit: 30 });
  send("chats", { chats: sessions.map((s) => ({ id: s.sessionId, title: s.customTitle || s.summary, time: s.lastModified })) });
}

async function open(id: string) {
  if (id && id === chat && running) return;
  await end();
  chat = id && chatFile(id) ? id : "";
  shown = [];
  shownAt = 0;
  const title = chat ? (await listSessions({ dir: folder })).find((s) => s.sessionId === chat)?.summary : "";
  send("opened", { id: chat, title: title ?? "" });
  send("items", { items: [], reset: true });
  setBusy(false);
  refresh();
}

/** Shows what is new in the file, so a chat that is open in VS Code can be followed here. */
function refresh() {
  const path = chat && !running ? chatFile(chat) : undefined;
  if (!path || changed(path) === shownAt) return;
  shownAt = changed(path);
  const items = readHistory(path, 100000);
  const same = shown.length > 0 && shown.every((item, i) => items[i]?.text === item.text);
  const added = same ? items.slice(shown.length) : items.slice(-HISTORY);
  shown = items;
  if (added.length || !same) send("items", { items: added, reset: !same });
}

// --- talking to Claude -----------------------------------------------------------------------------------------------
const ask: CanUseTool = (tool, input, options) =>
  new Promise((resolve) => {
    const id = options.toolUseID;
    questions.set(id, { resolve, input, suggestions: options.suggestions });
    options.signal.addEventListener("abort", () => settle(id, { behavior: "deny", message: "stopped" }));
    const detail = input.command ?? input.file_path ?? input.url ?? JSON.stringify(input, null, 1);
    send("ask", {
      id,
      title: tool === "AskUserQuestion" ? "" : options.title ?? `Claude wants to use ${options.displayName ?? tool}`,
      detail: tool === "AskUserQuestion" ? "" : String(detail).slice(0, 2000),
      always: (options.suggestions?.length ?? 0) > 0,
      questions: tool === "AskUserQuestion" ? input.questions : [],
    });
  });

function settle(id: string, result: PermissionResult) {
  const question = questions.get(id);
  if (!question) return;
  questions.delete(id);
  send("asked", { id });
  question.resolve(result);
}

function answer(command: any) {
  const question = questions.get(command.id);
  if (!question) return;
  if (!command.allow) {
    settle(command.id, { behavior: "deny", message: command.text ? `The user answered: ${command.text}` : "The user said no." });
    return;
  }
  settle(command.id, {
    behavior: "allow",
    updatedInput: command.answers ? { ...question.input, answers: command.answers } : question.input,
    updatedPermissions: command.always ? question.suggestions : undefined,
  });
}

/** The environment for Claude. If OSM was started by Claude, the marks of that chat must not reach this one. */
function environment(): NodeJS.ProcessEnv {
  const env = { ...process.env };
  if (env.CLAUDECODE) {
    for (const key of Object.keys(env)) {
      if (/^(CLAUDECODE|CLAUDE_CODE_.*|CLAUDE_PID|CLAUDE_EFFORT|CLAUDE_AGENT_SDK_VERSION|AI_AGENT)$/.test(key)) delete env[key];
    }
  }
  return env;
}

function start(): Running {
  const inbox = new Inbox();
  const osm: Record<string, string> = {};
  for (const name of ["OSM_CONTROL_FILE", "OSM_SESSIONS"]) if (process.env[name]) osm[name] = process.env[name];
  const current: Running = { inbox, errors: "", stopping: false } as unknown as Running;
  current.query = query({
    prompt: inbox,
    options: {
      cwd: folder,
      env: environment(),
      pathToClaudeCodeExecutable: claudeProgram(),
      resume: chat || undefined,
      model: process.env.OSM_CHAT_MODEL || undefined,
      systemPrompt: { type: "preset", preset: "claude_code", append: PANEL },
      // the same as in VS Code; what this mode does not decide by itself is asked in the panel
      permissionMode: "auto",
      canUseTool: ask,
      allowedTools: ["mcp__osm"],
      mcpServers: { osm: { command: process.execPath, args: [join(repository, "bridge/src/server.ts")], env: osm } },
      includePartialMessages: true,
      spawnClaudeCodeProcess: ({ command, args, cwd, env, signal }) => {
        const child = spawn(command, args, { cwd, env, signal, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
        current.pid = child.pid;
        child.stderr.on("data", (data) => (current.errors = (current.errors + data).slice(-2000)));
        child.on("error", () => {}); // reported by the SDK
        return child;
      },
    },
  });
  current.ended = receive(current);
  return current;
}

async function receive(current: Running) {
  try {
    for await (const message of current.query) if (running === current) handle(message, current);
    if (running === current) throw new Error("Claude has ended.");
  } catch (error) {
    if (running !== current) return;
    running = undefined;
    endStream();
    show("error", [messageOf(error), current.errors.trim()].filter(Boolean).join("\n"));
    setBusy(false);
    shownAt = chat ? changed(chatFile(chat) ?? "") : 0;
  }
}

function handle(message: SDKMessage, current: Running) {
  if ("parent_tool_use_id" in message && message.parent_tool_use_id) return; // work of a sub-agent
  switch (message.type) {
    case "system":
      if (message.subtype === "init") {
        if (chat !== message.session_id) {
          chat = message.session_id;
          send("opened", { id: chat, title: "" });
        }
        if (!busy) setBusy(true); // also happens without a message, e.g. when work in the background is done
      } else if (message.subtype === "api_retry") {
        setBusy(true, `No answer from Claude's server, trying again (${message.attempt})`);
      } else if (message.subtype === "compact_boundary") {
        show("note", "The older part of this chat was summarized for Claude.");
      }
      break;
    case "stream_event":
      if (message.event.type === "message_start") setBusy(true);
      if (message.event.type === "content_block_delta" && message.event.delta.type === "text_delta") stream(message.event.delta.text);
      break;
    case "assistant": {
      const items = assistantItems(message.message.content);
      if (items.some((item) => item.role === "claude")) endStream();
      if (items.length) send("items", { items });
      if (message.error === "authentication_failed") show("error", "Claude is not logged in on this PC. Log in once in VS Code, then send the message again.");
      break;
    }
    case "result":
      endStream();
      if (current.stopping) show("note", "Stopped");
      else if (message.subtype !== "success") show("error", message.errors.join("\n") || message.subtype);
      current.stopping = false;
      setBusy(false);
      void list(); // a new chat gets its title now
      break;
  }
}

async function say(text: string) {
  // while Claude waits for an answer, the message is that answer
  const [question] = questions.keys();
  if (question) {
    show("user", text);
    answer({ id: question, allow: false, text });
    return;
  }
  const other = chat ? openElsewhere(chat, running?.pid) : undefined;
  if (other) {
    await end();
    setBusy(false);
    send("refused", { text });
    show("error", `This chat is still open in ${other}. ${other === "VS Code" ? "Type /rc there to use it in both places, or close it there and send the message again." : "Close it there, then send the message again."}`);
    return;
  }
  refresh();
  running ??= start();
  show("user", text);
  setBusy(true);
  running.inbox.push(text);
}

async function stop() {
  if (!running || !busy) return;
  running.stopping = true;
  setBusy(true, "Stopping");
  await running.query.interrupt();
}

/** Ends Claude, the chat itself stays. */
async function end() {
  const last = running;
  running = undefined;
  endStream();
  for (const id of [...questions.keys()]) settle(id, { behavior: "deny", message: "The chat was closed." });
  if (!last) return;
  if (busy) await Promise.race([last.query.interrupt().catch(() => {}), wait(1000)]);
  last.inbox.close();
  // Claude ends by itself when there is no more input, and only then tidies up after itself
  await Promise.race([last.ended, wait(3000)]);
  last.query.close();
}

const commands: Record<string, (command: any) => unknown> = {
  list,
  open: ({ id }) => open(String(id ?? "")),
  send: ({ text }) => say(String(text)),
  stop,
  answer,
};

setInterval(() => {
  try {
    refresh();
  } catch {
    // the file is just being replaced, next time
  }
}, WATCH_MS);

let last: Promise<unknown> = Promise.resolve();
createInterface({ input: process.stdin })
  .on("line", (line) => {
    // one after the other, so that a message cannot overtake the opening of its chat
    last = last
      .then(() => {
        const command = JSON.parse(line);
        return commands[command.cmd]?.(command);
      })
      .catch((error) => show("error", messageOf(error)));
  })
  .on("close", async () => {
    // OSM was closed
    await end();
    process.exit(0);
  });
