import type {
  FrontendArea,
  FrontendKind,
  ReplaceableArea,
  SubmissionCheck,
} from "@swapui/db/catalog-values";
import type { frontend, submission } from "@swapui/db/schema/catalog";

import { UPSTREAM } from "./github";
import { replacesFor } from "./listing-input";
import { isNewerRelease, nightlyRelease, verifiedOn } from "./release-status";
import { encodePath } from "./submission-input";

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

export type CapturePlan =
  | { kind: "fork"; repo: string; commit: string; base: string }
  | { kind: "patches"; urls: string[] };

// Exactly what the submission check validated, so the capture runner never asks GitHub again.
export const capturePlan = ({
  owner,
  repo,
  check,
}: typeof submission.$inferSelect): CapturePlan | null => {
  if (check.source !== "fork-branch") {
    return {
      kind: "patches",
      urls: patchUrlsFor(owner, repo, check, check.commit),
    };
  }
  return check.base
    ? {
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
  /** Diff URLs to apply onto T3 Code, in order. */
  patches: string[];
}

// A listing built on a nightly of a release newer than the one it failed on needs that release:
// the user's T3 Code is behind, not the author's branch, so the CLI only prints what it was tested on.
const brokenOnFor = (row: FrontendRow) => {
  const needs = nightlyRelease(verifiedOn(row) ?? "");
  return needs && row.brokenOn && isNewerRelease(needs, row.brokenOn)
    ? null
    : row.brokenOn;
};

// Without patches, swapui hands the frontend to the user's agent.
// The patches at the listing's commit: the newest one of its source that passed the checks.
export const planFor = (
  row: FrontendRow,
  conflictsWith: string[] = []
): PlanItem => ({
  slug: row.slug,
  title: row.title,
  kind: row.kind,
  area: row.area,
  replaces: replacesFor(row.kind, row.replaces),
  conflictsWith,
  sourceUrl: row.sourceUrl ?? "",
  testedOn: verifiedOn(row),
  brokenOn: brokenOnFor(row),
  commit: row.commitSha,
  patches: row.commitSha ? (row.patchUrls ?? []) : [],
});
