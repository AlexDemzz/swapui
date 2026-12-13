// The headless browser: agent-browser driving a pinned Chrome for Testing, so a cover renders
// the same on this machine and on a CI runner. Its daemon runs in a session and socket folder of
// its own, so other agent-browser users on the machine are never touched.
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { BIN } from "./config.mjs";
import { adopt, run, runChecked } from "./processes.mjs";

const CHROME_VERSION = "146.0.7680.80";
const CHROME_BUILDS = {
  "darwin-arm64": {
    platform: "mac-arm64",
    executable:
      "chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
  },
  "darwin-x64": {
    platform: "mac-x64",
    executable:
      "chrome-mac-x64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
  },
  "linux-x64": { platform: "linux64", executable: "chrome-linux64/chrome" },
};

export const ensureChrome = (work) => {
  const build = CHROME_BUILDS[`${process.platform}-${process.arch}`];
  if (!build) {
    throw new Error(
      `no Chrome for Testing build for ${process.platform}-${process.arch}`
    );
  }
  const dir = path.join(work, `chrome-${CHROME_VERSION}`);
  const executable = path.join(dir, build.executable);
  if (existsSync(executable)) {
    return executable;
  }
  const partial = `${dir}.partial`;
  rmSync(partial, { recursive: true, force: true });
  mkdirSync(partial, { recursive: true });
  const zip = path.join(partial, "chrome.zip");
  runChecked("curl", [
    "--fail",
    "--silent",
    "--show-error",
    "--location",
    "--output",
    zip,
    `https://storage.googleapis.com/chrome-for-testing-public/${CHROME_VERSION}/${build.platform}/chrome-${build.platform}.zip`,
  ]);
  // ditto keeps the app bundle's symlinks and signature intact; unzip doesn't on macOS.
  if (process.platform === "darwin") {
    runChecked("ditto", ["-x", "-k", zip, partial]);
  } else {
    runChecked("unzip", ["-q", zip, "-d", partial]);
  }
  rmSync(zip);
  rmSync(dir, { recursive: true, force: true });
  renameSync(partial, dir);
  return executable;
};

export const openBrowser = (executable) => {
  const session = `swapui_capture_${process.pid}`;
  const socketDir = mkdtempSync(path.join(tmpdir(), "swapui-ab-"));
  const env = {
    ...process.env,
    AGENT_BROWSER_SESSION: session,
    AGENT_BROWSER_SOCKET_DIR: socketDir,
    AGENT_BROWSER_EXECUTABLE_PATH: executable,
    AGENT_BROWSER_NO_VERSION_CHECK: "1",
  };
  let adopted = false;
  const ab = (...args) => {
    const result = run(path.join(BIN, "agent-browser"), args, { env });
    if (!adopted) {
      const pidFile = path.join(socketDir, `${session}.pid`);
      if (existsSync(pidFile)) {
        adopt(Number(readFileSync(pidFile, "utf-8").trim()));
        adopted = true;
      }
    }
    return result;
  };
  const close = () => {
    ab("close");
    rmSync(socketDir, { recursive: true, force: true });
  };
  return { ab, close };
};
