// Puts a frontend's files on a T3 Code checkout: the patch for its version, a merge where T3 Code
// moved on, and the folders the author copies in. The CLI, the capture and the conflict check
// (packages/capture) all go through here, so what's checked is what installs.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { fetchCommit, gitApply } from "./diffs.ts";
import { run } from "./process.ts";

const COPY_TARGETS = ["apps/web/", "packages/"];
const COMMIT = /^[0-9a-f]{40}$/u;
const REPO = /^[\w.-]+\/[\w.-]+$/u;
const REGULAR_FILE = /^100(?:644|755) blob /u;

// A folder of the author's repository, at a commit, and where it goes in T3 Code.
export interface FolderCopy {
  repo: string;
  commit: string;
  from: string;
  to: string;
}

const isPlainPath = (value: unknown): value is string =>
  typeof value === "string" &&
  !value.includes("\\") &&
  value
    .split("/")
    .every(
      (part) => part !== "" && part !== "." && part !== ".." && part !== ".git"
    );

export const isFolderCopy = (value: unknown): value is FolderCopy => {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const { repo, commit, from, to } = value as Record<string, unknown>;
  return (
    typeof repo === "string" &&
    REPO.test(repo) &&
    typeof commit === "string" &&
    COMMIT.test(commit) &&
    isPlainPath(from) &&
    isPlainPath(to) &&
    COPY_TARGETS.some((target) => to.startsWith(target))
  );
};

const VERSION_NAME =
  /^v?(?<release>\d+\.\d+\.\d+)(?:-nightly\.(?<nightly>\d+\.\d+))?(?:\.(?:patch|diff))?$/iu;

// Numbers to compare in order; a release comes after its own nightlies.
const versionParts = (name: string) => {
  const { release, nightly } = VERSION_NAME.exec(name)?.groups ?? {};
  return release
    ? [
        ...release.split(".").map(Number),
        nightly ? 0 : 1,
        ...(nightly ?? "0.0").split(".").map(Number),
      ]
    : null;
};

const compareParts = (a: number[], b: number[]) => {
  const at = a.findIndex((part, index) => part !== b[index]);
  return at === -1 ? 0 : (a[at] ?? 0) - (b[at] ?? 0);
};

// Patches that are all named after a T3 Code version, like 0.1.17.patch, are one frontend at
// several versions: only the newest one that isn't newer than this T3 Code applies, or else the
// oldest. Any other patches all apply, in order.
export const patchesFor = (version: string, urls: string[]) => {
  const wanted = versionParts(version);
  const named = urls.map((url) => ({
    url,
    parts: versionParts(decodeURIComponent(url.split("/").at(-1) ?? "")),
  }));
  if (!wanted || named.some(({ parts }) => parts === null)) {
    return urls;
  }
  const oldestFirst = named.toSorted((a, b) =>
    compareParts(a.parts ?? [], b.parts ?? [])
  );
  const chosen =
    oldestFirst.findLast(
      ({ parts }) => compareParts(parts ?? [], wanted) <= 0
    ) ?? oldestFirst[0];
  return chosen ? [chosen.url] : [];
};

const TRANSLATIONS = "apps/web/src/i18n/translations/";
const DIFF_SECTION = /^(?=diff --git )/mu;
const TRANSLATION_FILE =
  /^diff --git a\/(?<file>apps\/web\/src\/i18n\/translations\/\S+\.json) b\/(?<to>\S+)$/mu;
const NAMES_TRANSLATION =
  /^(?:diff |--- |\+\+\+ ).*apps\/web\/src\/i18n\/translations\//mu;
const OLD_BLOB = /^index (?<old>[0-9a-f]+)\.\.(?<new>[0-9a-f]+)/mu;
const NO_BLOB = /^0+$/u;
const ENTRY = /^ {2}(?<key>"(?:[^"\\]|\\.)*"):/u;

// T3 Code's translation files hold one entry per key, each starting on its own line. Null for a
// file in any other shape, which then merges like code.
const entriesOf = (text: string) => {
  const lines = text.split("\n");
  if (lines[0] !== "{" || lines.at(-1) !== "" || lines.at(-2) !== "}") {
    return null;
  }
  const entries = new Map<string, string>();
  let key: string | undefined;
  for (const line of lines.slice(1, -2)) {
    const started = ENTRY.exec(line)?.groups?.key;
    if (started !== undefined && entries.has(started)) {
      return null;
    }
    key = started ?? key;
    if (key === undefined) {
      return null;
    }
    entries.set(
      key,
      started === undefined ? `${entries.get(key)}\n${line}` : line
    );
  }
  for (const [name, entry] of entries) {
    entries.set(name, entry.replace(/,$/u, ""));
  }
  return entries;
};

// Every key the patch adds, changes or removes, on top of the file T3 Code ships now. Null when
// both sides changed the same key in different ways.
export const mergeTranslations = (
  base: string,
  theirs: string,
  ours: string
) => {
  const [before, patched, current] = [base, theirs, ours].map(entriesOf);
  if (!(before && patched && current)) {
    return null;
  }
  for (const key of new Set([...before.keys(), ...patched.keys()])) {
    const [was, wanted, now] = [before, patched, current].map((entries) =>
      entries.get(key)
    );
    if (was === wanted) {
      continue;
    }
    if (now !== was && now !== wanted) {
      return null;
    }
    if (wanted === undefined) {
      current.delete(key);
    } else {
      current.set(key, wanted);
    }
  }
  const merged = `{\n${[...current.values()].join(",\n")}\n}\n`;
  try {
    JSON.parse(merged);
  } catch {
    return null;
  }
  return merged;
};

const withScratchIndex = <T>(action: (env: NodeJS.ProcessEnv) => T) => {
  const dir = mkdtempSync(path.join(tmpdir(), "swapui-index-"));
  try {
    return action({ GIT_INDEX_FILE: path.join(dir, "index") });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

const git = (
  checkout: string,
  args: string[],
  env: NodeJS.ProcessEnv = {},
  input?: string
) => run("git", args, { cwd: checkout, quiet: true, env, input });

const EMPTY_TRANSLATIONS = "{\n}\n";

// The translation file as the patch leaves it, on the version the patch was written for.
const patchedTranslation = (
  checkout: string,
  text: string,
  file: string,
  blob: string | null
) =>
  withScratchIndex((env) => {
    const ready =
      blob === null
        ? git(checkout, ["read-tree", "--empty"], env)
        : git(
            checkout,
            ["update-index", "--add", "--cacheinfo", `100644,${blob},${file}`],
            env
          );
    const applied =
      ready.ok &&
      git(
        checkout,
        ["apply", "--cached", "--whitespace=nowarn", `--include=${file}`, "-"],
        env,
        text
      ).ok;
    const shown = applied ? git(checkout, ["show", `:${file}`], env) : null;
    return shown?.ok ? shown.stdout : null;
  });

const mergeTranslationFile = (
  checkout: string,
  env: NodeJS.ProcessEnv,
  text: string,
  { file, old }: { file: string; old: string }
) => {
  const added = NO_BLOB.test(old);
  const blob = added
    ? null
    : git(checkout, ["rev-parse", "--verify", "--quiet", `${old}^{blob}`]);
  if (blob && !blob.ok) {
    return false;
  }
  const sha = blob?.stdout.trim() ?? null;
  const base = sha ? git(checkout, ["cat-file", "blob", sha]).stdout : null;
  const theirs = patchedTranslation(checkout, text, file, sha);
  const ours = git(checkout, ["show", `:${file}`], env);
  if (theirs === null || (!ours.ok && !added)) {
    return false;
  }
  const merged = ours.ok
    ? mergeTranslations(base ?? EMPTY_TRANSLATIONS, theirs, ours.stdout)
    : theirs;
  if (merged === null) {
    return false;
  }
  const stored = git(checkout, ["hash-object", "-w", "--stdin"], {}, merged);
  return (
    stored.ok &&
    git(
      checkout,
      [
        "update-index",
        "--add",
        "--cacheinfo",
        `100644,${stored.stdout.trim()},${file}`,
      ],
      env
    ).ok
  );
};

// What a three-way merge of the whole patch trips on without the frontend being at stake: tests,
// which no build reads, are left out, and translations merge by key. Everything else must merge.
const mergeInParts = (
  checkout: string,
  env: NodeJS.ProcessEnv,
  text: string
) => {
  const code = gitApply(
    checkout,
    text,
    [
      "--cached",
      "--3way",
      "--exclude=*.test.ts",
      "--exclude=*.test.tsx",
      `--exclude=${TRANSLATIONS}*.json`,
    ],
    env
  );
  return (
    code.ok &&
    text.split(DIFF_SECTION).every((section) => {
      const { file, to } = TRANSLATION_FILE.exec(section)?.groups ?? {};
      if (!file) {
        // Left out above, so a header this can't read must not pass for merged.
        return !NAMES_TRANSLATION.test(section);
      }
      const { old, new: patched = "0" } = OLD_BLOB.exec(section)?.groups ?? {};
      const inPlace = file === to && !NO_BLOB.test(patched);
      return (
        inPlace &&
        old !== undefined &&
        mergeTranslationFile(checkout, env, text, { file, old })
      );
    })
  );
};

type Assembled = { ok: true; tree: string } | { ok: false; output: string };

const treeIn = (checkout: string, env: NodeJS.ProcessEnv): Assembled => {
  const written = git(checkout, ["write-tree"], env);
  return written.ok
    ? { ok: true, tree: written.stdout.trim() }
    : { ok: false, output: written.output };
};

// The tree with the patch on it: as is, else merged three ways, else merged in parts. The
// checkout's own files and index stay as they are. beforeMerge fetches what a merge needs.
export const applyPatch = (
  checkout: string,
  tree: string,
  text: string,
  beforeMerge?: () => void
): Assembled =>
  withScratchIndex((env) => {
    const start = () => git(checkout, ["read-tree", tree], env);
    const ready = start();
    if (!ready.ok) {
      return { ok: false, output: ready.output };
    }
    if (gitApply(checkout, text, ["--cached"], env).ok) {
      return treeIn(checkout, env);
    }
    beforeMerge?.();
    const merged = gitApply(checkout, text, ["--cached", "--3way"], env);
    if (merged.ok) {
      return treeIn(checkout, env);
    }
    return start().ok && mergeInParts(checkout, env, text)
      ? treeIn(checkout, env)
      : { ok: false, output: merged.output };
  });

export const fetchFolder = (checkout: string, { repo, commit }: FolderCopy) =>
  fetchCommit(checkout, `https://github.com/${repo}.git`, commit);

// Whether the folder can go there: T3 Code and the frontends before it have nothing at that path,
// and only folders above it. Case is ignored like on macOS, where Components/ is components/.
const isFree = (checkout: string, tree: string, to: string) => {
  const taken = new Map(
    git(checkout, ["ls-tree", "-r", "-t", "-z", tree])
      .stdout.split("\0")
      .filter(Boolean)
      .map((entry) => {
        const [info = "", name = ""] = entry.split("\t");
        const place = info.startsWith("040000 ") ? name : null;
        return [name.toLowerCase(), place] as const;
      })
  );
  const parts = to.split("/");
  return (
    !taken.has(to.toLowerCase()) &&
    parts.slice(0, -1).every((_, index) => {
      const parent = parts.slice(0, index + 1).join("/");
      const known = parent.toLowerCase();
      return !taken.has(known) || taken.get(known) === parent;
    })
  );
};

// The tree with the folder added, once fetchFolder has its commit. It only adds: a place T3 Code
// or another frontend already has files in is refused.
export const addFolder = (
  checkout: string,
  tree: string,
  { commit, from, to }: FolderCopy
): Assembled => {
  const folder = `${commit}:${from}`;
  const files = git(checkout, ["ls-tree", "-r", folder]);
  const entries = files.stdout.split("\n").filter(Boolean);
  if (
    !files.ok ||
    entries.length === 0 ||
    !entries.every((entry) => REGULAR_FILE.test(entry))
  ) {
    return { ok: false, output: `${from} isn't a folder of plain files.` };
  }
  const taken = {
    ok: false,
    output: `${to} already has files in it.`,
  } as const;
  if (!isFree(checkout, tree, to)) {
    return taken;
  }
  return withScratchIndex((env) => {
    const added =
      git(checkout, ["read-tree", tree], env).ok &&
      git(checkout, ["read-tree", `--prefix=${to}/`, folder], env).ok;
    return added ? treeIn(checkout, env) : taken;
  });
};

// Writes the assembled tree to the checkout's files and index, on top of its release tag.
export const checkOutTree = (checkout: string, tree: string) =>
  git(checkout, ["read-tree", "--reset", "-u", tree]);
