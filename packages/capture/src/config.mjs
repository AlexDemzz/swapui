import { execFileSync } from "node:child_process";
import { homedir } from "node:os";
import path from "node:path";

export const T3CODE_REPO = "pingdotgg/t3code";

const RELEASE_TAG = /^v\d+\.\d+\.\d+$/u;

const byRelease = (a, b) => {
  const [x, y] = [a, b].map((tag) => tag.slice(1).split(".").map(Number));
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
};

// Nightly tags are skipped: listings are built on the newest stable release, read once per run.
const newestReleaseTag = () => {
  const refs = execFileSync(
    "git",
    ["ls-remote", "--tags", "--refs", `https://github.com/${T3CODE_REPO}.git`],
    { encoding: "utf-8" }
  );
  const tags = refs
    .split("\n")
    .map((line) => line.split("refs/tags/")[1])
    .filter((tag) => tag && RELEASE_TAG.test(tag));
  if (tags.length === 0) {
    throw new Error(`no release tag found on ${T3CODE_REPO}`);
  }
  return tags.toSorted(byRelease).at(-1);
};

let releaseTag;
export const t3codeTag = () => {
  releaseTag ??= newestReleaseTag();
  return releaseTag;
};
export const t3codeVersion = () => t3codeTag().slice(1);

export const PACKAGE_DIR = path.resolve(import.meta.dirname, "..");
export const BIN = path.join(PACKAGE_DIR, "node_modules", ".bin");

// Shared between runs: the T3 Code checkout with its dependencies and the stock build.
export const workDir = (explicit) =>
  path.resolve(
    explicit ??
      process.env.SWAPUI_CAPTURE_HOME ??
      path.join(homedir(), ".cache", "swapui-capture")
  );

export const checkoutDir = (work) => path.join(work, `t3code-${t3codeTag()}`);

// Builds and installs stay light enough to run next to other work on the same machine.
export const WORKERS = 2;
export const lowResourceEnv = {
  RAYON_NUM_THREADS: String(WORKERS),
  UV_THREADPOOL_SIZE: String(WORKERS),
};

// Only what a build or install needs: nothing from the caller's shell (VITE_HTTP_URL,
// VITE_WS_URL, provider keys) may reach the T3 Code build or its demo server.
export const cleanEnv = (extra = {}) => ({
  HOME: process.env.HOME ?? homedir(),
  PATH: `${BIN}:${path.dirname(process.execPath)}:/usr/bin:/bin:/usr/sbin:/sbin`,
  LANG: "en_US.UTF-8",
  TMPDIR: process.env.TMPDIR ?? "/tmp",
  ...extra,
});
