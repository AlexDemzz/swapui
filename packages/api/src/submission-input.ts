import type { SubmissionSource } from "@swapui/db/catalog-values";
import { z } from "zod";

import { optionalListingFields } from "./listing-input";

export const MAX_IN_REVIEW = 3;
export const ALREADY_LISTED = "This frontend is already on swapui.";
export const NEEDS_TITLE =
  "Give it a title here, or in a frontend.json next to your change.";
export const NEEDS_DESCRIPTION =
  "Describe what it changes here, or in a frontend.json next to your change.";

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
  .refine((value) => parseGithubLink(value) !== null, {
    message:
      "Only GitHub links work: a repository, a branch, a folder or a .patch file.",
  });

export const submitInput = optionalListingFields.extend({ url: githubLink });

export type SubmitInput = z.infer<typeof submitInput>;
