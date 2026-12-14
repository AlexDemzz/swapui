import type { SubmissionCheck } from "@swapui/db/catalog-values";
import type { frontend, submission } from "@swapui/db/schema/catalog";

import { UPSTREAM, checkSource } from "./github";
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
  sourceUrl: string;
  commit: string | null;
  testedOn: string | null;
  /** Diff URLs to apply onto T3 Code, in order. */
  patches: string[];
}

const sourceFor = async (row: FrontendRow, token: string) => {
  if (row.patchUrls?.length && row.commitSha) {
    return { commit: row.commitSha, patches: row.patchUrls };
  }
  const link = row.sourceUrl ? parseGithubLink(row.sourceUrl) : null;
  if (!link) {
    return null;
  }
  const { check } = await checkSource(link, token).catch(() => ({
    check: null,
  }));
  if (!check) {
    return null;
  }
  const commit = row.commitSha ?? check.commit;
  return {
    commit,
    patches: patchUrlsFor(link.owner, link.repo, check, commit),
  };
};

// Without patches, swapui hands the frontend to the user's agent.
export const planFor = async (
  row: FrontendRow,
  token: string
): Promise<PlanItem> => {
  const source = await sourceFor(row, token);
  return {
    slug: row.slug,
    title: row.title,
    sourceUrl: row.sourceUrl ?? "",
    testedOn: row.builtFor,
    commit: source?.commit ?? row.commitSha,
    patches: source?.patches ?? [],
  };
};
