import { homedir } from "node:os";
import path from "node:path";

export const T3CODE_VERSION = "0.1.16";
export const T3CODE_TAG = `v${T3CODE_VERSION}`;
export const T3CODE_REPO = "pingdotgg/t3code";

export const PACKAGE_DIR = path.resolve(import.meta.dirname, "..");
export const BIN = path.join(PACKAGE_DIR, "node_modules", ".bin");

// Shared between runs: the T3 Code checkout with its dependencies and the stock build.
export const workDir = (explicit) =>
  path.resolve(
    explicit ??
      process.env.SWAPUI_CAPTURE_HOME ??
      path.join(homedir(), ".cache", "swapui-capture")
  );

export const checkoutDir = (work) => path.join(work, `t3code-${T3CODE_TAG}`);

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
