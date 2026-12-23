#!/usr/bin/env node
// Generates a listing's cover from its GitHub link alone, or from the plan Swapui validated:
//   node packages/capture/src/cli.mjs (--source <github-url> | --plan <file>) --out <dir> [--demo <file>] [--work <dir>] [--keep]
// Exit 0: <out>/cover.png and <out>/result.json ({ scene, fullFrame, reskin, region, sceneArea, changedFiles, builtFor }).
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
  newestReleaseTag,
  nightliesAfter,
  versionOf,
  workDir,
} from "./config.mjs";
import {
  changeBox,
  crop,
  dominantColor,
  focusIn,
  frameCover,
  movedPopovers,
} from "./crop.mjs";
import { addDemoScript, demoScriptFor } from "./demo-script.mjs";
import { startDemo } from "./environment.mjs";
import { stopAll, stopAllSync } from "./processes.mjs";
import { ensureProviderClis } from "./provider-clis.mjs";
import { sceneDriver } from "./scenes.mjs";
import { readPlan, resolveSource } from "./source.mjs";
import {
  buildListing,
  ensureCheckout,
  ensureStockBuild,
  ListingError,
} from "./t3code.mjs";

const USAGE =
  "usage: node packages/capture/src/cli.mjs (--source <github-url> | --plan <file>) --out <dir> [--demo <file>] [--work <dir>] [--keep]";
// The demo threads read "1h" old: far enough from the 60 minute mark that the time seeding takes
// never turns it into "59m".
const FROZEN_CLOCK_AHEAD_MS = 65 * 60 * 1000;
const INTERRUPTED_EXIT = 130;
const WHITESPACE = /\s+/gu;
const REASON_LENGTH = 600;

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

// A scene showing the demo script's focus goes before any other. Also counts the scenes whose background colour changed: a theme repaints most of them.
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
    const focused = Boolean(
      focusIn({ after, ...change }, readLayout(listingDir, scene))
    );
    const better =
      !best || (focused === best.focused ? change.share > best.share : focused);
    if (change.box && better) {
      best = { scene, after, focused, ...change };
    }
  }
  return { best, recolored: recolored * 2 > scenes.length };
};

const resolve = async (values) => {
  if (values.plan) {
    step(`reading the plan in ${values.plan}`);
    const { source, ...own } = readPlan(values.plan);
    return {
      source,
      demoScript: await demoScriptFor({ ...own, file: values.demo }),
    };
  }
  step(`resolving ${values.source}`);
  const { source, demo } = await resolveSource(values.source);
  return {
    source,
    demoScript: await demoScriptFor({ demo, file: values.demo }),
  };
};

const captureOn = async (tag, { source, demoScript, out, work, runDir }) => {
  const chrome = ensureChrome(work);
  const clis = ensureProviderClis(work);
  step(`demo CLIs: ${clis.versions.join(", ")}`);
  step(`preparing T3 Code ${tag}`);
  const t3code = await ensureCheckout(work, tag);
  const stock = await ensureStockBuild(t3code, work, tag);
  step("building the listing");
  const listing = path.join(runDir, "listing-dist");
  const { changedFiles } = await buildListing({
    dir: t3code,
    tag,
    source,
    runDir,
    dest: listing,
  });

  step("starting the demo environment");
  const current = path.join(runDir, "current-dist");
  pointTo(current, stock);
  const demo = await startDemo({
    runDir,
    t3code,
    dist: current,
    clis: clis.bin,
  });
  if (demoScript) {
    step(`adding the demo script ${demoScript.from}`);
    await addDemoScript({ code: demoScript.code, dist: listing, demo });
  }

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
    builtFor: versionOf(tag),
  };
  writeFileSync(
    path.join(out, "result.json"),
    `${JSON.stringify(result, null, 2)}\n`
  );
  step(`cover ready: ${JSON.stringify(result)}`);
};

// A listing that doesn't work on the newest release may be built for the next one, so it gets one
// more run on the newest nightly. When that fails too, only the release's failure says something
// true about the listing.
const capture = async (args) => {
  const release = newestReleaseTag();
  try {
    await captureOn(release, args);
  } catch (error) {
    const [nightly] = nightliesAfter(release);
    if (!(error instanceof ListingError && nightly)) {
      throw error;
    }
    step(`${error.message}, trying T3 Code ${nightly}`);
    try {
      await captureOn(nightly, args);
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
      demo: { type: "string" },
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
      ...(await resolve(values)),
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
