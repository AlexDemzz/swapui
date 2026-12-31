// The T3 Code release or nightly a listing is built on: one shallow checkout per tag in the work
// dir, its dependencies installed once, the stock build cached, and each listing applied, built
// and rolled back.
import { createHash } from "node:crypto";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";

import {
  addFolder,
  applyPatch,
  checkOutTree,
  fetchFolder,
  patchesFor,
} from "../../cli/src/assemble.ts";
import {
  checkoutDir,
  cleanEnv,
  lowResourceEnv,
  T3CODE_REPO,
  versionOf,
  WORKERS,
} from "./config.mjs";
import { run, runChecked, runOwnedChecked } from "./processes.mjs";

const DEPENDENCY_FILES =
  /(?:^|\/)(?:package\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml)$/u;
const WEB_APP = "apps/web/";
const FORBIDDEN_PREFIXES = ["apps/server/", "apps/desktop/"];
const SOURCE_HEADER =
  /^(?:rename from |copy from |--- )"?(?:a\/)?(?<path>[^\t\n]+)/gmu;
const INSTALL_ARGS = [
  "--",
  `--child-concurrency=${WORKERS}`,
  "--network-concurrency=8",
];

// The listing itself doesn't work on the T3 Code it was built on.
export class ListingError extends Error {
  name = "ListingError";
}

const git = (dir, args) => runChecked("git", args, { cwd: dir });

const lockHash = (dir) =>
  createHash("sha256")
    .update(readFileSync(path.join(dir, "pnpm-lock.yaml")))
    .digest("hex");

const installMarker = (dir) =>
  path.join(dir, "node_modules", ".swapui-capture-installed");

const install = async (dir, { frozen }) => {
  rmSync(installMarker(dir), { force: true });
  await runOwnedChecked(
    "vp",
    [
      "install",
      frozen ? "--frozen-lockfile" : "--no-frozen-lockfile",
      ...INSTALL_ARGS,
    ],
    {
      cwd: dir,
      env: cleanEnv(lowResourceEnv),
    }
  );
  writeFileSync(installMarker(dir), frozen ? lockHash(dir) : "listing");
};

// --3way also stages the patch, so the reset clears the index as well as the files.
export const resetCheckout = (dir) => {
  run("git", ["reset", "--hard", "-q"], { cwd: dir });
  run("git", ["clean", "-fdq"], { cwd: dir });
};

const installed = (dir) =>
  existsSync(installMarker(dir)) &&
  readFileSync(installMarker(dir), "utf-8") === lockHash(dir);

export const ensureClone = (work, tag) => {
  const dir = checkoutDir(work, tag);
  if (!existsSync(path.join(dir, ".git"))) {
    mkdirSync(work, { recursive: true });
    const partial = `${dir}.partial`;
    rmSync(partial, { recursive: true, force: true });
    runChecked("git", [
      "clone",
      "--quiet",
      "--depth=1",
      "--single-branch",
      `--branch=${tag}`,
      `https://github.com/${T3CODE_REPO}.git`,
      partial,
    ]);
    renameSync(partial, dir);
  }
  return dir;
};

export const ensureCheckout = async (work, tag) => {
  const dir = ensureClone(work, tag);
  resetCheckout(dir);
  if (!installed(dir)) {
    await install(dir, { frozen: true });
  }
  return dir;
};

// vp only builds a checkout that has its own exact version, and each T3 Code release pins another
// one: the build uses the checkout's.
const buildWeb = async (dir, dest) => {
  await runOwnedChecked("nice", ["-n", "10", "node_modules/.bin/vp", "build"], {
    cwd: path.join(dir, "apps", "web"),
    env: cleanEnv(lowResourceEnv),
  });
  rmSync(dest, { recursive: true, force: true });
  cpSync(path.join(dir, "apps", "web", "dist"), dest, { recursive: true });
};

export const ensureStockBuild = async (dir, work, tag) => {
  const dest = path.join(work, `stock-${tag}`);
  if (!existsSync(path.join(dest, "index.html"))) {
    resetCheckout(dir);
    const partial = `${dest}.partial`;
    await buildWeb(dir, partial);
    rmSync(dest, { recursive: true, force: true });
    renameSync(partial, dest);
  }
  return dest;
};

export const download = async (url) => {
  const response = await fetch(url, {
    headers: { "user-agent": "swapui-capture" },
  });
  if (!response.ok) {
    throw new Error(`download ${response.status}: ${url}`);
  }
  return response.text();
};

// A fetch starts git's maintenance in the background, which rewrites the list of shallow commits
// and makes a fetch right after it fail ("shallow file has changed"): fetches here leave it off.
const fetchShallow = (dir, remote, ref) =>
  git(dir, ["fetch", "--quiet", "--no-auto-gc", "--depth=1", remote, ref]);

export const fetchBase = (dir, base) => fetchShallow(dir, "origin", base);

export const fetchTag = (dir, tag) =>
  fetchShallow(dir, "origin", `refs/tags/${tag}:refs/tags/${tag}`);

// A fork's own commits, diffed locally from where it left T3 Code's main branch, the way
// packages/cli/src/diffs.ts does: GitHub's diff leaves binary files out, and with both trees
// fetched, a three-way apply can merge them onto the release.
export const forkPatch = ({ repo, commit, base }, dir) => {
  fetchBase(dir, base);
  fetchShallow(dir, `https://github.com/${repo}.git`, commit);
  return git(dir, ["diff-tree", "-p", "-M", "--binary", base, commit]);
};

const patchesOf = async (dir, tag, source) =>
  source.kind === "fork"
    ? [{ name: source.repo, text: forkPatch(source, dir) }]
    : await Promise.all(
        patchesFor(versionOf(tag), source.urls).map(async (url) => ({
          name: url,
          text: await download(url),
        }))
      );

// Every path the patch touches: what git writes, from numstat, and the paths it reads from, which
// numstat leaves out for a rename or a copy.
const touchedPaths = (dir, file) => [
  ...git(dir, ["apply", "--numstat", "-z", file])
    .split("\0")
    .map((entry) =>
      entry.includes("\t") ? entry.split("\t").slice(2).join("\t") : entry
    )
    .filter(Boolean),
  ...readFileSync(file, "utf-8")
    .matchAll(SOURCE_HEADER)
    .map((match) => match.groups.path),
];

// Swapui checks this on submission; it's checked again here, before any submitted code runs.
// The lowercase compare matters on macOS, where frontends install and file names ignore case.
const assertFrontendOnly = (dir, file, name) => {
  const forbidden = touchedPaths(dir, file).find((touched) =>
    FORBIDDEN_PREFIXES.some((prefix) =>
      touched.toLowerCase().startsWith(prefix)
    )
  );
  if (forbidden) {
    throw new Error(
      `a custom frontend can't change the server or the desktop app: ${name} changes ${forbidden}`
    );
  }
};

const must = (result) => {
  if (!result.ok) {
    throw new Error(result.output.trim());
  }
};

const addFolders = (dir, tree, copies) => {
  let assembled = tree;
  for (const copy of copies) {
    must(fetchFolder(dir, copy));
    const added = addFolder(dir, assembled, copy);
    if (!added.ok) {
      throw new ListingError(added.output);
    }
    assembled = added.tree;
  }
  return assembled;
};

// Applies the listing and builds apps/web into dest; the checkout is back to its tag after.
export const buildListing = async ({ dir, tag, source, runDir, dest }) => {
  resetCheckout(dir);
  let dependenciesChanged = false;
  try {
    const patches = await patchesOf(dir, tag, source);
    const stock = git(dir, ["rev-parse", "HEAD^{tree}"]).trim();
    let tree = addFolders(dir, stock, source.copies ?? []);
    for (const [index, patch] of patches.entries()) {
      const file = path.join(runDir, `listing-${index}.patch`);
      writeFileSync(file, patch.text);
      assertFrontendOnly(dir, file, patch.name);
      const applied = applyPatch(dir, tree, patch.text);
      if (!applied.ok) {
        throw new ListingError(
          `patch doesn't apply to T3 Code ${tag}: ${patch.name}`
        );
      }
      ({ tree } = applied);
    }
    must(checkOutTree(dir, tree));
    const changed = git(dir, ["status", "--porcelain", "--untracked-files=all"])
      .split("\n")
      .filter(Boolean)
      .map((line) => line.slice(3).split(" -> ").at(-1));
    if (changed.length === 0) {
      throw new Error("the patch changes nothing");
    }
    if (!changed.some((file) => file.startsWith(WEB_APP))) {
      throw new Error(`the listing doesn't change ${WEB_APP}`);
    }
    dependenciesChanged = changed.some((file) => DEPENDENCY_FILES.test(file));
    if (dependenciesChanged) {
      await install(dir, { frozen: false });
    }
    try {
      await buildWeb(dir, dest);
    } catch (error) {
      throw new ListingError(
        `build failed on T3 Code ${tag}: ${error.message.split("\n").slice(1).join(" ").slice(-400)}`,
        { cause: error }
      );
    }
    return { changedFiles: changed.length };
  } finally {
    resetCheckout(dir);
    if (dependenciesChanged) {
      await install(dir, { frozen: true });
    }
  }
};
