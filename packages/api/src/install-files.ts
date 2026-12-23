import type { InstallFiles } from "@swapui/db/catalog-values";
import semver from "semver";

import { COPY_TARGETS, MAX_COPIES, PATCH_FILE } from "./t3-frontend";

// What the submit form shows when a link's repository keeps its files in several places: the
// files swapUI found, and the others to choose from.
export interface PatchChoice {
  // A patch, or a folder of patches.
  path: string;
  // versions: one patch per T3 Code version. all: a series that applies in name order.
  kind: "patch" | "versions" | "all";
  // For versions, the newest release first.
  patches: string[];
}

export interface FolderChoice {
  path: string;
  files: number;
}

export interface InstallChoices {
  // Null when the patch has to be chosen: several could be the one.
  install: InstallFiles | null;
  patches: PatchChoice[];
  folders: FolderChoice[];
  // What nothing above installs, such as an install script.
  leftOut: string[];
  // Why what was found can't install, for its author to choose again.
  problem: string | null;
}

const CODE_FILE = /\.(?:[cm]?[jt]sx?|css)$/iu;
// Files nobody expects to be installed, so they aren't listed as left out.
const EXPECTED_OUT =
  /(?:^|\/)(?:\.|readme|license|changelog|contributing|frontend\.json$|demo\.js$)|\.(?:md|png|jpe?g|gif|webp|avif|svg|mp4|mov|webm|patch|diff)$/iu;
const SKIPPED_FOLDER = /(?:^|\/)(?:node_modules|dist|build|\.[^/]+)(?:\/|$)/u;
const ADDED_IMPORT =
  /^\+.*?(?:\bfrom\s*|\bimport\s*\(?\s*)["'](?<path>(?:\.{1,2}|~)\/[^"']+)["']/gmu;
const PATCHED_FILE = /^diff --git a\/\S+ b\/(?<file>\S+)$/mu;
const DIFF_SECTION = /^(?=diff --git )/mu;
const WEB_SOURCE = "apps/web/src";
const MAX_FOLDERS = 40;

const folderOf = (path: string) => path.split("/").slice(0, -1).join("/");
const nameOf = (path: string) => path.split("/").at(-1) ?? "";
const isInside = (path: string, folder: string) =>
  folder === "" || path === folder || path.startsWith(`${folder}/`);

// The names packages/cli/src/assemble.ts reads as a version, so 0.1.17-01-base isn't one here either.
const T3_VERSION = /^v?\d+\.\d+\.\d+(?:-nightly\.\d+\.\d+)?$/iu;

const versionOf = (patch: string) => {
  const name = nameOf(patch).replace(PATCH_FILE, "");
  return T3_VERSION.test(name) ? semver.valid(name) : null;
};

const isVersioned = (patch: string) => versionOf(patch) !== null;

const isRelease = (patch: string) =>
  semver.prerelease(versionOf(patch) ?? "") === null;

// Releases before nightlies, the newest of each first.
export const newestFirst = (patches: string[]) =>
  patches.toSorted(
    (a, b) =>
      Number(isRelease(b)) - Number(isRelease(a)) ||
      semver.rcompare(versionOf(a) ?? "", versionOf(b) ?? "")
  );

const byFolder = (paths: string[]) => {
  const folders = new Map<string, string[]>();
  for (const path of paths) {
    const folder = folderOf(path);
    folders.set(folder, [...(folders.get(folder) ?? []), path]);
  }
  return [...folders];
};

const MAX_PATCHES = 5;
const MAX_RELEASE_PATCHES = 3;

// Patches all named after a T3 Code version, like 0.1.17.patch, are the same frontend for each of
// them, and an install applies one. The newest are kept, releases apart from nightlies: a week of
// nightlies must not push out the patch most people need.
export const newestVersions = (patches: string[]) => {
  if (!patches.every(isVersioned)) {
    return patches;
  }
  const sorted = newestFirst(patches);
  return [
    ...sorted.filter(isRelease).slice(0, MAX_RELEASE_PATCHES),
    ...sorted
      .filter((patch) => !isRelease(patch))
      .slice(0, MAX_PATCHES - MAX_RELEASE_PATCHES),
  ];
};

// Every patch file, or folder of them, the link's repository could install. Each patch of a
// series can also be chosen alone, in case the others are something else.
export const patchChoices = (files: string[]): PatchChoice[] =>
  byFolder(
    files.filter((file) => PATCH_FILE.test(file) && !SKIPPED_FOLDER.test(file))
  ).flatMap(([folder, found]) => {
    const patches = found.toSorted();
    const alone = patches.map((path): PatchChoice => ({
      path,
      kind: "patch",
      patches: [path],
    }));
    if (patches.length === 1 || folder === "") {
      return alone;
    }
    return patches.every(isVersioned)
      ? [{ path: folder, kind: "versions", patches: newestFirst(patches) }]
      : [{ path: folder, kind: "all", patches }, ...alone];
  });

// The one to start from, unless several could be the frontend.
export const likelyPatch = (choices: PatchChoice[]) => {
  const versions = choices.filter((choice) => choice.kind === "versions");
  const series = choices.filter((choice) => choice.kind === "all");
  const candidates = [versions, series, choices].find(
    (some) => some.length > 0
  );
  const elsewhere = choices.some(
    (choice) => !isInside(choice.path, candidates?.[0]?.path ?? "")
  );
  return candidates?.length === 1 && !elsewhere
    ? (candidates[0] ?? null)
    : null;
};

const resolved = (from: string, specifier: string) => {
  const parts = specifier.startsWith("~/")
    ? WEB_SOURCE.split("/")
    : folderOf(from).split("/");
  for (const part of specifier
    .split("/")
    .slice(specifier.startsWith("~/") ? 1 : 0)) {
    if (part === "..") {
      parts.pop();
    } else if (part !== ".") {
      parts.push(part);
    }
  }
  return parts;
};

const depthOf = (specifier: string) =>
  specifier
    .split("/")
    .filter((part) => part !== "." && part !== ".." && part !== "~").length;

const INDEX = /\/index$/u;
const withoutExtension = (file: string) => file.replace(CODE_FILE, "");

// Where the repository keeps the file an import names, up to that file's top folder.
const folderHolding = (code: string[], wanted: string[]) => {
  const suffix = wanted.join("/");
  for (const ending of [suffix, `${suffix}/index`]) {
    // An import of a single file isn't a folder to copy, unless it names the folder itself.
    const found = ending.includes("/")
      ? code.find((file) => file === ending || file.endsWith(`/${ending}`))
      : undefined;
    if (found) {
      return `${found.slice(0, found.length - ending.length)}${wanted[0]}`;
    }
  }
  return null;
};

// A patch that adds `import … from "./bots/Sidebar"` without adding the file needs a bots folder
// there: the repository's folder of that name holding that file is the one to copy.
export const foldersToCopy = (patches: string[], files: string[]) => {
  const sections = patches.flatMap((text) => text.split(DIFF_SECTION));
  const patched = new Set(
    sections.flatMap((section) => {
      const file = withoutExtension(
        PATCHED_FILE.exec(section)?.groups?.file ?? ""
      );
      return [file, file.replace(INDEX, "")];
    })
  );
  const code = files
    .filter((file) => CODE_FILE.test(file) && !SKIPPED_FOLDER.test(file))
    .map(withoutExtension);
  const copies = new Map<string, string>();
  for (const section of sections) {
    const importer = PATCHED_FILE.exec(section)?.groups?.file;
    for (const { groups } of importer ? section.matchAll(ADDED_IMPORT) : []) {
      const specifier = withoutExtension(groups?.path ?? "");
      const target = resolved(importer ?? "", specifier);
      const depth = depthOf(specifier);
      const to = target.slice(0, target.length - depth + 1).join("/");
      const from =
        depth > 0 &&
        COPY_TARGETS.some((place) => to.startsWith(place)) &&
        !patched.has(target.join("/"))
          ? folderHolding(code, target.slice(-depth))
          : null;
      if (from && !copies.has(to)) {
        copies.set(to, from);
      }
    }
  }
  return [...copies].map(([to, from]) => ({ from, to })).slice(0, MAX_COPIES);
};

// Folders with code in them, the ones nearest the root first.
export const folderChoices = (files: string[]): FolderChoice[] => {
  const counts = new Map<string, number>();
  for (const file of files.filter((path) => !SKIPPED_FOLDER.test(path))) {
    const parts = file.split("/").slice(0, -1);
    for (const [index] of parts.entries()) {
      const folder = parts.slice(0, index + 1).join("/");
      counts.set(folder, (counts.get(folder) ?? 0) + 1);
    }
  }
  const withCode = new Set(
    files.filter((file) => CODE_FILE.test(file)).map(folderOf)
  );
  return [...counts]
    .filter(([folder]) => withCode.has(folder))
    .map(([path, count]) => ({ path, files: count }))
    .toSorted(
      (a, b) =>
        a.path.split("/").length - b.path.split("/").length ||
        a.path.localeCompare(b.path)
    )
    .slice(0, MAX_FOLDERS);
};

// Files or top folders that nothing installs. A folder installed in part names what's left in it.
export const leftOutOf = (files: string[], install: InstallFiles) => {
  const installed = [install.patches, ...install.copy.map(({ from }) => from)];
  const left = files.filter(
    (file) =>
      !EXPECTED_OUT.test(file) &&
      !installed.some((path) => isInside(file, path))
  );
  const shown = left.map((file) => {
    const parts = file.split("/");
    const depth = parts.findIndex(
      (_, index) =>
        !installed.some((path) =>
          isInside(path, parts.slice(0, index + 1).join("/"))
        )
    );
    return parts.slice(0, depth + 1).join("/");
  });
  return [...new Set(shown)].toSorted();
};
