import assert from "node:assert/strict";
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { devNull, tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";

import {
  addFolder,
  applyPatch,
  checkOutTree,
  isFolderCopy,
  mergeTranslations,
  patchesFor,
} from "./assemble.ts";
import { run } from "./process.ts";

process.env.GIT_CONFIG_GLOBAL = devNull;

const repo = mkdtempSync(path.join(tmpdir(), "swapui-assemble-"));
after(() => rmSync(repo, { recursive: true, force: true }));

const git = (...args: string[]) => {
  const result = run(
    "git",
    ["-c", "user.name=test", "-c", "user.email=test@example.com", ...args],
    { cwd: repo, quiet: true }
  );
  assert.ok(result.ok, result.output);
  return result.stdout.trim();
};

const APP = "apps/web/src/app.ts";
const TEST = "apps/web/src/app.test.ts";
const EN = "apps/web/src/i18n/translations/en.json";

const commit = (files: Record<string, string>, from?: string) => {
  if (from) {
    git("checkout", "--quiet", from);
  }
  for (const [file, content] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(repo, file)), { recursive: true });
    writeFileSync(path.join(repo, file), content);
  }
  git("add", "--all");
  git("commit", "--quiet", "--allow-empty", "--message=change");
  return git("rev-parse", "HEAD");
};

// T3 Code's own format: one entry per key, plurals over several lines.
const translations = (entries: Record<string, unknown>) =>
  `${JSON.stringify(entries, null, 2)}\n`;

git("init", "--quiet");
const base = commit({
  [APP]: "one\n",
  [TEST]: "stock\n",
  [EN]: translations({ a: "Save", b: ["x", { n: 1 }], c: "Close" }),
});
const frontend = commit({
  [APP]: "one\ntwo\n",
  [TEST]: "frontend\n",
  [EN]: translations({ a: "Save", b: ["x", { n: 1 }], mine: "Mine" }),
});
const patch = `${git("diff", base, frontend)}\n`;

test("a patch whose tests and translations clash with a newer T3 Code still installs", () => {
  const release = commit(
    {
      [TEST]: "released\n",
      [EN]: translations({
        a: "Store",
        b: ["y", { n: 1 }],
        c: "Close",
        d: "New",
      }),
    },
    base
  );
  const applied = applyPatch(repo, release, patch);
  assert.ok(applied.ok);
  const read = (file: string) => git("show", `${applied.tree}:${file}`);
  assert.equal(read(APP), "one\ntwo");
  assert.equal(read(TEST), "released");
  assert.deepEqual(JSON.parse(read(EN)), {
    a: "Store",
    b: ["y", { n: 1 }],
    d: "New",
    mine: "Mine",
  });
});

test("a clash in code, or in one translation both sides changed, stays a clash", () => {
  const code = commit({ [APP]: "changed\n", [TEST]: "released\n" }, base);
  assert.ok(!applyPatch(repo, code, patch).ok);
  const text = commit(
    { [EN]: translations({ a: "Save", b: ["x", { n: 1 }], c: "Dismiss" }) },
    base
  );
  assert.ok(!applyPatch(repo, text, patch).ok);
});

test("a translation clash under other diff prefixes isn't passed over", () => {
  const release = commit(
    {
      [EN]: translations({
        a: "Store",
        b: ["y", { n: 1 }],
        c: "Close",
        d: "New",
      }),
    },
    base
  );
  const prefixed = `${git("diff", "--src-prefix=i/", "--dst-prefix=w/", base, frontend)}\n`;
  assert.ok(!applyPatch(repo, release, prefixed).ok);
});

test("a translation file in another shape isn't merged by key", () => {
  assert.equal(mergeTranslations("{}\n", '{"a":1}\n', "{}\n"), null);
});

test("copies a folder of plain files, and only where nothing is yet", () => {
  const author = commit({ "src/bots/Bots.tsx": "bots\n" }, base);
  const copy = {
    repo: "ada/bots",
    commit: author,
    from: "src/bots",
    to: "apps/web/src/components/bots",
  };
  const added = addFolder(repo, base, copy);
  assert.ok(added.ok);
  assert.equal(git("show", `${added.tree}:${copy.to}/Bots.tsx`), "bots");
  assert.ok(!addFolder(repo, added.tree, copy).ok);
  assert.ok(!addFolder(repo, base, { ...copy, from: "src/missing" }).ok);
  // T3 Code's own files stay, whether the place is a file, a folder or below a file.
  for (const to of [
    APP,
    "apps/web/src",
    `${APP}/bots`,
    "apps/web/SRC/bots",
    "apps/web/src/App.ts",
  ]) {
    assert.ok(!addFolder(repo, base, { ...copy, to }).ok, to);
  }

  git("checkout", "--quiet", base);
  assert.ok(checkOutTree(repo, added.tree).ok);
  assert.equal(git("write-tree"), added.tree);
  assert.equal(git("diff", "--name-only"), "");
  git("reset", "--quiet", "--hard");

  mkdirSync(path.join(repo, "src/links"), { recursive: true });
  symlinkSync("/etc/passwd", path.join(repo, "src/links/a.ts"));
  const linked = commit({}, base);
  assert.ok(
    !addFolder(repo, base, { ...copy, commit: linked, from: "src/links" }).ok
  );
});

test("a plan can only copy into apps/web or packages", () => {
  const copy = {
    repo: "ada/bots",
    commit: "a".repeat(40),
    from: "src/bots",
    to: "apps/web/src/bots",
  };
  assert.ok(isFolderCopy(copy));
  for (const to of [
    "apps/server/src/bots",
    "apps/web/../server/bots",
    "/apps/web/bots",
    "apps/web/",
    "apps/web/.git/hooks",
  ]) {
    assert.ok(!isFolderCopy({ ...copy, to }), to);
  }
});

const url = (name: string) =>
  `https://raw.githubusercontent.com/ada/bots/${"a".repeat(40)}/${name}`;

test("patches named after T3 Code versions are one frontend, each for its version", () => {
  const patches = [
    "0.1.17.patch",
    "0.1.18-nightly.20261219.6491.patch",
    "0.1.18-nightly.20261223.6652.patch",
  ].map(url);
  const pick = (version: string) =>
    patchesFor(version, patches).map((entry) => entry.split("/").at(-1));
  assert.deepEqual(pick("0.1.17"), ["0.1.17.patch"]);
  assert.deepEqual(pick("0.1.18-nightly.20261222.6627"), [
    "0.1.18-nightly.20261219.6491.patch",
  ]);
  assert.deepEqual(pick("0.1.18"), ["0.1.18-nightly.20261223.6652.patch"]);
  assert.deepEqual(pick("0.1.16"), ["0.1.17.patch"]);

  for (const names of [
    ["01-sidebar.patch", "02-composer.patch"],
    ["0.1.17-01-base.patch", "0.1.17-02-bots.patch"],
  ]) {
    const series = names.map(url);
    assert.deepEqual(patchesFor("0.1.17", series), series);
  }
});
