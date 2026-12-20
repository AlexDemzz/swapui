import assert from "node:assert/strict";
import { test } from "node:test";

import {
  inApplyOrder,
  replacedAreaNotes,
  slotClash,
  takeSlots,
} from "./slots.ts";
import type { Kind, Slotted } from "./slots.ts";

const item = (
  slug: string,
  kind: Kind,
  area = "sidebar",
  replaces: string[] | null = null
): Slotted => ({ slug, title: slug, kind, area, replaces });

const nord = item("nord", "whole-ui", "reskin");
const dracula = item("dracula", "whole-ui", "reskin");
const shell = item("workspace-shell", "layout", "sidebar", ["sidebar"]);
const board = item("board-layout", "layout", "home");
const rail = item("project-rail-sidebar", "component", "sidebar");
const picker = item("recent-models", "component", "model-picker");

test("applies the Theme, then the Layout, then the Components in the order asked", () => {
  const ordered = inApplyOrder([rail, shell, picker, nord]);
  assert.deepEqual(
    ordered.map((entry) => entry.slug),
    ["nord", "workspace-shell", "project-rail-sidebar", "recent-models"]
  );
});

test("a Theme and a Layout install together, but not two of either", () => {
  assert.equal(slotClash([nord, shell, rail, picker]), null);
  assert.equal(
    slotClash([nord, dracula]),
    "Pick one theme: nord and dracula are both themes."
  );
  assert.equal(
    slotClash([shell, rail, board]),
    "Pick one layout: workspace-shell and board-layout are both layouts."
  );
});

test("adding a Layout swaps the installed Layout and keeps the Theme and Components", () => {
  const { kept, swapped } = takeSlots([nord, shell, rail], [board]);
  assert.deepEqual(
    kept.map((entry) => entry.slug),
    ["nord", "project-rail-sidebar"]
  );
  assert.deepEqual(
    swapped.map(({ old, by, name }) => [old.slug, by.slug, name]),
    [["workspace-shell", "board-layout", "layout"]]
  );
});

test("adding a Component swaps nothing", () => {
  const { kept, swapped } = takeSlots([nord, shell], [rail]);
  assert.deepEqual(kept, [nord, shell]);
  assert.deepEqual(swapped, []);
});

test("notes a Component in an area the Layout replaces, only when this install brings either in", () => {
  const plan = [nord, shell, rail, picker];
  const note =
    "workspace-shell replaces the sidebar: project-rail-sidebar may only show in its stock mode.";
  assert.deepEqual(replacedAreaNotes(plan, ["project-rail-sidebar"]), [note]);
  assert.deepEqual(replacedAreaNotes(plan, ["workspace-shell"]), [note]);
  assert.deepEqual(replacedAreaNotes(plan, ["recent-models"]), []);
  assert.deepEqual(replacedAreaNotes([board, rail], ["board-layout"]), []);
});
