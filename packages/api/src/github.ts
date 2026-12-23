import type {
  FrontendManifest,
  SubmissionCheck,
  SubmissionSource,
} from "@swapui/db/catalog-values";
import { TRPCError } from "@trpc/server";
import { z } from "zod";

import type { GithubLink } from "./submission-input";
import {
  LINK_A_BRANCH,
  encodePath,
  refIsCommitPrefix,
} from "./submission-input";
import {
  PATCH_FILE,
  describeIssues,
  frontendManifest,
  t3FrontendFiles,
  t3FrontendPatch,
} from "./t3-frontend";

export const UPSTREAM = "pingdotgg/t3code";
const WEB_PREFIX = "apps/web/";
const MAX_REF_SEGMENTS = 4;
const MAX_PATCHES = 5;
// GitHub's compare lists at most this many files: past it, the rest of the change can't be checked.
const MAX_COMPARE_FILES = 300;
// GitHub answers 422 instead of 404 when a ref doesn't exist.
const MISSING_STATUSES = new Set([404, 422]);
// A GitHub call that takes longer fails, so an install falls back to the commit it has.
const GITHUB_TIMEOUT_MS = 5000;
const NOT_A_FRONTEND =
  "This link doesn't hold a T3 Code frontend. Link a branch of your fork of pingdotgg/t3code, a .patch or .diff file, or a folder that contains one. Mods that ship their own installer or background service aren't supported yet.";

const repoSchema = z.object({
  owner: z.object({ id: z.number() }),
  default_branch: z.string(),
  description: z.string().nullable(),
  private: z.boolean(),
  parent: z.object({ full_name: z.string() }).optional(),
  source: z.object({ full_name: z.string() }).optional(),
});

const commitSchema = z.object({ sha: z.string() });

const compareSchema = z.object({
  status: z.string(),
  ahead_by: z.number(),
  merge_base_commit: commitSchema,
  files: z
    .array(
      z.object({
        filename: z.string(),
        previous_filename: z.string().optional(),
      })
    )
    .default([]),
});

const contentsSchema = z.array(
  z.object({
    name: z.string(),
    path: z.string(),
    type: z.enum(["file", "dir", "symlink", "submodule"]),
  })
);

const fail: (message: string) => never = (message) => {
  throw new TRPCError({ code: "BAD_REQUEST", message });
};

export interface GithubAccess {
  /** Sent on every GitHub call and used to dispatch captures. Empty: anonymous reads (60 an hour per IP) and captures stay queued. */
  token: string;
  /** The repository whose capture.yml workflow builds covers and compat.yml checks patches. */
  captureRepo: string;
}

// Starts a workflow of the capture repository on main. Null when GitHub took it, else why not.
export const dispatchWorkflow = async (
  github: GithubAccess,
  workflow: string,
  inputs: Record<string, string>
) => {
  const response = await fetch(
    `https://api.github.com/repos/${github.captureRepo}/actions/workflows/${workflow}/dispatches`,
    {
      method: "POST",
      headers: {
        accept: "application/vnd.github+json",
        authorization: `Bearer ${github.token}`,
        "content-type": "application/json",
        "user-agent": "swapui-capture",
        "x-github-api-version": "2022-11-28",
      },
      body: JSON.stringify({ ref: "main", inputs }),
    }
  );
  if (response.ok) {
    return null;
  }
  return `GitHub answered ${response.status}: ${await response.text()}`;
};

interface Github {
  link: GithubLink;
  token: string;
}

const request = async (url: string, accept: string, token: string) => {
  const headers: Record<string, string> = {
    accept,
    "user-agent": "swapui-checker",
  };
  if (token) {
    headers.authorization = `Bearer ${token}`;
  }
  const response = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(GITHUB_TIMEOUT_MS),
  }).catch(() => null);
  if (response && MISSING_STATUSES.has(response.status)) {
    return null;
  }
  if (!response?.ok) {
    throw new TRPCError({
      code: "SERVICE_UNAVAILABLE",
      message: "GitHub didn't answer. Try again in a minute.",
    });
  }
  return response;
};

const api = async <T extends z.ZodType>(
  token: string,
  path: string,
  schema: T
) => {
  const response = await request(
    `https://api.github.com${path}`,
    "application/vnd.github+json",
    token
  );
  if (!response) {
    return null;
  }
  const parsed = schema.safeParse(await response.json());
  if (!parsed.success) {
    throw new TRPCError({
      code: "BAD_GATEWAY",
      message: "GitHub sent an answer we didn't expect.",
    });
  }
  return parsed.data as z.infer<T>;
};

// Public files only: the token is for the API and never goes to raw.githubusercontent.com.
// At a branch root or in a frontend folder, it sets the listing title and description.
const MANIFEST_FILE = "frontend.json";
// Beside it, a script the capture runs to give the frontend data to show. It never installs.
const DEMO_FILE = "demo.js";

const rawFile = async ({ link }: Github, commit: string, path: string) => {
  const response = await request(
    `https://raw.githubusercontent.com/${link.owner}/${link.repo}/${commit}/${encodePath(path)}`,
    "text/plain",
    ""
  );
  return response ? response.text() : null;
};

const resolveRef = async ({ link, token }: Github, defaultBranch: string) => {
  if (link.view === "repo") {
    const head = await api(
      token,
      `/repos/${link.owner}/${link.repo}/commits/${encodeURIComponent(defaultBranch)}`,
      commitSchema
    );
    return head ? { ref: defaultBranch, commit: head.sha, path: "" } : null;
  }
  const longest = Math.min(
    MAX_REF_SEGMENTS,
    link.view === "blob" ? link.segments.length - 1 : link.segments.length
  );
  const sizes = Array.from({ length: longest }, (_, index) => longest - index);
  const heads = await Promise.all(
    sizes.map((size) =>
      api(
        token,
        `/repos/${link.owner}/${link.repo}/commits/${encodeURIComponent(link.segments.slice(0, size).join("/"))}`,
        commitSchema
      )
    )
  );
  const found = heads.findIndex((head) => head !== null);
  const size = sizes[found];
  const head = heads[found];
  if (found === -1 || !size || !head) {
    return null;
  }
  return {
    ref: link.segments.slice(0, size).join("/"),
    commit: head.sha,
    path: link.segments.slice(size).join("/"),
  };
};

const validateFiles = (files: string[]) => {
  const parsed = t3FrontendFiles.safeParse(files);
  return parsed.success ? parsed.data : fail(describeIssues(parsed.error));
};

const readPatch = async (github: Github, commit: string, path: string) => {
  const text = await rawFile(github, commit, path);
  if (text === null) {
    fail(`${path} couldn't be read.`);
  }
  const parsed = t3FrontendPatch.safeParse(text);
  return parsed.success
    ? parsed.data
    : fail(`${path.split("/").at(-1)}: ${describeIssues(parsed.error)}`);
};

const readManifest = async (
  github: Github,
  commit: string,
  path: string
): Promise<FrontendManifest | null> => {
  const text = await rawFile(github, commit, path);
  if (text === null) {
    return null;
  }
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    fail("frontend.json isn't valid JSON.");
  }
  const parsed = frontendManifest.safeParse(json);
  return parsed.success
    ? parsed.data
    : fail(`frontend.json: ${describeIssues(parsed.error)}`);
};

const folderFrontend = async (github: Github, commit: string, path: string) => {
  const { link, token } = github;
  const list = async (folder: string) =>
    (await api(
      token,
      `/repos/${link.owner}/${link.repo}/contents/${encodePath(folder)}?ref=${commit}`,
      contentsSchema
    )) ?? [];
  const entries = await list(path);
  const patchesFolder = entries.find(
    (entry) => entry.type === "dir" && entry.name === "patches"
  );
  const candidates = [
    ...entries,
    ...(patchesFolder ? await list(patchesFolder.path) : []),
  ];
  // The order every capture and install applies them in.
  const patches = candidates
    .filter((entry) => entry.type === "file" && PATCH_FILE.test(entry.name))
    .map((entry) => entry.path)
    .toSorted();
  if (patches.length === 0) {
    fail(NOT_A_FRONTEND);
  }
  if (patches.length > MAX_PATCHES) {
    fail(
      `That folder holds ${patches.length} patch files. A frontend can have up to ${MAX_PATCHES}: merge some of them.`
    );
  }
  const read = await Promise.all(
    patches.map((patch) => readPatch(github, commit, patch))
  );
  const files = new Set(read.flat());
  const manifestEntry = entries.find(
    (entry) => entry.type === "file" && entry.name === MANIFEST_FILE
  );
  const manifest = manifestEntry
    ? await readManifest(github, commit, manifestEntry.path)
    : null;
  const demo =
    entries.find((entry) => entry.type === "file" && entry.name === DEMO_FILE)
      ?.path ?? null;
  return { patches, files: [...files], manifest, demo };
};

// The fork's own commits: from where it left T3 Code's main branch to the commit captured.
const forkBranchFrontend = async ({ link, token }: Github, commit: string) => {
  const compare = await api(
    token,
    `/repos/${UPSTREAM}/compare/main...${link.owner}:${link.repo}:${commit}`,
    compareSchema
  );
  if (!compare || compare.ahead_by === 0) {
    fail("That branch has no commits on top of T3 Code.");
  }
  if (compare.files.length >= MAX_COMPARE_FILES) {
    fail(
      `That branch changes ${MAX_COMPARE_FILES} files or more, too many for us to check. Send a smaller change.`
    );
  }
  const files = validateFiles(
    compare.files.flatMap((file) =>
      file.previous_filename
        ? [file.previous_filename, file.filename]
        : [file.filename]
    )
  );
  return { files, base: compare.merge_base_commit.sha };
};

interface Found {
  source: SubmissionSource;
  patches: string[];
  files: string[];
  manifest: FrontendManifest | null;
  demo: string | null;
  base: string | null;
}

const findFrontend = async (
  github: Github,
  resolved: { ref: string; commit: string; path: string },
  isFork: boolean
): Promise<Found> => {
  const { commit, path } = resolved;
  if (github.link.view === "blob") {
    if (!PATCH_FILE.test(path)) {
      fail(NOT_A_FRONTEND);
    }
    const files = await readPatch(github, commit, path);
    return {
      source: "patch",
      patches: [path],
      files,
      manifest: null,
      demo: null,
      base: null,
    };
  }
  if (isFork && (path === "" || `${path}/`.startsWith(WEB_PREFIX))) {
    const [branch, manifest] = await Promise.all([
      forkBranchFrontend(github, commit),
      readManifest(github, commit, MANIFEST_FILE),
    ]);
    return {
      source: "fork-branch",
      patches: [],
      manifest,
      demo: branch.files.includes(DEMO_FILE) ? DEMO_FILE : null,
      ...branch,
    };
  }
  return {
    source: "folder",
    base: null,
    ...(await folderFrontend(github, commit, path)),
  };
};

// The commit a branch or tag points to now, in one cheap call.
export const headCommit = async (
  token: string,
  repo: { owner: string; repo: string },
  ref: string
) => {
  const response = await request(
    `https://api.github.com/repos/${repo.owner}/${repo.repo}/commits/${encodeURIComponent(ref)}`,
    "application/vnd.github.sha",
    token
  );
  if (!response) {
    return null;
  }
  const sha = await response.text();
  return sha.trim();
};

// Whether a commit range touched any of these files; an answer GitHub can't give counts as yes.
export const filesChanged = async (
  token: string,
  repo: { owner: string; repo: string },
  range: { from: string; to: string },
  paths: string[]
) => {
  const compare = await api(
    token,
    `/repos/${repo.owner}/${repo.repo}/compare/${range.from}...${range.to}`,
    compareSchema
  );
  // Behind or diverged after a force push: the files list misses what the rewrite undid.
  if (
    !compare ||
    compare.status !== "ahead" ||
    compare.files.length >= MAX_COMPARE_FILES
  ) {
    return true;
  }
  const watched = new Set(paths);
  return compare.files.some(
    (file) =>
      watched.has(file.filename) ||
      (file.previous_filename !== undefined &&
        watched.has(file.previous_filename))
  );
};

export const repoDescription = async (
  token: string,
  owner: string,
  repo: string
) => {
  const found = await api(token, `/repos/${owner}/${repo}`, repoSchema);
  return found?.description?.trim() || null;
};

export const checkSource = async (link: GithubLink, token: string) => {
  const github = { link, token };
  const repo = await api(
    token,
    `/repos/${link.owner}/${link.repo}`,
    repoSchema
  );
  if (!repo || repo.private) {
    fail("That repository doesn't exist or isn't public.");
  }
  const resolved = await resolveRef(github, repo.default_branch);
  if (!resolved) {
    fail("That branch, tag or commit wasn't found in the repository.");
  }
  // A listing follows its ref's head; a commit never moves, so it couldn't follow a release.
  if (refIsCommitPrefix(resolved.ref, resolved.commit)) {
    fail(LINK_A_BRANCH);
  }
  const forkOf = repo.source?.full_name ?? repo.parent?.full_name ?? null;
  const found = await findFrontend(
    github,
    resolved,
    forkOf?.toLowerCase() === UPSTREAM
  );
  const { ref, commit } = resolved;
  // Any link inside a fork's apps/web builds the same branch.
  const path = found.source === "fork-branch" ? "" : resolved.path;

  const check: SubmissionCheck = {
    source: found.source,
    commit,
    base: found.base,
    ownerId: String(repo.owner.id),
    forkOf,
    patches: found.patches,
    files: found.files,
    outsideWeb: found.files.filter(
      (file) => !file.startsWith(WEB_PREFIX) && file !== found.demo
    ),
    manifest: found.manifest,
    demo: found.demo,
    checkedAt: new Date().toISOString(),
  };
  return { check, ref, path };
};

const releaseSchema = z.object({ tag_name: z.string() });

// T3 Code's latest stable release, as GitHub marks it, without the tag's "v". Pre-releases
// (nightlies, previews) are never marked latest.
export const latestUpstreamRelease = async (token: string) => {
  const release = await api(
    token,
    `/repos/${UPSTREAM}/releases/latest`,
    releaseSchema
  );
  return release?.tag_name.replace(/^v/u, "") ?? null;
};
