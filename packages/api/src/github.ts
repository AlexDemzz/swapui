import type {
  FrontendManifest,
  InstallFiles,
  SubmissionCheck,
  SubmissionSource,
} from "@swapui/db/catalog-values";
import { TRPCError } from "@trpc/server";
import { z } from "zod";

import {
  folderChoices,
  foldersToCopy,
  leftOutOf,
  likelyPatch,
  newestVersions,
  patchChoices,
} from "./install-files";
import type { InstallChoices, PatchChoice } from "./install-files";
import type { GithubLink } from "./submission-input";
import {
  LINK_A_BRANCH,
  NO_PATCH,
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
// GitHub resolves these like branches, but anyone can open a pull request: they aren't the owner's.
// Nor are revisions such as pull/5/head~0: git allows none of ~ ^ : in the name of a branch or a tag.
const FOREIGN_REF = /^(?:refs|pull)\/|[~^:]/iu;
const PLAIN_FILE_MODES = new Set(["100644", "100755"]);
// GitHub's compare lists at most this many files: past it, the rest of the change can't be checked.
const MAX_COMPARE_FILES = 300;
// GitHub answers 422 instead of 404 when a ref doesn't exist.
const MISSING_STATUSES = new Set([404, 422]);
// A GitHub call that takes longer fails, so an install falls back to the commit it has.
const GITHUB_TIMEOUT_MS = 5000;
const NOT_A_FRONTEND =
  "This link doesn't hold a T3 Code frontend. Link a branch of your fork of pingdotgg/t3code, a .patch or .diff file, or a folder that contains one. Mods that ship their own installer or background service aren't supported yet.";

const repoSchema = z.object({
  owner: z.object({ id: z.number(), type: z.string().optional() }),
  default_branch: z.string(),
  description: z.string().nullable(),
  private: z.boolean(),
  parent: z.object({ full_name: z.string() }).optional(),
  source: z.object({ full_name: z.string() }).optional(),
});

const commitSchema = z.object({ sha: z.string() });

const datedCommitSchema = commitSchema.extend({
  commit: z.object({
    committer: z.object({ date: z.iso.datetime() }).nullable(),
  }),
});

const committedAtOf = ({ commit }: z.infer<typeof datedCommitSchema>) =>
  commit.committer?.date ?? null;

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
      datedCommitSchema
    );
    return head
      ? {
          ref: defaultBranch,
          commit: head.sha,
          committedAt: committedAtOf(head),
          path: "",
        }
      : null;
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
        datedCommitSchema
      )
    )
  );
  const found = heads.findIndex((head) => head !== null);
  const size = sizes[found];
  const head = heads[found];
  const ref = link.segments.slice(0, size).join("/");
  if (found === -1 || !size || !head || FOREIGN_REF.test(ref)) {
    return null;
  }
  return {
    ref,
    commit: head.sha,
    committedAt: committedAtOf(head),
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

const listFolder = async (
  { link, token }: Github,
  commit: string,
  folder: string
) =>
  (await api(
    token,
    `/repos/${link.owner}/${link.repo}/contents/${encodePath(folder)}?ref=${commit}`,
    contentsSchema
  )) ?? [];

const patchesIn = (entries: z.infer<typeof contentsSchema>) =>
  entries
    .filter((entry) => entry.type === "file" && PATCH_FILE.test(entry.name))
    .map((entry) => entry.path);

const treeSchema = z.object({
  truncated: z.boolean(),
  tree: z.array(
    z.object({ path: z.string(), mode: z.string(), type: z.string() })
  ),
});

const listTree = async ({ link, token }: Github, commit: string) => {
  const listed = await api(
    token,
    `/repos/${link.owner}/${link.repo}/git/trees/${commit}?recursive=1`,
    treeSchema
  );
  if (!listed || listed.truncated) {
    fail("That repository has too many files for us to check its folders.");
  }
  return listed.tree.filter((entry) => entry.type !== "tree");
};

// Where each copied file ends up in T3 Code. Only plain files are copied, never links.
const copiedFiles = async (
  github: Github,
  commit: string,
  { copy }: InstallFiles
) => {
  if (copy.length === 0) {
    return [];
  }
  const files = await listTree(github, commit);
  return copy.flatMap(({ from, to }) => {
    const entries = files.filter((entry) => entry.path.startsWith(`${from}/`));
    if (entries.length === 0) {
      fail(`Choose a folder to copy that exists in the repository: ${from}.`);
    }
    if (!entries.every((entry) => PLAIN_FILE_MODES.has(entry.mode))) {
      fail(`Keep only plain files in ${from}.`);
    }
    return entries.map((entry) => `${to}${entry.path.slice(from.length)}`);
  });
};

const patchPaths = async (
  github: Github,
  commit: string,
  path: string,
  install: InstallFiles | null
) => {
  if (install && PATCH_FILE.test(install.patches)) {
    return [install.patches];
  }
  if (install) {
    const entries = await listFolder(github, commit, install.patches);
    return patchesIn(entries).toSorted();
  }
  const entries = await listFolder(github, commit, path);
  const patchesFolder = entries.find(
    (entry) => entry.type === "dir" && entry.name === "patches"
  );
  // The order every capture and install applies them in.
  return [
    ...patchesIn(entries),
    ...(patchesFolder
      ? patchesIn(await listFolder(github, commit, patchesFolder.path))
      : []),
  ].toSorted();
};

// chosen is what swapUI already knows of the frontend's files; the author's frontend.json wins.
const folderFrontend = async (
  github: Github,
  commit: string,
  path: string,
  chosen: InstallFiles | null
) => {
  const entries = await listFolder(github, commit, path);
  const fileNamed = (name: string) =>
    entries.find((entry) => entry.type === "file" && entry.name === name)
      ?.path ?? null;
  const manifestPath = fileNamed(MANIFEST_FILE);
  const manifest = manifestPath
    ? await readManifest(github, commit, manifestPath)
    : null;
  const install = manifest?.install ?? chosen;
  const patches = newestVersions(
    await patchPaths(github, commit, path, install)
  );
  if (patches.length === 0) {
    fail(NOT_A_FRONTEND);
  }
  if (patches.length > MAX_PATCHES) {
    fail(
      `That folder holds ${patches.length} patch files. A frontend can have up to ${MAX_PATCHES}: merge some of them.`
    );
  }
  const [read, copied] = await Promise.all([
    Promise.all(patches.map((patch) => readPatch(github, commit, patch))),
    install ? copiedFiles(github, commit, install) : [],
  ]);
  const files = validateFiles([...new Set([...read.flat(), ...copied])]);
  return { patches, files, manifest, demo: fileNamed(DEMO_FILE), install };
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
  install: InstallFiles | null;
}

const findFrontend = async (
  github: Github,
  resolved: { ref: string; commit: string; path: string },
  isFork: boolean,
  chosen: InstallFiles | null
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
      install: null,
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
      install: null,
      manifest,
      demo: branch.files.includes(DEMO_FILE) ? DEMO_FILE : null,
      ...branch,
    };
  }
  return {
    source: "folder",
    base: null,
    ...(await folderFrontend(github, commit, path, chosen)),
  };
};

// The commit a branch or tag points to now, in one cheap call: unlike /commits/<ref>, the list
// leaves out the files the commit changed.
export const headCommit = async (
  token: string,
  repo: { owner: string; repo: string },
  ref: string
) => {
  const commits = await api(
    token,
    `/repos/${repo.owner}/${repo.repo}/commits?sha=${encodeURIComponent(ref)}&per_page=1`,
    z.array(datedCommitSchema)
  );
  const [head] = commits ?? [];
  if (!head) {
    return null;
  }
  const committedAt = committedAtOf(head);
  return {
    sha: head.sha,
    committedAt: committedAt ? new Date(committedAt) : null,
  };
};

// Whether a commit range touched any of these files; an answer GitHub can't give counts as yes.
export const filesChanged = async (
  token: string,
  repo: { owner: string; repo: string },
  range: { from: string; to: string },
  paths: string[],
  folders: string[] = []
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
  const isWatched = (file: string) =>
    watched.has(file) ||
    folders.some((folder) => file.startsWith(`${folder}/`));
  return compare.files.some(
    (file) =>
      isWatched(file.filename) ||
      (file.previous_filename !== undefined &&
        isWatched(file.previous_filename))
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

export const checkSource = async (
  link: GithubLink,
  token: string,
  chosen: InstallFiles | null = null
) => {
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
    forkOf?.toLowerCase() === UPSTREAM,
    chosen
  );
  const { ref, commit, committedAt } = resolved;
  // Any link inside a fork's apps/web builds the same branch.
  const path = found.source === "fork-branch" ? "" : resolved.path;

  const check: SubmissionCheck = {
    source: found.source,
    commit,
    committedAt,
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
    install: found.install,
    checkedAt: new Date().toISOString(),
  };
  return { check, ref, path };
};

// The patches a link's folder installs without being told anything more.
const linkedPatches = (choices: PatchChoice[], path: string) => {
  const folders = new Set([path, path ? `${path}/patches` : "patches"]);
  return choices.filter(({ path: found, kind }) =>
    folders.has(
      kind === "patch" ? found.split("/").slice(0, -1).join("/") : found
    )
  );
};

export interface FoundInstall extends InstallChoices {
  owner: { id: string; isOrganization: boolean };
  // The link already installs a patch: the folders found beside it may not be needed.
  linkHasPatch: boolean;
  manifest: FrontendManifest | null;
}

const isT3CodeFork = (repo: z.infer<typeof repoSchema>) =>
  (repo.source ?? repo.parent)?.full_name.toLowerCase() === UPSTREAM;

const manifestIn = (
  github: Github,
  { commit, path }: { commit: string; path: string },
  files: string[]
) => {
  const file = path ? `${path}/${MANIFEST_FILE}` : MANIFEST_FILE;
  return files.includes(file) ? readManifest(github, commit, file) : null;
};

// The patch to start from, and the folders it needs beside it.
const likelyInstall = async (
  github: Github,
  commit: string,
  patch: PatchChoice,
  files: string[]
): Promise<InstallFiles> => {
  // Every version imports the same files, so the newest release's patch says them all.
  const read = newestVersions(patch.patches).slice(
    0,
    patch.kind === "versions" ? 1 : MAX_PATCHES
  );
  const texts = await Promise.all(
    read.map((file) => rawFile(github, commit, file))
  );
  const found = foldersToCopy(
    texts.filter((text) => text !== null),
    files
  );
  // A folder T3 Code has itself is what the patch imports from, whatever the repository calls its own.
  const stock = await Promise.all(
    found.map(({ to }) =>
      api(
        github.token,
        `/repos/${UPSTREAM}/contents/${encodePath(to)}`,
        z.unknown()
      )
    )
  );
  const copy = found.filter((_, index) => stock[index] === null);
  return { patches: patch.path, copy };
};

// For a repository whose link doesn't say enough: its patches are somewhere else, or need folders
// copied beside them. Null when the link, or its frontend.json, already says it all. picked is
// the patch its author chose among several.
export const findInstall = async (
  link: GithubLink,
  token: string,
  picked?: string
): Promise<FoundInstall | null> => {
  const github = { link, token };
  const repo = await api(
    token,
    `/repos/${link.owner}/${link.repo}`,
    repoSchema
  );
  // A patch, or a fork's branch: checkSource reads those, and says what's wrong with the others.
  if (!repo || repo.private || link.view === "blob" || isT3CodeFork(repo)) {
    return null;
  }
  const resolved = await resolveRef(github, repo.default_branch);
  if (!resolved) {
    return null;
  }
  const { commit, path } = resolved;
  const tree = await listTree(github, commit);
  const files = tree.map((entry) => entry.path);
  const manifest = await manifestIn(github, resolved, files);
  if (manifest?.install) {
    return null;
  }
  const patches = patchChoices(
    path ? files.filter((file) => file.startsWith(`${path}/`)) : files
  );
  // A linked folder may be one this skips, such as dist: checkSource reads it either way.
  if (patches.length === 0 && path) {
    return null;
  }
  if (patches.length === 0) {
    fail(NO_PATCH);
  }
  const linked = linkedPatches(patches, path);
  const patch =
    patches.find((choice) => choice.path === picked) ??
    likelyPatch(linked.length > 0 ? linked : patches);
  const install = patch
    ? await likelyInstall(github, commit, patch, files)
    : null;
  if (!picked && linked.length > 0 && !install?.copy.length) {
    return null;
  }
  return {
    install,
    patches,
    folders: folderChoices(files),
    leftOut: install ? leftOutOf(files, install) : [],
    problem: null,
    owner: {
      id: String(repo.owner.id),
      isOrganization: repo.owner.type === "Organization",
    },
    linkHasPatch: linked.length > 0,
    manifest,
  };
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
