#!/usr/bin/env node
// Generates a listing's cover from its GitHub link alone, or from the plan Swapui validated:
//   node packages/capture/src/cli.mjs (--source <github-url> | --plan <file>) --out <dir> [--work <dir>] [--keep]
// Exit 0: <out>/cover.png and <out>/result.json ({ scene, fullFrame, reskin, region, sceneArea, changedFiles, builtFor },
// plus failedOn and failedReason when it failed on the stable release and was built on a nightly).
// Otherwise a non-zero exit, with the reason on the last line of stderr.
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";

import { PNG } from "pngjs";

import { ensureChrome, openBrowser } from "./browser.mjs";
import {
  checkoutDir,
  t3codeVersion,
  switchToNightly,
  workDir,
} from "./config.mjs";
import {
  changeBox,
  crop,
  dominantColor,
  frameCover,
  movedPopovers,
} from "./crop.mjs";
import { startDemo } from "./environment.mjs";
import { stopAll, stopAllSync } from "./processes.mjs";
import { ensureProviderClis } from "./provider-clis.mjs";
import { sceneDriver } from "./scenes.mjs";
import { readPlan, resolveSource } from "./source.mjs";
import {
  buildListing,
  ensureCheckout,
  ensureStockBuild,
  resetCheckout,
} from "./t3code.mjs";

const USAGE =
  "usage: node packages/capture/src/cli.mjs (--source <github-url> | --plan <file>) --out <dir> [--work <dir>] [--keep]";
// The demo threads read "1h" old: far enough from the 60 minute mark that the time seeding takes
// never turns it into "59m".
const FROZEN_CLOCK_AHEAD_MS = 65 * 60 * 1000;
const INTERRUPTED_EXIT = 130;
const WHITESPACE = /\s+/gu;
const REASON_LENGTH = 600;
// What t3code.mjs reports when the listing itself doesn't work on the release it built on.
const LISTING_FAILURE = /^(?:patch doesn't apply to|build failed on) T3 Code /u;

const step = (message) => console.log(`[capture] ${message}`);

const isAlive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

// One run at a time per work dir: runs share the T3 Code checkout.
const lock = (work) => {
  const dir = path.join(work, "lock");
  mkdirSync(work, { recursive: true });
  try {
    mkdirSync(dir);
  } catch {
    const holder = Number(
      existsSync(path.join(dir, "pid"))
        ? readFileSync(path.join(dir, "pid"), "utf-8")
        : 0
    );
    if (holder > 0 && isAlive(holder)) {
      throw new Error(`another capture (pid ${holder}) is using ${work}`);
    }
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir);
  }
  writeFileSync(path.join(dir, "pid"), String(process.pid));
  return () => rmSync(dir, { recursive: true, force: true });
};

const pointTo = (link, target) => {
  rmSync(link, { force: true });
  symlinkSync(target, link);
};

const readPng = (file) => PNG.sync.read(readFileSync(file));

const readLayout = (dir, scene) =>
  JSON.parse(readFileSync(path.join(dir, `${scene}.json`), "utf-8"));

// Also counts the scenes whose background colour changed: a theme repaints most of them.
const mostChangedScene = (scenes, stockDir, listingDir) => {
  let best = null;
  let recolored = 0;
  for (const scene of scenes) {
    const before = readPng(path.join(stockDir, `${scene}.png`));
    const after = readPng(path.join(listingDir, `${scene}.png`));
    const ignore = movedPopovers(
      before,
      readLayout(stockDir, scene),
      after,
      readLayout(listingDir, scene)
    );
    const change = changeBox(before, after, ignore);
    if (dominantColor(before) !== dominantColor(after)) {
      recolored += 1;
    }
    if (change.box && (!best || change.share > best.share)) {
      best = { scene, after, ...change };
    }
  }
  return { best, recolored: recolored * 2 > scenes.length };
};

const resolve = (values) => {
  if (values.plan) {
    step(`reading the plan in ${values.plan}`);
    return readPlan(values.plan);
  }
  step(`resolving ${values.source}`);
  return resolveSource(values.source);
};

const captureOn = async ({ source, out, work, runDir }, failedOn) => {
  const chrome = ensureChrome(work);
  const clis = ensureProviderClis(work);
  step(`demo CLIs: ${clis.versions.join(", ")}`);
  step(`preparing T3 Code v${t3codeVersion()}`);
  const t3code = await ensureCheckout(work);
  const stock = await ensureStockBuild(t3code, work);
  step("building the listing");
  const listing = path.join(runDir, "listing-dist");
  const { changedFiles } = await buildListing(t3code, source, runDir, listing);

  step("starting the demo environment");
  const current = path.join(runDir, "current-dist");
  pointTo(current, stock);
  const demo = await startDemo({
    runDir,
    t3code,
    dist: current,
    clis: clis.bin,
  });

  const stockDir = path.join(runDir, "captures", "stock");
  const listingDir = path.join(runDir, "captures", "listing");
  const browser = openBrowser(chrome);
  let scenes = null;
  try {
    const driver = sceneDriver(browser.ab);
    driver.start({
      ...demo,
      stableScript: path.join(runDir, "stable-capture.js"),
      frozenAt: Date.now() + FROZEN_CLOCK_AHEAD_MS,
    });
    scenes = driver.createScenes(demo.base);
    const snapshot = driver.snapshotStorage();
    step("capturing stock T3 Code");
    driver.capture(scenes, snapshot, stockDir);
    pointTo(current, listing);
    step("capturing the listing");
    driver.capture(scenes, snapshot, listingDir, stockDir);
  } finally {
    browser.close();
  }

  const { best, recolored } = mostChangedScene(
    Object.keys(scenes),
    stockDir,
    listingDir
  );
  if (!(best || recolored)) {
    throw new Error("nothing visible changed in any demo scene");
  }
  mkdirSync(out, { recursive: true });
  const coverPath = path.join(out, "cover.png");
  const layoutOf = (scene) => readLayout(listingDir, scene);
  // A theme's cover is the whole hero thread. Its biggest change can land in another scene,
  // such as a popover, or the command palette whose dimmed backdrop spans the page.
  const scene = recolored ? "thread" : best.scene;
  const layout = layoutOf(scene);
  let fullFrame = true;
  if (recolored) {
    const after = readPng(path.join(listingDir, "thread.png"));
    crop(
      after,
      { left: 0, top: 0, right: after.width, bottom: after.height },
      coverPath
    );
  } else {
    ({ fullFrame } = frameCover(best, layout, coverPath));
  }
  const result = {
    scene,
    fullFrame,
    // Only a recoloured page suggests a Theme: a change as wide as the page can be a Layout or a
    // sidebar. The author's declared kind wins over this suggestion.
    reskin: recolored,
    changedFiles,
    region: layout.region ?? null,
    sceneArea: scenes[scene].area,
    builtFor: t3codeVersion(),
    ...(failedOn && {
      failedOn: failedOn.release,
      failedReason: failedOn.reason,
    }),
  };
  writeFileSync(
    path.join(out, "result.json"),
    `${JSON.stringify(result, null, 2)}\n`
  );
  step(`cover ready: ${JSON.stringify(result)}`);
};

// A listing that doesn't work on the stable release may be built for the next one, so it gets one
// more run on the newest nightly. When that fails too, only the stable failure says something true
// about the listing.
const capture = async (args) => {
  try {
    await captureOn(args, null);
  } catch (error) {
    if (!LISTING_FAILURE.test(error.message)) {
      throw error;
    }
    const failedOn = {
      release: t3codeVersion(),
      reason: error.message.split(":")[0],
    };
    const nightly = switchToNightly();
    if (!nightly) {
      throw error;
    }
    step(`${failedOn.reason}, trying T3 Code ${nightly}`);
    try {
      await captureOn(args, failedOn);
    } catch (nightlyError) {
      step(`T3 Code ${nightly} failed too: ${nightlyError.message}`);
      throw error;
    }
  }
};

const main = async () => {
  const { values } = parseArgs({
    options: {
      source: { type: "string" },
      plan: { type: "string" },
      out: { type: "string" },
      work: { type: "string" },
      keep: { type: "boolean", default: false },
    },
  });
  if (!values.out || Boolean(values.source) === Boolean(values.plan)) {
    throw new Error(USAGE);
  }
  const work = workDir(values.work);
  const release = lock(work);
  mkdirSync(path.join(work, "runs"), { recursive: true });
  const runDir = mkdtempSync(path.join(work, "runs", "run-"));

  // On an interrupt nothing async can be trusted to finish: stop everything synchronously.
  const interrupt = (signal) => {
    stopAllSync();
    resetCheckout(checkoutDir(work));
    release();
    if (!values.keep) {
      rmSync(runDir, { recursive: true, force: true });
    }
    console.error(`interrupted by ${signal}`);
    process.exit(INTERRUPTED_EXIT);
  };
  process.once("SIGINT", interrupt);
  process.once("SIGTERM", interrupt);
  process.once("exit", stopAllSync);

  try {
    await capture({
      source: await resolve(values),
      out: path.resolve(values.out),
      work,
      runDir,
    });
  } finally {
    await stopAll();
    release();
    if (values.keep) {
      step(`run files kept in ${runDir}`);
    } else {
      rmSync(runDir, { recursive: true, force: true });
    }
  }
};

try {
  await main();
} catch (error) {
  console.error(
    String(error?.message ?? error)
      .replaceAll(WHITESPACE, " ")
      .trim()
      .slice(0, REASON_LENGTH)
  );
  process.exitCode = 1;
}
