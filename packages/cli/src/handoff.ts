import { needsNewerReason, notUpdatedFor } from "./release.ts";
import type { ReleaseMarked } from "./release.ts";

// A stop an agent can finish in the checkout: a diff that doesn't apply, a failing build, or a
// frontend that ships as instructions.
export class UnfinishedError extends Error {
  // Diff files left for the agent, in the order they apply.
  readonly pending: string[];
  constructor(reason: string, pending: string[] = []) {
    super(reason);
    this.name = "UnfinishedError";
    this.pending = pending;
  }
}

// What a frontend may change in T3 Code. Diffs are applied with only these paths, and an agent
// that changes anything else doesn't get its work installed.
const SCOPE_FOLDERS = ["apps/web/", "packages/"];
const SCOPE_FILES = ["pnpm-lock.yaml"];

export const SCOPE_INCLUDES = [
  ...SCOPE_FOLDERS.map((folder) => `--include=${folder}*`),
  ...SCOPE_FILES.map((file) => `--include=${file}`),
];

export const SCOPE_LABEL = "apps/web, packages and pnpm-lock.yaml";

export const isInScope = (file: string) =>
  SCOPE_FILES.includes(file) ||
  SCOPE_FOLDERS.some((folder) => file.startsWith(folder));

const DIFF_HEADER = /^diff --git a\/(?<from>\S+) b\/(?<to>\S+)$/gmu;

export const diffPaths = (text: string) => [
  ...new Set(
    [...text.matchAll(DIFF_HEADER)].flatMap(({ groups }) =>
      [groups?.from, groups?.to].filter((file) => file !== undefined)
    )
  ),
];

const list = (items: string[]) =>
  new Intl.ListFormat("en", { type: "conjunction" }).format(items);

const FILES_SHOWN = 3;

const fileList = (files: string[]) =>
  files.length > FILES_SHOWN + 1
    ? list([
        ...files.slice(0, FILES_SHOWN),
        `${files.length - FILES_SHOWN} more files`,
      ])
    : list(files);

interface Applied {
  title: string;
  paths: string[];
}

interface ApplyFailure {
  item: ReleaseMarked;
  version: string;
  // The diff's files that git named when it failed.
  failedPaths: string[];
  // Whether the diff applies to the release tag on its own.
  appliesAlone: boolean;
  applied: Applied[];
}

const sameFiles = (failedPaths: string[], applied: Applied[]) => {
  const clashing = applied.filter((other) =>
    other.paths.some((file) => failedPaths.includes(file))
  );
  const files = failedPaths.filter((file) =>
    clashing.some((other) => other.paths.includes(file))
  );
  return { clashing, files };
};

// Says why a diff didn't apply: written for another T3 Code, or overlapping a frontend applied before it.
export const applyFailureReason = ({
  item,
  version,
  failedPaths,
  appliesAlone,
  applied,
}: ApplyFailure) => {
  if (appliesAlone && applied.length > 0) {
    const { clashing, files } = sameFiles(failedPaths, applied);
    if (clashing.length === 0) {
      return `${item.title} doesn't apply on top of ${list(applied.map((other) => other.title))}.`;
    }
    const titles = list([item.title, ...clashing.map((other) => other.title)]);
    const verb = clashing.length === 1 ? "both change" : "all change";
    return `${titles} ${verb} ${fileList(files)}, so their diffs conflict.`;
  }
  const needsNewer = needsNewerReason(item, version);
  if (needsNewer) {
    return failedPaths.length > 0
      ? `${needsNewer} Its diff conflicts in ${fileList(failedPaths)}.`
      : needsNewer;
  }
  const where =
    failedPaths.length > 0
      ? `: its diff conflicts in ${fileList(failedPaths)}`
      : "";
  const why = notUpdatedFor(item, version)
    ? " Its author hasn't updated it for this release yet."
    : "";
  return `${item.title} doesn't apply to T3 Code ${version}${where}.${why}`;
};

export const noDiffReason = (titles: string[]) =>
  titles.length === 1
    ? `${titles[0]} ships as instructions, not a diff.`
    : `${list(titles)} ship as instructions, not diffs.`;

export const buildFailureReason = (version: string, titles: string[]) =>
  `T3 Code ${version} doesn't build with ${list(titles)} applied. The errors are above.`;

export const installFailureReason = (titles: string[]) =>
  `T3 Code's dependencies don't install with ${list(titles)} applied. The errors are above.`;
