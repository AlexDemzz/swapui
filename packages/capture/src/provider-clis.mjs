// The Claude Code and Codex CLIs the demo runs. Each capture takes their newest release, as it
// takes the newest T3 Code: a CLI older than a demo model needs makes T3 Code show an
// "Update the … CLI" notice in the cover.
import { existsSync, mkdirSync, renameSync, rmSync } from "node:fs";
import path from "node:path";

import { cleanEnv } from "./config.mjs";
import { runChecked } from "./processes.mjs";

const PACKAGES = ["@anthropic-ai/claude-code", "@openai/codex"];
const BINS = ["claude", "codex"];

const newestVersion = (name) =>
  runChecked("npm", ["view", name, "version"], { env: cleanEnv() }).trim();

// Installed once per set of versions in the work dir; returns the folder holding their bins.
export const ensureProviderClis = (work) => {
  const specs = PACKAGES.map((name) => `${name}@${newestVersion(name)}`);
  const dir = path.join(
    work,
    `provider-clis-${specs.join("-").replaceAll(/[@/]/gu, "_")}`
  );
  const bin = path.join(dir, "node_modules", ".bin");
  if (!BINS.every((name) => existsSync(path.join(bin, name)))) {
    const partial = `${dir}.partial`;
    rmSync(partial, { recursive: true, force: true });
    mkdirSync(partial, { recursive: true });
    runChecked(
      "npm",
      [
        "install",
        "--prefix",
        partial,
        "--no-audit",
        "--no-fund",
        "--no-save",
        ...specs,
      ],
      { env: cleanEnv() }
    );
    rmSync(dir, { recursive: true, force: true });
    renameSync(partial, dir);
  }
  return { bin, versions: specs };
};
