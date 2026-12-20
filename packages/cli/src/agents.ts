import { accessSync, constants, statSync } from "node:fs";
import path from "node:path";

// Coding agents swapui can run headless to finish an install. Each one edits files in the
// checkout and runs pnpm, npx and git there, without the user's MCP servers or the checkout's
// own agent config, and never pushes.
export interface Agent {
  name: string;
  label: string;
  bin: string;
  args: (prompt: string, checkout: string) => string[];
}

const COMMANDS = ["pnpm", "npx", "git"] as const;

export const AGENTS: readonly Agent[] = [
  {
    name: "claude",
    label: "Claude Code",
    bin: "claude",
    args: (prompt) => [
      "-p",
      prompt,
      "--safe-mode",
      "--permission-mode",
      "acceptEdits",
      "--permission-prompts",
      "none",
      "--allowedTools",
      COMMANDS.map((command) => `Bash(${command} *)`).join(","),
      "--disallowedTools",
      "Bash(git push *)",
      "--no-session-persistence",
    ],
  },
  {
    name: "codex",
    label: "Codex",
    bin: "codex",
    // The workspace-write sandbox keeps writes in the checkout; pnpm still needs the network.
    // Without --trust, the checkout's own config and MCP servers stay off.
    args: (prompt, checkout) => [
      "exec",
      "-C",
      checkout,
      "-s",
      "workspace-write",
      "-c",
      "sandbox_workspace_write.network_access=true",
      "--ignore-user-config",
      "--ephemeral",
      prompt,
    ],
  },
  {
    name: "copilot",
    label: "GitHub Copilot",
    bin: "copilot",
    args: (prompt) => [
      "-p",
      prompt,
      "--no-ask-user",
      "--no-custom-instructions",
      "--disable-builtin-mcps",
      "--allow-tool=write",
      ...COMMANDS.map((command) => `--allow-tool=shell(${command}:*)`),
      "--deny-tool=shell(git push)",
    ],
  },
  {
    name: "antigravity",
    label: "Antigravity",
    bin: "agy",
    // Not --sandbox: it holds pnpm and npx for an approval that headless mode can't give.
    args: (prompt) => [
      "-p",
      prompt,
      "--mode",
      "accept-edits",
      "--disable-slash-commands",
      "--settings",
      JSON.stringify({
        permissions: {
          allow: COMMANDS.map((command) => `command(${command})`),
          deny: ["command(git push)"],
        },
      }),
    ],
  },
];

export const NO_AGENT = "none";

export const AGENT_NAMES = [...AGENTS.map((agent) => agent.name), NO_AGENT];

export const agentNamed = (name: string) =>
  AGENTS.find((agent) => agent.name === name);

const isExecutable = (file: string) => {
  try {
    accessSync(file, constants.X_OK);
    return statSync(file).isFile();
  } catch {
    return false;
  }
};

// Looks the binary up without running it: a version manager's shim can install a tool on first run.
export const isInstalled = (agent: Agent, searchPath = process.env.PATH) =>
  (searchPath ?? "")
    .split(path.delimiter)
    .filter(Boolean)
    .some((dir) => isExecutable(path.join(dir, agent.bin)));
