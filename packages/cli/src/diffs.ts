import { SCOPE_INCLUDES } from "./handoff.ts";
import { run } from "./process.ts";

// A fork's diff is pinned to where it left T3 Code: compare/<base>...<owner>:<repo>:<commit>.diff
const FORK_DIFF =
  /^https:\/\/github\.com\/pingdotgg\/t3code\/compare\/(?<base>[0-9a-f]{40})\.\.\.(?<owner>[\w.-]+):(?<repo>[\w.-]+):(?<commit>[0-9a-f]{40})\.diff$/u;

interface Fork {
  remote: string;
  base: string;
  commit: string;
}

export const forkOf = (url: string): Fork | null => {
  const { base, owner, repo, commit } = FORK_DIFF.exec(url)?.groups ?? {};
  return base && owner && repo && commit
    ? { remote: `https://github.com/${owner}/${repo}.git`, base, commit }
    : null;
};

// A fetch starts git's maintenance in the background, which rewrites the list of shallow commits
// and makes a fetch right after it fail ("shallow file has changed"): fetches here leave it off.
export const fetchCommit = (checkout: string, remote: string, commit: string) =>
  run(
    "git",
    ["fetch", "--quiet", "--no-auto-gc", "--depth=1", remote, commit],
    { cwd: checkout, quiet: true }
  );

const OMITTED_BINARY = /^Binary files .+ differ$/mu;

export const omitsBinaries = (diff: string) => OMITTED_BINARY.test(diff);

// The diff GitHub serves leaves binary files out, and git then refuses all of it: this one holds
// them, for a fetch of both trees. diff-tree ignores the user's diff settings (prefixes, colors,
// external tools).
export const forkDiff = (checkout: string, { remote, base, commit }: Fork) => {
  for (const [from, sha] of [
    ["origin", base],
    [remote, commit],
  ] as const) {
    const fetched = fetchCommit(checkout, from, sha);
    if (!fetched.ok) {
      return fetched;
    }
  }
  return run("git", ["diff-tree", "-p", "-M", "--binary", base, commit], {
    cwd: checkout,
    quiet: true,
  });
};

// --index keeps the index in step with the files, which a later --3way apply needs; --cached
// applies to the index alone. git takes the first of these and SCOPE_INCLUDES that matches a file.
type ApplyMode = "--index" | "--3way" | "--cached" | `--exclude=${string}`;

export const gitApply = (
  checkout: string,
  text: string,
  modes: ApplyMode[],
  env: NodeJS.ProcessEnv = {}
) =>
  run(
    "git",
    ["apply", "--whitespace=nowarn", ...modes, ...SCOPE_INCLUDES, "-"],
    { cwd: checkout, quiet: true, input: text, env }
  );
