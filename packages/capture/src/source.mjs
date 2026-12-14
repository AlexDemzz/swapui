// Turns a listing's GitHub link into what to apply on T3 Code:
//   https://github.com/<owner>/<repo>/blob/<ref>/<file>.patch   one patch or diff file
//   https://github.com/<owner>/<repo>/tree/<ref>/<folder>       the .patch/.diff files in that
//                                                               folder or its patches/ folder
//   https://github.com/<owner>/<repo>[/tree/<ref>]              the same at the repository root,
//                                                               else the branch of a T3 Code fork
//   https://github.com/<owner>/<repo>/tree/<ref>/apps/web/...  on a T3 Code fork: that branch
// <ref> may be a branch (slashes included), a tag or a commit.
// Swapui's runner skips this and passes the plan its server validated (readPlan).
import { readFileSync } from "node:fs";

import { T3CODE_REPO } from "./config.mjs";
import { run } from "./processes.mjs";

const PATCH_FILE = /\.(?:patch|diff)$/iu;
const WEB_APP = "apps/web/";
const GITHUB_URL =
  /^https:\/\/github\.com\/(?<owner>[\w.-]+)\/(?<repo>[\w.-]+?)(?:\.git)?(?:\/(?<view>tree|blob)\/(?<rest>.+?))?\/?$/u;
const COMMIT_SHA = /^[0-9a-f]{40}$/u;
const REF_LINE =
  /^(?<sha>[0-9a-f]{40})\trefs\/(?:heads|tags)\/(?<name>.+?)(?:\^\{\})?$/u;
const HEAD_LINE = /^ref: refs\/heads\/(?<name>\S+)\tHEAD$/u;
const REPO = /^[\w.-]+\/[\w.-]+$/u;
const RAW_URL = /^https:\/\/raw\.githubusercontent\.com\/\S+$/u;

export const github = async (path, accept = "application/vnd.github+json") => {
  const headers = { accept, "user-agent": "swapui-capture" };
  if (process.env.GITHUB_TOKEN) {
    headers.authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }
  const response = await fetch(`https://api.github.com${path}`, { headers });
  if (!response.ok) {
    throw new Error(`GitHub API ${response.status} for ${path}`);
  }
  return accept.endsWith("json") ? response.json() : response.text();
};

const remoteRefs = (owner, repo) => {
  const listed = run(
    "git",
    ["ls-remote", "--symref", `https://github.com/${owner}/${repo}`],
    {
      env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
    }
  );
  if (listed.status !== 0) {
    throw new Error(
      `can't read https://github.com/${owner}/${repo} (is it public?)`
    );
  }
  const lines = listed.stdout.split("\n");
  const refs = new Map();
  for (const line of lines) {
    const match = REF_LINE.exec(line)?.groups;
    if (match) {
      refs.set(match.name, match.sha);
    }
  }
  const defaultBranch = lines
    .map((line) => HEAD_LINE.exec(line)?.groups.name)
    .find(Boolean);
  return { refs, defaultBranch };
};

// A leading commit is the ref. Otherwise a ref may contain slashes, so the longest leading part
// of the path that names a branch or a tag is the ref, else the first part.
const splitRef = (rest, refs) => {
  const parts = rest.split("/");
  if (COMMIT_SHA.test(parts[0])) {
    return { ref: parts[0], path: parts.slice(1).join("/") };
  }
  for (let count = parts.length; count > 0; count -= 1) {
    const name = parts.slice(0, count).join("/");
    if (refs.has(name)) {
      return { ref: name, path: parts.slice(count).join("/") };
    }
  }
  return { ref: parts[0], path: parts.slice(1).join("/") };
};

const commitOf = async (owner, repo, ref, refs) => {
  if (COMMIT_SHA.test(ref)) {
    return ref;
  }
  if (refs.has(ref)) {
    return refs.get(ref);
  }
  const commit = await github(
    `/repos/${owner}/${repo}/commits/${encodeURIComponent(ref)}`
  );
  return commit.sha;
};

const encodePath = (path) => path.split("/").map(encodeURIComponent).join("/");

const rawUrl = (owner, repo, sha, path) =>
  `https://raw.githubusercontent.com/${owner}/${repo}/${sha}/${encodePath(path)}`;

const patchFilesIn = async (owner, repo, sha, path) => {
  const list = async (folder) => {
    const entries = await github(
      `/repos/${owner}/${repo}/contents/${encodePath(folder)}?ref=${sha}`
    );
    return Array.isArray(entries) ? entries : [];
  };
  const entries = await list(path);
  const sub = entries.find(
    (entry) => entry.type === "dir" && entry.name === "patches"
  );
  const all = [...entries, ...(sub ? await list(sub.path) : [])];
  return all
    .filter((entry) => entry.type === "file" && PATCH_FILE.test(entry.name))
    .map((entry) => entry.path)
    .toSorted();
};

const isT3CodeFork = async (owner, repo) => {
  const info = await github(`/repos/${owner}/${repo}`);
  const forkOf = info.source?.full_name ?? info.parent?.full_name ?? "";
  return forkOf.toLowerCase() === T3CODE_REPO;
};

// Links name paths percent-encoded; refs and paths are compared and rebuilt decoded.
const decodeRest = (rest) => {
  try {
    const segments = rest.split("/").filter(Boolean).map(decodeURIComponent);
    return segments.some((segment) => segment === "." || segment === "..")
      ? null
      : segments.join("/");
  } catch {
    return null;
  }
};

// Where the fork left T3 Code's main branch: its own commits start there.
const mergeBase = async (owner, repo, commit) => {
  const compare = await github(
    `/repos/${T3CODE_REPO}/compare/main...${owner}:${repo}:${commit}`
  );
  return compare.merge_base_commit.sha;
};

// { kind: "patches", urls } or { kind: "fork", repo: "<owner>/<repo>", commit, base }
export const resolveSource = async (url) => {
  const link = GITHUB_URL.exec(url.trim())?.groups;
  if (!link) {
    throw new Error(`not a GitHub repository, tree or blob link: ${url}`);
  }
  const { owner, repo, view } = link;
  const rest = link.rest === undefined ? undefined : decodeRest(link.rest);
  if (rest === null) {
    throw new Error(`the link has an invalid path: ${url}`);
  }
  const { refs, defaultBranch } = remoteRefs(owner, repo);
  const { ref, path } = rest
    ? splitRef(rest, refs)
    : { ref: defaultBranch, path: "" };
  if (!ref) {
    throw new Error(`can't tell which branch of ${owner}/${repo} to use`);
  }
  const sha = await commitOf(owner, repo, ref, refs);

  if (view === "blob") {
    if (!PATCH_FILE.test(path)) {
      throw new Error(
        `a blob link must point to a .patch or .diff file: ${url}`
      );
    }
    return { kind: "patches", urls: [rawUrl(owner, repo, sha, path)] };
  }
  // A fork's root has T3 Code's own patches/ folder (dependency patches): it's never a patch set.
  // Like swapui's submission check, a link inside a fork's apps/web stands for the whole branch.
  const forkLink = path === "" || `${path}/`.startsWith(WEB_APP);
  if (forkLink && (await isT3CodeFork(owner, repo))) {
    return {
      kind: "fork",
      repo: `${owner}/${repo}`,
      commit: sha,
      base: await mergeBase(owner, repo, sha),
    };
  }
  const files = await patchFilesIn(owner, repo, sha, path);
  if (files.length > 0) {
    return {
      kind: "patches",
      urls: files.map((file) => rawUrl(owner, repo, sha, file)),
    };
  }
  throw new Error(
    "no .patch or .diff file at that link, and it isn't a branch of a T3 Code fork"
  );
};

const parsePlan = (plan) => {
  if (
    plan?.kind === "fork" &&
    REPO.test(plan.repo) &&
    COMMIT_SHA.test(plan.commit) &&
    COMMIT_SHA.test(plan.base)
  ) {
    return {
      kind: "fork",
      repo: plan.repo,
      commit: plan.commit,
      base: plan.base,
    };
  }
  if (
    plan?.kind === "patches" &&
    Array.isArray(plan.urls) &&
    plan.urls.length > 0 &&
    plan.urls.every((url) => typeof url === "string" && RAW_URL.test(url))
  ) {
    return { kind: "patches", urls: plan.urls };
  }
  throw new Error(
    "the capture plan is neither a pinned fork nor a list of raw.githubusercontent.com patch URLs"
  );
};

export const readPlan = (file) => {
  let json = null;
  try {
    json = JSON.parse(readFileSync(file, "utf-8"));
  } catch {
    throw new Error(`can't read the capture plan in ${file}`);
  }
  return parsePlan(json);
};
