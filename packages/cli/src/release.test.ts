import assert from "node:assert/strict";
import { test } from "node:test";

import { notUpdatedNote } from "./release.ts";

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
