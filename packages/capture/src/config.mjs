import { execFileSync } from "node:child_process";
import { homedir } from "node:os";
import path from "node:path";

export const T3CODE_REPO = "pingdotgg/t3code";

const RELEASE_TAG = /^v\d+\.\d+\.\d+$/u;
const NIGHTLY_TAG = /^v\d+\.\d+\.\d+-nightly\.\d+\.\d+$/u;

// Newest first, a nightly right after the release it leads up to. Read once per run, so every
// build of a run sees the same releases.
let tags;
const tagsNewestFirst = () => {
  tags ??= execFileSync(
    "git",
    [
      "-c",
      "versionsort.suffix=-nightly",
      "ls-remote",
      "--tags",
      "--refs",
      "--sort=-version:refname",
      `https://github.com/${T3CODE_REPO}.git`,
    ],
    { encoding: "utf-8" }
  )
    .split("\n")
    .map((line) => line.split("refs/tags/")[1])
    .filter((tag) => RELEASE_TAG.test(tag) || NIGHTLY_TAG.test(tag));
  return tags;
};

export const newestReleaseTag = () => {
  const release = tagsNewestFirst().find((tag) => RELEASE_TAG.test(tag));
  if (!release) {
    throw new Error(`no release tag found on ${T3CODE_REPO}`);
  }
  return release;
};

// The nightlies of the releases after this one, newest first.
export const nightliesAfter = (release) => {
  const newestFirst = tagsNewestFirst();
  return newestFirst
    .slice(0, newestFirst.indexOf(release))
    .filter((tag) => NIGHTLY_TAG.test(tag));
};

export const newerTag = (a, b) => {
  const newestFirst = tagsNewestFirst();
  return newestFirst.indexOf(a) < newestFirst.indexOf(b) ? a : b;
};

export const versionOf = (tag) => tag.slice(1);

export const PACKAGE_DIR = path.resolve(import.meta.dirname, "..");
export const BIN = path.join(PACKAGE_DIR, "node_modules", ".bin");

// Shared between runs: the T3 Code checkout with its dependencies and the stock build.
export const workDir = (explicit) =>
  path.resolve(
    explicit ??
      process.env.SWAPUI_CAPTURE_HOME ??
      path.join(homedir(), ".cache", "swapui-capture")
  );

export const checkoutDir = (work, tag) => path.join(work, `t3code-${tag}`);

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
