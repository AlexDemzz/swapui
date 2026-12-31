import assert from "node:assert/strict";
import { test } from "node:test";

import { lastBuiltNote, needsNewerReason, notUpdatedNote } from "./release.ts";

const profiles = { title: "Sidebar profiles", brokenOn: "0.1.17" };

test("notes a listing not updated for the installed release", () => {
  assert.match(
    notUpdatedNote(profiles, "0.1.17") ?? "",
    /Not updated for T3 Code 0\.1\.17 yet/u
  );
});

test("says nothing on another release or when the catalog sends no mark", () => {
  assert.equal(notUpdatedNote(profiles, "0.1.16"), null);
  assert.equal(notUpdatedNote({ title: "Nord" }, "0.1.17"), null);
  assert.equal(
    notUpdatedNote({ title: "Nord", brokenOn: null }, "0.1.17"),
    null
  );
});

const NIGHTLY = "0.1.19-nightly.20261231.7058";

test("names the newer T3 Code a listing was last built on", () => {
  const plugins = { title: "Plugins", lastBuiltOn: NIGHTLY };
  assert.equal(
    lastBuiltNote(plugins, "0.1.18"),
    `  Last built on T3 Code ${NIGHTLY}, you have 0.1.18`
  );
  assert.equal(
    needsNewerReason({ title: "Nord", lastBuiltOn: "0.1.18" }, "0.1.17"),
    "Nord needs a newer T3 Code than 0.1.17: its last checked commit was built on 0.1.18."
  );
});

test("never asks for a newer T3 Code when the last build isn't on one", () => {
  for (const [lastBuiltOn, version] of [
    ["0.1.18", "0.1.18"],
    ["0.1.17", "0.1.18"],
    ["0.1.18-nightly.20261222.6627", "0.1.18"],
    [NIGHTLY, NIGHTLY],
    [NIGHTLY, "0.1.19"],
    [null, "0.1.18"],
    [undefined, "0.1.18"],
  ] as const) {
    assert.equal(
      needsNewerReason({ title: "Nord", lastBuiltOn }, version),
      null
    );
  }
});
