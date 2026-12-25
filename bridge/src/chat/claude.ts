// The Claude Code program that the chat uses.
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/**
 * The one from the VS Code extension: it is there anyway, is kept up to date, and continues its own chats best.
 * Undefined: the one from node_modules, which only exists on a computer for development.
 */
export function claudeProgram(home = homedir()): string | undefined {
  const name = process.platform === "win32" ? "claude.exe" : "claude";
  const version = (folder: string) => (folder.match(/claude-code-(\d+)\.(\d+)\.(\d+)/) ?? []).slice(1).reduce((sum, part) => sum * 100_000 + Number(part), 0);
  for (const editor of [".vscode", ".vscode-insiders"]) {
    const extensions = join(home, editor, "extensions");
    if (!existsSync(extensions)) continue;
    const found = readdirSync(extensions)
      .filter((folder) => folder.startsWith("anthropic.claude-code-"))
      .sort((a, b) => version(b) - version(a))
      .map((folder) => join(extensions, folder, "resources/native-binary", name))
      .find((path) => existsSync(path));
    if (found) return found;
  }
  return undefined;
}
