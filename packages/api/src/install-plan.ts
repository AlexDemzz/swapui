import type { SubmissionCheck } from "@swapui/db/catalog-values";
import type { frontend } from "@swapui/db/schema/catalog";

import { UPSTREAM, checkSource } from "./github";
import { encodePath, parseGithubLink } from "./submission-input";

const raw = (repo: string, sha: string, path: string) =>
  `https://raw.githubusercontent.com/${repo}/${sha}/${encodePath(path)}`;

export const patchUrlsFor = (
  owner: string,
  repo: string,
  check: Pick<SubmissionCheck, "source" | "patches">,
  commit: string
) =>
  check.source === "fork-branch"
    ? [
        `https://github.com/${UPSTREAM}/compare/main...${owner}:${repo}:${commit}.diff`,
      ]
    : check.patches.map((path) => raw(`${owner}/${repo}`, commit, path));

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
