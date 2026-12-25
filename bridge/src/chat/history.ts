// What the chat panel shows of a chat that already exists. Reads Claude Code's own files, never writes them.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";

export type Item = { role: "user" | "claude" | "tool" | "note" | "error"; text: string };

const configFolder = () => process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), ".claude");
const isId = (id: string) => /^[0-9a-f-]{36}$/i.test(id);

/** Path of the file with the chat, undefined if there is none. */
export function chatFile(id: string): string | undefined {
  const projects = join(configFolder(), "projects");
  if (!isId(id) || !existsSync(projects)) return undefined;
  return readdirSync(projects)
    .map((folder) => join(projects, folder, `${id}.jsonl`))
    .find((path) => existsSync(path));
}

export function changed(path: string): number {
  try {
    return statSync(path).mtimeMs;
  } catch {
    return 0;
  }
}

/** The last messages. The complete file is read, so messages from before a summary are included. */
export function readHistory(path: string, limit: number): Item[] {
  const items: Item[] = [];
  for (const line of readFileSync(path, "utf8").split("\n")) {
    // most lines are something else, and parsing them all would be slow
    if (!/"type":"(user|assistant|queued_command)"/.test(line)) continue;
    try {
      items.push(...itemsOf(JSON.parse(line)));
    } catch {
      // a line that is being written right now
    }
  }
  return items.slice(-limit);
}

/** One entry of the file as it appears in the panel. */
export function itemsOf(entry: any): Item[] {
  if (entry.isSidechain || entry.isMeta) return [];
  if (entry.type === "assistant") return assistantItems(entry.message?.content);
  // everything else that has the role "user" was not typed by the user, e.g. tool results
  const typed = entry.type === "user" ? entry : entry.type === "attachment" ? entry.attachment : undefined;
  if (typed?.origin?.kind !== "human") return [];
  const text = typedText(typed.message?.content ?? typed.prompt);
  return text ? [{ role: "user", text }] : [];
}

export function assistantItems(content: unknown): Item[] {
  if (!Array.isArray(content)) return [];
  return content.flatMap((block): Item[] => {
    if (block.type === "text" && block.text.trim()) return [{ role: "claude", text: forDisplay(block.text) }];
    if (block.type === "tool_use") return [{ role: "tool", text: describeTool(block.name, block.input ?? {}) }];
    return [];
  });
}

function typedText(content: unknown): string {
  const text = Array.isArray(content)
    ? content.map((block) => (block.type === "text" ? block.text : block.type === "image" ? "[image]" : "")).join("\n")
    : String(content ?? "");
  // added by the editor, not typed
  return text.replace(/<(ide_\w+|system-reminder)>[\s\S]*?<\/\1>/g, "").trim();
}

const short = (text: string, length = 90) => {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > length ? line.slice(0, length - 1) + "…" : line;
};

/** One line for the work Claude does between two answers. */
export function describeTool(name: string, input: Record<string, any>): string {
  if (name.startsWith("mcp__osm__")) {
    const tool = name.slice("mcp__osm__".length).replace(/^osm_/, "").replaceAll("_", " ");
    const values = Object.entries(input).map(([key, value]) => `${key} ${typeof value === "string" ? value : JSON.stringify(value)}`);
    return short(`OSM: ${tool}${values.length ? " - " + values.join(", ") : ""}`);
  }
  const file = input.file_path ?? input.notebook_path;
  if (file) return `${name}: ${basename(String(file).replaceAll("\\", "/"))}`;
  const what = input.description ?? input.query ?? input.pattern ?? input.url ?? input.command ?? input.skill;
  return short(what ? `${name}: ${what}` : name.replace(/^mcp__/, "").replaceAll("__", ": "));
}

/**
 * Qt's markdown also understands HTML and loads images from the internet.
 * Neither is wanted: "<uuid>" would vanish, and an image would open a connection.
 */
export function forDisplay(markdown: string): string {
  return markdown
    .split(/(```[\s\S]*?(?:```|$)|`[^`\n]*`)/)
    .map((part, i) => (i % 2 ? part : part.replace(/!\[/g, "[").replace(/<(?!https?:\/\/)(?=[a-z/!?])/gi, "&lt;")))
    .join("");
}

/** Where else a chat is open. Two programs writing to the same chat would split it into two versions. */
export function openElsewhere(id: string, ownPid?: number): string | undefined {
  const folder = join(configFolder(), "sessions");
  if (!existsSync(folder)) return undefined;
  for (const name of readdirSync(folder)) {
    try {
      const session = JSON.parse(readFileSync(join(folder, name), "utf8"));
      if (session.sessionId !== id || session.pid === ownPid || !isClaude(session.pid)) continue;
      return session.entrypoint === "claude-vscode" ? "VS Code" : session.entrypoint === "cli" ? "a terminal" : "another window";
    } catch {
      // no session file, or it just disappeared
    }
  }
  return undefined;
}

/** The file stays behind after a crash, and its number may belong to a different program by then. */
function isClaude(pid: number): boolean {
  try {
    process.kill(pid, 0);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EPERM") return false;
  }
  if (process.platform !== "win32") return true;
  const list = execFileSync("tasklist", ["/FI", `PID eq ${Number(pid)}`, "/FO", "CSV", "/NH"], { encoding: "utf8", windowsHide: true });
  return /claude|node/i.test(list);
}
