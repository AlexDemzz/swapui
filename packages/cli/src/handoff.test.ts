import assert from "node:assert/strict";
import { test } from "node:test";

import {
  applyFailureReason,
  diffPaths,
  isInScope,
  noDiffReason,
} from "./handoff.ts";

const sidebar = "apps/web/src/components/Sidebar.tsx";
const header = "apps/web/src/components/Header.tsx";
const profiles = { title: "Sidebar profiles", brokenOn: "0.1.17" };

test("reads every file a diff touches, renames included", () => {
  const diff = [
    `diff --git a/${sidebar} b/${sidebar}`,
    "--- a/apps/web/src/components/Sidebar.tsx",
    `diff --git a/apps/web/src/old.css b/apps/web/src/new.css`,
    "similarity index 90%",
  ].join("\n");
  assert.deepEqual(diffPaths(diff), [
    sidebar,
    "apps/web/src/old.css",
    "apps/web/src/new.css",
  ]);
});

test("keeps an agent's changes to what a frontend may change", () => {
  assert.ok(isInScope(sidebar));
  assert.ok(isInScope("packages/contracts/src/index.ts"));
  assert.ok(isInScope("pnpm-lock.yaml"));
  assert.ok(!isInScope("package.json"));
  assert.ok(!isInScope("apps/server/src/main.ts"));
  assert.ok(!isInScope("apps/webhooks/index.ts"));
});

test("blames the release when the diff doesn't apply on its own", () => {
  assert.equal(
    applyFailureReason({
      item: profiles,
      version: "0.1.17",
      failedPaths: [sidebar],
      appliesAlone: false,
      applied: [],
    }),
    `Sidebar profiles doesn't apply to T3 Code 0.1.17: its diff conflicts in ${sidebar}. Its author hasn't updated it for this release yet.`
  );
  assert.equal(
    applyFailureReason({
      item: profiles,
      version: "0.1.16",
      failedPaths: [],
      appliesAlone: false,
      applied: [{ title: "Nord", paths: [sidebar] }],
    }),
    "Sidebar profiles doesn't apply to T3 Code 0.1.16."
  );
});

const plugins = {
  title: "Plugins",
  brokenOn: null,
  lastBuiltOn: "0.1.19-nightly.20261231.7058",
};

test("names the newer T3 Code a listing needs before the files that conflict", () => {
  assert.equal(
    applyFailureReason({
      item: plugins,
      version: "0.1.18",
      failedPaths: [sidebar],
      appliesAlone: false,
      applied: [],
    }),
    `Plugins needs a newer T3 Code than 0.1.18: its last checked commit was built on 0.1.19-nightly.20261231.7058, a test version (nightly). Its diff conflicts in ${sidebar}.`
  );
});

test("a clash with another frontend never asks for a newer T3 Code", () => {
  assert.equal(
    applyFailureReason({
      item: plugins,
      version: "0.1.18",
      failedPaths: [sidebar],
      appliesAlone: true,
      applied: [{ title: "Nord", paths: [sidebar] }],
    }),
    `Plugins and Nord both change ${sidebar}, so their diffs conflict.`
  );
});

test("a diff that fails on the version it was built on or a later one never asks for a newer T3 Code", () => {
  assert.equal(
    applyFailureReason({
      item: { title: "Quiet", lastBuiltOn: "0.1.17" },
      version: "0.1.18",
      failedPaths: [sidebar],
      appliesAlone: false,
      applied: [],
    }),
    `Quiet doesn't apply to T3 Code 0.1.18: its diff conflicts in ${sidebar}.`
  );
});

test("shortens a long list of conflicting files", () => {
  const files = ["a.ts", "b.ts", "c.ts", "d.ts", "e.ts"].map(
    (name) => `apps/web/src/${name}`
  );
  assert.equal(
    applyFailureReason({
      item: { title: "Quiet" },
      version: "0.1.17",
      failedPaths: files,
      appliesAlone: false,
      applied: [],
    }),
    "Quiet doesn't apply to T3 Code 0.1.17: its diff conflicts in apps/web/src/a.ts, apps/web/src/b.ts, apps/web/src/c.ts, and 2 more files."
  );
});

test("names the frontends that change the same files", () => {
  assert.equal(
    applyFailureReason({
      item: profiles,
      version: "0.1.16",
      failedPaths: [sidebar, header],
      appliesAlone: true,
      applied: [
        { title: "Nord", paths: ["apps/web/src/index.css"] },
        { title: "Compact header", paths: [header] },
      ],
    }),
    `Sidebar profiles and Compact header both change ${header}, so their diffs conflict.`
  );
});

test("falls back to the frontends applied before when no file overlaps", () => {
  assert.equal(
    applyFailureReason({
      item: profiles,
      version: "0.1.16",
      failedPaths: [sidebar],
      appliesAlone: true,
      applied: [
        { title: "Nord", paths: ["apps/web/src/index.css"] },
        { title: "Compact header", paths: [header] },
      ],
    }),
    "Sidebar profiles doesn't apply on top of Nord and Compact header."
  );
});

test("says a listing without a diff ships as instructions", () => {
  assert.equal(
    noDiffReason(["Quiet"]),
    "Quiet ships as instructions, not a diff."
  );
  assert.equal(
    noDiffReason(["Quiet", "Nord"]),
    "Quiet and Nord ship as instructions, not diffs."
  );
});
