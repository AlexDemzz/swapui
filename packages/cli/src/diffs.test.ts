import assert from "node:assert/strict";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { devNull, tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { pathToFileURL } from "node:url";

import { forkDiff, forkOf, gitApply, omitsBinaries } from "./diffs.ts";
import { run } from "./process.ts";

// The machine's own git settings, such as signed tags, stay out of the test.
process.env.GIT_CONFIG_GLOBAL = devNull;

const root = mkdtempSync(path.join(tmpdir(), "swapui-diffs-"));
after(() => rmSync(root, { recursive: true, force: true }));

const git = (cwd: string, ...args: string[]) => {
  const result = run(
    "git",
    ["-c", "user.name=test", "-c", "user.email=test@example.com", ...args],
    { cwd, quiet: true }
  );
  assert.ok(result.ok, result.output);
  return result.stdout.trim();
};

const write = (repo: string, file: string, content: string | Buffer) => {
  mkdirSync(path.dirname(path.join(repo, file)), { recursive: true });
  writeFileSync(path.join(repo, file), content);
};

const commit = (repo: string) => {
  git(repo, "add", "--all");
  git(repo, "commit", "--quiet", "--message=change");
  return git(repo, "rev-parse", "HEAD");
};

const APP = "apps/web/src/app.css";
const FONT = "apps/web/src/font.woff2";
const font = Buffer.from([0, 1, 2, 255, 254, 0, 128, 10, 13]);
const lines = (first: string, last: string) =>
  `${[first, ..."abcdefgh", last].join("\n")}\n`;

test("installs a fork with a binary file on a release that moved on, twice in the same checkout", () => {
  const upstream = path.join(root, "upstream");
  mkdirSync(upstream);
  git(upstream, "init", "--quiet");
  write(upstream, APP, lines("stock", "stock"));
  const base = commit(upstream);

  const fork = path.join(root, "fork");
  git(root, "clone", "--quiet", upstream, fork);
  write(fork, APP, lines("forked", "stock"));
  write(fork, FONT, font);
  const head = commit(fork);

  // Next to the fork's change, so its diff needs the three-way merge.
  write(upstream, APP, lines("stock", "released").replace("c\n", "c2\n"));
  commit(upstream);
  git(upstream, "tag", "v1.0.0");
  const checkout = path.join(root, "checkout");
  git(
    root,
    "clone",
    "--quiet",
    "--depth=1",
    "--branch=v1.0.0",
    pathToFileURL(upstream).href,
    checkout
  );

  // What GitHub serves: no binary content, which is what sends the CLI to git.
  assert.ok(omitsBinaries(git(fork, "diff-tree", "-p", base, head)));

  const source = { remote: pathToFileURL(fork).href, base, commit: head };
  for (const attempt of ["fresh", "reused"]) {
    git(checkout, "reset", "--quiet", "--hard", "v1.0.0");
    const diff = forkDiff(checkout, source);
    assert.ok(diff.ok, `${attempt}: ${diff.output}`);
    assert.ok(!omitsBinaries(diff.stdout));
    const applied = gitApply(checkout, diff.stdout, ["--3way"]);
    assert.ok(applied.ok, `${attempt}: ${applied.output}`);
    assert.deepEqual(readFileSync(path.join(checkout, FONT)), font);
    assert.equal(
      readFileSync(path.join(checkout, APP), "utf-8"),
      lines("forked", "released").replace("c\n", "c2\n")
    );
  }
});

test("reads the fork, its base and its commit from the catalog's diff URL", () => {
  const base = "a".repeat(40);
  const head = "b".repeat(40);
  assert.deepEqual(
    forkOf(
      `https://github.com/pingdotgg/t3code/compare/${base}...ada:t3code.dev:${head}.diff`
    ),
    { remote: "https://github.com/ada/t3code.dev.git", base, commit: head }
  );
  assert.equal(
    forkOf(
      `https://raw.githubusercontent.com/ada/frontends/${head}/quiet.patch`
    ),
    null
  );
});
