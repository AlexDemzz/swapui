import type { SubmissionSource } from "@swapui/db/catalog-values";
import { z } from "zod";

import { submissionFields } from "./listing-input";
import { installFiles } from "./t3-frontend";

export const ALREADY_LISTED = "This frontend is already on swapui.";
export const SLUG_TAKEN =
  "Another frontend uses this slug already. Pick another one.";
export const LINK_A_BRANCH =
  "Link a branch, or a file or folder on a branch, so the listing follows T3 Code releases.";

// The submit form offers a prompt that makes the patch beside this one.
export const NO_PATCH =
  "Add a .patch file with all your changes to T3 Code and push it to GitHub, then check again. Your coding agent can make it.";

const GITHUB_LINK =
  /^https:\/\/github\.com\/(?<owner>[\w.-]+)\/(?<repo>[\w.-]+?)(?:\.git)?(?:\/(?<view>tree|blob)\/(?<rest>[^?#]+?))?\/?(?:[?#].*)?$/u;

export interface GithubLink {
  owner: string;
  repo: string;
  view: "repo" | "tree" | "blob";
  segments: string[];
}

const isDotSegment = (segment: string) => segment === "." || segment === "..";

const decodeSegment = (segment: string) => {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
};

export const parseGithubLink = (url: string): GithubLink | null => {
  const groups = GITHUB_LINK.exec(url.trim())?.groups;
  if (!(groups?.owner && groups.repo)) {
    return null;
  }
  const view =
    groups.view === "tree" || groups.view === "blob" ? groups.view : "repo";
  const decoded = (groups.rest ?? "")
    .split("/")
    .filter(Boolean)
    .map(decodeSegment);
  const segments = decoded.filter(
    (segment): segment is string =>
      segment !== null && !segment.includes("/") && !isDotSegment(segment)
  );
  if (
    segments.length !== decoded.length ||
    isDotSegment(groups.owner) ||
    isDotSegment(groups.repo) ||
    (view !== "repo" && segments.length === 0)
  ) {
    return null;
  }
  return {
    owner: groups.owner,
    repo: groups.repo,
    view,
    segments,
  };
};

const FULL_SHA = /^[0-9a-f]{40}$/iu;
// Git and GitHub resolve a commit from as few as 4 hex digits.
const SHA_PREFIX = /^[0-9a-f]{4,40}$/iu;

// A full SHA can only name a commit, so the link text answers before GitHub is asked.
const linkHasFullSha = (link: GithubLink) =>
  link.view !== "repo" && FULL_SHA.test(link.segments[0] ?? "");

// A branch may be named like a short SHA: once resolved, only a ref the commit starts with names it.
export const refIsCommitPrefix = (ref: string, commit: string) =>
  SHA_PREFIX.test(ref) && commit.toLowerCase().startsWith(ref.toLowerCase());

// A submission sent before links had to name a branch: its stored link or resolved ref is a commit.
export const submittedAtCommit = (item: {
  sourceUrl: string;
  ref: string;
  check: { commit: string };
}) => {
  const link = parseGithubLink(item.sourceUrl);
  return (
    Boolean(link && linkHasFullSha(link)) ||
    refIsCommitPrefix(item.ref, item.check.commit)
  );
};

export const encodePath = (path: string) =>
  path.split("/").map(encodeURIComponent).join("/");

interface Source {
  owner: string;
  repo: string;
  ref: string;
  path: string;
  source: SubmissionSource;
}

// One key per frontend: a fork branch whatever path in it was linked, patches whatever ref they
// were sent from. GitHub names ignore case, refs and paths don't.
export const sourceKey = ({ owner, repo, ref, path, source }: Source) => {
  const name = `${owner}/${repo}`.toLowerCase();
  if (source === "fork-branch") {
    return `${name}@${ref}`;
  }
  return path ? `${name}/${path}` : name;
};

export const githubLink = z
  .string()
  .trim()
  .min(1, { error: "Paste a link to your frontend on GitHub.", abort: true })
  .superRefine((value, ctx) => {
    const link = parseGithubLink(value);
    if (!link) {
      ctx.addIssue({
        code: "custom",
        message:
          "Only GitHub links work: a repository, a branch, a folder or a .patch file.",
      });
      return;
    }
    if (linkHasFullSha(link)) {
      ctx.addIssue({ code: "custom", message: LINK_A_BRANCH });
    }
  });

export const linkInput = z.object({ url: githubLink });
// patch is the one the author chose, when the repository has several.
export const inspectInput = linkInput.extend({
  patch: z.string().min(1).optional(),
});
export const submitInput = submissionFields.extend({
  ...linkInput.shape,
  // Only for a repository whose link doesn't say which files make the frontend.
  install: installFiles.nullable(),
});

export type SubmitInput = z.infer<typeof submitInput>;
