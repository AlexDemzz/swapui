import type {
  FrontendArea,
  FrontendKind,
  ReplaceableArea,
  SubmissionCheck,
} from "@swapui/db/catalog-values";
import type { frontend, submission } from "@swapui/db/schema/catalog";

import { UPSTREAM } from "./github";
import { replacesFor } from "./listing-input";
import { verifiedOn } from "./release-status";
import { encodePath, parseGithubLink } from "./submission-input";

const raw = (repo: string, sha: string, path: string) =>
  `https://raw.githubusercontent.com/${repo}/${sha}/${encodePath(path)}`;

// Patches apply in check.patches order, sorted once when the submission was checked. A fork's
// diff starts at its pinned base, the tree the capture diffed from, so it never follows main.
export const patchUrlsFor = (
  owner: string,
  repo: string,
  check: Pick<SubmissionCheck, "source" | "patches" | "base">,
  commit: string
) => {
  if (check.source !== "fork-branch") {
    return check.patches.map((path) => raw(`${owner}/${repo}`, commit, path));
  }
  return check.base
    ? [
        `https://github.com/${UPSTREAM}/compare/${check.base}...${owner}:${repo}:${commit}.diff`,
      ]
    : [];
};

export interface FolderCopy {
  repo: string;
  commit: string;
  from: string;
  to: string;
}

const copiesFor = (
  repo: string,
  { install, commit }: Pick<SubmissionCheck, "install" | "commit">
): FolderCopy[] =>
  (install?.copy ?? []).map(({ from, to }) => ({ repo, commit, from, to }));

// demo is the author's demo script. Without one, the capture looks for Swapui's own under the
// slug: packages/capture/demos/<slug>.js.
export type CapturePlan = { slug: string | null; demo: string | null } & (
  | { kind: "fork"; repo: string; commit: string; base: string }
  | { kind: "patches"; urls: string[]; copies: FolderCopy[] }
);

// Exactly what the submission check validated, so the capture runner never asks GitHub again.
export const capturePlan = ({
  owner,
  repo,
  check,
  updatesSlug,
  slug: chosenSlug,
}: typeof submission.$inferSelect): CapturePlan | null => {
  const demoScript = {
    slug: updatesSlug ?? chosenSlug,
    demo: check.demo ? raw(`${owner}/${repo}`, check.commit, check.demo) : null,
  };
  if (check.source !== "fork-branch") {
    return {
      ...demoScript,
      kind: "patches",
      urls: patchUrlsFor(owner, repo, check, check.commit),
      copies: copiesFor(`${owner}/${repo}`, check),
    };
  }
  return check.base
    ? {
        ...demoScript,
        kind: "fork",
        repo: `${owner}/${repo}`,
        commit: check.commit,
        base: check.base,
      }
    : null;
};

type FrontendRow = typeof frontend.$inferSelect;

export interface PlanItem {
  slug: string;
  title: string;
  kind: FrontendKind;
  area: FrontendArea;
  /** A Layout's areas it takes over, as its author says, for a note to whoever installs it. */
  replaces: ReplaceableArea[] | null;
  /** The other slugs in the same request whose patches don't apply together with this one. */
  conflictsWith: string[];
  sourceUrl: string;
  commit: string | null;
  /** The T3 Code release this commit was built and captured on. */
  testedOn: string | null;
  /** A T3 Code release this commit doesn't apply or build on. */
  brokenOn: string | null;
  /** The T3 Code version its last capture ran on, maybe with an older commit. */
  lastBuiltOn: string | null;
  /** Diff URLs to apply onto T3 Code, in order. */
  patches: string[];
  /** Folders of the author's repository to add to T3 Code. */
  copies: FolderCopy[];
}

const VERSION_PATCH =
  /\/v?\d+\.\d+\.\d+(?:-nightly\.\d+\.\d+)?\.(?:patch|diff)$/iu;

// A plan only swapui 0.6 reads right: older ones leave folders out and apply every version's patch.
export const needsAssembly = ({ copies, patches }: PlanItem) =>
  copies.length > 0 ||
  (patches.length > 1 && patches.every((url) => VERSION_PATCH.test(url)));

// Without patches, swapui hands the frontend to the user's agent.
// The patches at the listing's commit: the newest one of its source that passed the checks.
export const planFor = (
  row: FrontendRow,
  conflictsWith: string[] = []
): PlanItem => {
  const link = parseGithubLink(row.sourceUrl ?? "");
  const check = row.sourceCheck;
  const pinned = check && check.commit === row.commitSha ? check : null;
  return {
    slug: row.slug,
    title: row.title,
    kind: row.kind,
    area: row.area,
    replaces: replacesFor(row.kind, row.replaces),
    conflictsWith,
    sourceUrl: row.sourceUrl ?? "",
    testedOn: verifiedOn(row),
    brokenOn: row.brokenOn,
    lastBuiltOn: row.builtFor,
    commit: row.commitSha,
    patches: row.commitSha ? (row.patchUrls ?? []) : [],
    copies:
      link && pinned ? copiesFor(`${link.owner}/${link.repo}`, pinned) : [],
  };
};
