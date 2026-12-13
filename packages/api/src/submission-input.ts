import { z } from "zod";

export const MAX_IN_REVIEW = 3;

const GITHUB_LINK =
  /^https:\/\/github\.com\/(?<owner>[\w.-]+)\/(?<repo>[\w.-]+?)(?:\.git)?(?:\/(?<view>tree|blob)\/(?<rest>[^?#]+?))?\/?(?:[?#].*)?$/u;

export interface GithubLink {
  owner: string;
  repo: string;
  view: "repo" | "tree" | "blob";
  segments: string[];
}

export const parseGithubLink = (url: string): GithubLink | null => {
  const groups = GITHUB_LINK.exec(url.trim())?.groups;
  if (!(groups?.owner && groups.repo)) {
    return null;
  }
  const view =
    groups.view === "tree" || groups.view === "blob" ? groups.view : "repo";
  const segments = (groups.rest ?? "")
    .split("/")
    .filter(Boolean)
    .map((segment) => decodeURIComponent(segment));
  if (view !== "repo" && segments.length === 0) {
    return null;
  }
  return { owner: groups.owner, repo: groups.repo, view, segments };
};

export const githubLink = z
  .string()
  .trim()
  .min(1, { error: "Paste a link to your frontend on GitHub.", abort: true })
  .refine((value) => parseGithubLink(value) !== null, {
    message:
      "Only GitHub links work: a repository, a branch, a folder or a .patch file.",
  });

export const submitInput = z.object({ url: githubLink });

export type SubmitInput = z.infer<typeof submitInput>;
