import type {
  FrontendManifest,
  SubmissionCheck,
  SubmissionSource,
} from "@swapui/db/catalog-values";
import { TRPCError } from "@trpc/server";
import { z } from "zod";

import type { GithubLink } from "./submission-input";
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
// GitHub answers 422 instead of 404 when a ref doesn't exist.
const MISSING_STATUSES = new Set([404, 422]);
const NOT_A_FRONTEND =
  "This link doesn't hold a T3 Code frontend. Link a branch of your fork of pingdotgg/t3code, a .patch or .diff file, or a folder that contains one. Mods that ship their own installer or background service aren't supported yet.";

const repoSchema = z.object({
  default_branch: z.string(),
  description: z.string().nullable(),
  private: z.boolean(),
  parent: z.object({ full_name: z.string() }).optional(),
  source: z.object({ full_name: z.string() }).optional(),
});

const commitSchema = z.object({ sha: z.string() });

const userSchema = z.object({ id: z.number() });

const compareSchema = z.object({
  ahead_by: z.number(),
  files: z.array(z.object({ filename: z.string() })).default([]),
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

const request = async (url: string, accept: string) => {
  const response = await fetch(url, {
    headers: { accept, "user-agent": "swapui-checker" },
  });
  if (MISSING_STATUSES.has(response.status)) {
    return null;
  }
  if (!response.ok) {
    throw new TRPCError({
      code: "SERVICE_UNAVAILABLE",
      message: "GitHub didn't answer. Try again in a minute.",
    });
  }
  return response;
};

const api = async <T extends z.ZodType>(path: string, schema: T) => {
  const response = await request(
    `https://api.github.com${path}`,
    "application/vnd.github+json"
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

const rawFile = async (link: GithubLink, commit: string, path: string) => {
  const response = await request(
    `https://raw.githubusercontent.com/${link.owner}/${link.repo}/${commit}/${path}`,
    "text/plain"
  );
  return response ? response.text() : null;
};

const resolveRef = async (link: GithubLink, defaultBranch: string) => {
  if (link.view === "repo") {
    const head = await api(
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

const readPatch = async (link: GithubLink, commit: string, path: string) => {
  const text = await rawFile(link, commit, path);
  if (text === null) {
    fail(`${path} couldn't be read.`);
  }
  const parsed = t3FrontendPatch.safeParse(text);
  return parsed.success
    ? parsed.data
    : fail(`${path.split("/").at(-1)}: ${describeIssues(parsed.error)}`);
};

const readManifest = async (
  link: GithubLink,
  commit: string,
  path: string
): Promise<FrontendManifest> => {
  const text = (await rawFile(link, commit, path)) ?? "";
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

const folderFrontend = async (
  link: GithubLink,
  commit: string,
  path: string
) => {
  const list = async (folder: string) =>
    (await api(
      `/repos/${link.owner}/${link.repo}/contents/${folder}?ref=${commit}`,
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
  const patches = candidates
    .filter((entry) => entry.type === "file" && PATCH_FILE.test(entry.name))
    .map((entry) => entry.path)
    .slice(0, MAX_PATCHES);
  if (patches.length === 0) {
    fail(NOT_A_FRONTEND);
  }
  const read = await Promise.all(
    patches.map((patch) => readPatch(link, commit, patch))
  );
  const files = new Set(read.flat());
  const manifestEntry = entries.find(
    (entry) => entry.type === "file" && entry.name === "frontend.json"
  );
  const manifest = manifestEntry
    ? await readManifest(link, commit, manifestEntry.path)
    : null;
  return { patches, files: [...files], manifest };
};

const forkBranchFrontend = async (link: GithubLink, ref: string) => {
  const head = `${link.owner}:${link.repo}:${encodeURIComponent(ref)}`;
  const compare = await api(
    `/repos/${UPSTREAM}/compare/main...${head}`,
    compareSchema
  );
  if (!compare || compare.ahead_by === 0) {
    fail("That branch has no commits on top of T3 Code.");
  }
  return validateFiles(compare.files.map((file) => file.filename));
};

interface Found {
  source: SubmissionSource;
  patches: string[];
  files: string[];
  manifest: FrontendManifest | null;
}

const findFrontend = async (
  link: GithubLink,
  resolved: { ref: string; commit: string; path: string },
  isFork: boolean
): Promise<Found> => {
  const { ref, commit, path } = resolved;
  if (link.view === "blob") {
    if (!PATCH_FILE.test(path)) {
      fail(NOT_A_FRONTEND);
    }
    const files = await readPatch(link, commit, path);
    return {
      source: "patch",
      patches: [path],
      files,
      manifest: null,
    };
  }
  if (isFork && (path === "" || path.startsWith(WEB_PREFIX))) {
    const files = await forkBranchFrontend(link, ref);
    return {
      source: "fork-branch",
      patches: [],
      files,
      manifest: null,
    };
  }
  return { source: "folder", ...(await folderFrontend(link, commit, path)) };
};

export const repoDescription = async (owner: string, repo: string) => {
  const found = await api(`/repos/${owner}/${repo}`, repoSchema);
  return found?.description?.trim() || null;
};

export const githubUserId = async (login: string) => {
  const found = await api(`/users/${login}`, userSchema);
  return found ? String(found.id) : null;
};

export const checkSource = async (link: GithubLink) => {
  const repo = await api(`/repos/${link.owner}/${link.repo}`, repoSchema);
  if (!repo || repo.private) {
    fail("That repository doesn't exist or isn't public.");
  }
  const resolved = await resolveRef(link, repo.default_branch);
  if (!resolved) {
    fail("That branch, tag or commit wasn't found in the repository.");
  }
  const forkOf = repo.source?.full_name ?? repo.parent?.full_name ?? null;
  const found = await findFrontend(
    link,
    resolved,
    forkOf?.toLowerCase() === UPSTREAM
  );
  const { ref, commit, path } = resolved;

  const check: SubmissionCheck = {
    source: found.source,
    commit,
    forkOf,
    patches: found.patches,
    files: found.files,
    outsideWeb: found.files.filter((file) => !file.startsWith(WEB_PREFIX)),
    manifest: found.manifest,
    checkedAt: new Date().toISOString(),
  };
  const title =
    found.manifest?.title ||
    repo.description?.trim() ||
    path.split("/").at(-1) ||
    ref;

  return { check, ref, path, title };
};
