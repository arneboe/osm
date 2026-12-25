// What the chat panel shows of an existing chat. No Claude needed.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { claudeProgram } from "../src/chat/claude.ts";
import { describeTool, forDisplay, readHistory } from "../src/chat/history.ts";

test("only typed messages, answers and tools are shown, a half written line is ignored", () => {
  const folder = mkdtempSync(join(tmpdir(), "osm-history-"));
  const human = { origin: { kind: "human" } };
  const entries = [
    { type: "user", ...human, message: { role: "user", content: [{ type: "text", text: "<ide_opened_file>x</ide_opened_file>" }, { type: "text", text: "start osm" }] } },
    { type: "assistant", message: { content: [{ type: "thinking", thinking: "hm" }] } },
    { type: "assistant", message: { content: [{ type: "tool_use", name: "mcp__osm__noise_start", input: { gain: -40 } }] } },
    { type: "user", message: { role: "user", content: [{ type: "tool_result", content: "ok" }] } },
    { type: "user", isCompactSummary: true, message: { role: "user", content: "This session is being continued" } },
    { type: "user", origin: { kind: "task-notification" }, message: { role: "user", content: "<task-notification>" } },
    { type: "attachment", attachment: { type: "queued_command", ...human, prompt: [{ type: "text", text: "faster" }] } },
    { type: "assistant", isSidechain: true, message: { content: [{ type: "text", text: "sub-agent" }] } },
    { type: "assistant", message: { content: [{ type: "text", text: "Done." }] } },
  ];
  const path = join(folder, "chat.jsonl");
  writeFileSync(path, entries.map((entry) => JSON.stringify(entry)).join("\n") + '\n{"type":"assistant","mess');
  const items = [
    { role: "user", text: "start osm" },
    { role: "tool", text: "OSM: noise start - gain -40" },
    { role: "user", text: "faster" },
    { role: "claude", text: "Done." },
  ];
  assert.deepEqual(readHistory(path, 100), items);
  assert.deepEqual(readHistory(path, 1), items.slice(-1));
  rmSync(folder, { recursive: true });
});

test("HTML and images are shown as text, code and links stay as they are", () => {
  assert.equal(forDisplay("a <b>x</b> 3 < 4 `<uuid>`"), "a &lt;b>x&lt;/b> 3 < 4 `<uuid>`");
  assert.equal(forDisplay("![p](https://x.y/z.png) <https://x.y>"), "[p](https://x.y/z.png) <https://x.y>");
  assert.equal(forDisplay("```\n<a>\n"), "```\n<a>\n");
});

test("tools are described in one line", () => {
  assert.equal(describeTool("Read", { file_path: "C:\\a\\b.ts" }), "Read: b.ts");
  assert.equal(describeTool("Bash", { command: "ls\n-la", description: "List files" }), "Bash: List files");
  assert.ok(describeTool("Bash", { command: "x".repeat(500) }).length <= 90);
});

test("the newest Claude from VS Code is used", () => {
  const home = mkdtempSync(join(tmpdir(), "osm-home-"));
  assert.equal(claudeProgram(home), undefined);
  const name = process.platform === "win32" ? "claude.exe" : "claude";
  for (const version of ["2.1.99", "2.1.358", "2.0.900"]) {
    const folder = join(home, ".vscode/extensions", `anthropic.claude-code-${version}-win32-x64`, "resources/native-binary");
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, name), "");
  }
  assert.match(claudeProgram(home)!, /2\.1\.358/);
  rmSync(home, { recursive: true });
});
