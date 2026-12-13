import type { frontend } from "@swapui/db/schema/catalog";

import { UPSTREAM, checkSource } from "./github";
import { parseGithubLink } from "./submission-input";

const raw = (repo: string, sha: string, path: string) =>
  `https://raw.githubusercontent.com/${repo}/${sha}/${path}`;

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

const sourceFor = async (row: FrontendRow) => {
  if (row.patchUrls?.length && row.commitSha) {
    return { commit: row.commitSha, patches: row.patchUrls };
  }
  const link = row.sourceUrl ? parseGithubLink(row.sourceUrl) : null;
  if (!link) {
    return null;
  }
  const { check } = await checkSource(link).catch(() => ({ check: null }));
  if (!check) {
    return null;
  }
  const commit = row.commitSha ?? check.commit;
  const repo = `${link.owner}/${link.repo}`;
  return {
    commit,
    patches:
      check.source === "fork-branch"
        ? [
            `https://github.com/${UPSTREAM}/compare/main...${link.owner}:${link.repo}:${commit}.diff`,
          ]
        : check.patches.map((path) => raw(repo, commit, path)),
  };
};

// Without patches, swapui hands the frontend to the user's agent.
export const planFor = async (row: FrontendRow): Promise<PlanItem> => {
  const source = await sourceFor(row);
  return {
    slug: row.slug,
    title: row.title,
    sourceUrl: row.sourceUrl ?? "",
    testedOn: row.builtFor,
    commit: source?.commit ?? row.commitSha,
    patches: source?.patches ?? [],
  };
};
