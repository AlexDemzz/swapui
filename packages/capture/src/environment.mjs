// The demo environment a capture runs in: its own HOME with fake usage logs, its own T3 home
// with usage reading allowed, the real Claude Code and Codex CLIs talking to the fake LLM
// backend, and the seeded demo server.
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import { BIN, PACKAGE_DIR } from "./config.mjs";
import { writeFakeUsage } from "./fake-usage.mjs";
import { spawnOwned } from "./processes.mjs";

const SRC = path.join(PACKAGE_DIR, "src");
const LLM_READY = /^fake-llm (?<url>\S+)/mu;
const POLL_MS = 250;
const LLM_TIMEOUT_MS = 10_000;
const DEMO_TIMEOUT_MS = 300_000;

const spawnLogged = (args, { env, cwd, log }) => {
  const fd = openSync(log, "w");
  try {
    return spawnOwned(process.execPath, args, {
      cwd,
      env,
      stdio: ["ignore", fd, fd],
    });
  } finally {
    closeSync(fd);
  }
};

const waitForLog = async (log, child, read, timeoutMs) => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const text = existsSync(log) ? readFileSync(log, "utf-8") : "";
    const value = read(text);
    if (value) {
      return value;
    }
    if (child.exitCode !== null) {
      const reason =
        text.trim().split("\n").at(-1) || `exited with code ${child.exitCode}`;
      throw new Error(reason);
    }
    // oxlint-disable-next-line eslint/no-await-in-loop -- polling the log until the process is ready
    await sleep(POLL_MS);
  }
  throw new Error(`timed out waiting for ${log}`);
};

// T3's CLIProxyAPI hub integration is the quota source, served by the same fake backend.
const writeSettings = (stateDir, llm) => {
  const userdata = path.join(stateDir, "home", "userdata");
  mkdirSync(userdata, { recursive: true });
  const settings = {
    providerInstances: {
      claudeAgent: { driver: "claudeAgent", usageAccess: "allowed" },
      codex: { driver: "codex", usageAccess: "allowed" },
      devReplay: { driver: "acpRegistry", enabled: false },
    },
    usageLimitSources: {
      demo: {
        kind: "cliproxy",
        label: "Subscriptions",
        url: llm,
        managementKey: "demo",
      },
    },
  };
  writeFileSync(
    path.join(userdata, "settings.json"),
    `${JSON.stringify(settings, null, 2)}\n`
  );
};

const writeCodexConfig = (home, llm) => {
  mkdirSync(path.join(home, ".codex"), { recursive: true });
  writeFileSync(
    path.join(home, ".codex", "config.toml"),
    `model_provider = "demo"

[model_providers.demo]
name = "OpenAI"
base_url = "${llm}/v1"
wire_api = "responses"
env_key = "OPENAI_API_KEY"
`
  );
};

export const startDemo = async ({ runDir, t3code, dist, clis }) => {
  const home = path.join(runDir, "home");
  const stateDir = path.join(runDir, "state");
  mkdirSync(home, { recursive: true });
  writeFakeUsage(home, new Date().toISOString().slice(0, 10));

  const llmLog = path.join(runDir, "fake-llm.log");
  const llmProcess = spawnLogged([path.join(SRC, "fake-llm.mjs"), "0"], {
    env: { PATH: process.env.PATH },
    log: llmLog,
  });
  const llm = await waitForLog(
    llmLog,
    llmProcess,
    (text) => LLM_READY.exec(text)?.groups.url,
    LLM_TIMEOUT_MS
  );
  writeSettings(stateDir, llm);
  writeCodexConfig(home, llm);

  // A clean environment: nothing from the caller's shell (provider endpoints, keys, CLI paths)
  // reaches the demo server. Only the demo's CLIs are on PATH, pointed at the fake backend.
  const env = {
    HOME: home,
    PATH: `${clis}:${BIN}:${path.dirname(process.execPath)}:/usr/bin:/bin`,
    LANG: "en_US.UTF-8",
    ANTHROPIC_BASE_URL: llm,
    ANTHROPIC_API_KEY: "sk-ant-demo",
    OPENAI_API_KEY: "sk-demo",
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
    DISABLE_AUTOUPDATER: "1",
  };
  const demoLog = path.join(runDir, "demo-server.log");
  const demo = spawnLogged(
    [
      path.join(SRC, "demo-server.mjs"),
      "--dist",
      dist,
      "--t3code",
      t3code,
      "--state-dir",
      stateDir,
    ],
    { env, cwd: runDir, log: demoLog }
  );
  const ready = await waitForLog(
    demoLog,
    demo,
    (text) => {
      const line = text
        .split("\n")
        .find((entry) => entry.startsWith('{"base"'));
      return line ? JSON.parse(line) : null;
    },
    DEMO_TIMEOUT_MS
  );
  return ready;
};
