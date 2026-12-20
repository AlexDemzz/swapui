import type { Database } from "@swapui/db";
import { frontend, frontendConflict } from "@swapui/db/schema/catalog";
import { beforeEach, expect, test } from "vitest";

import { compatReport, storeCompat } from "./compat";
import type { CompatReport } from "./compat";
import { migratedDb } from "./test-db";

const MINUTE_MS = 60_000;
const RELEASE = "1.4.0";

let db: Database;

const ago = (minutes: number) =>
  new Date(Date.now() - minutes * MINUTE_MS).toISOString();

const addListings = (slugs: string[]) =>
  db.insert(frontend).values(
    slugs.map((slug) => ({
      slug,
      title: slug,
      description: slug,
      kind: "component" as const,
      area: "sidebar" as const,
      scope: "web-only" as const,
      authorHandle: "someone",
      addedAt: new Date(0),
    }))
  );

const addConflicts = (
  rows: { a: string; b: string; t3Version?: string; checkedAt: string }[]
) =>
  db.insert(frontendConflict).values(
    rows.map((row) => ({
      a: row.a,
      b: row.b,
      t3Version: row.t3Version ?? RELEASE,
      checkedAt: new Date(row.checkedAt),
    }))
  );

const stored = async () => {
  const rows = await db.select().from(frontendConflict);
  return rows.map((row) => `${row.a}+${row.b}@${row.t3Version}`).toSorted();
};

const report = (fields: Partial<CompatReport>): CompatReport => ({
  t3Version: RELEASE,
  checkedAt: ago(0),
  only: null,
  tested: 0,
  broken: [],
  unreachable: [],
  conflicts: [],
  ...fields,
});

beforeEach(async () => {
  db = await migratedDb();
  await addListings(["alpha", "bravo", "charlie", "delta"]);
});

test("a run --only one listing replaces that listing's conflicts and keeps the others", async () => {
  await addConflicts([
    { a: "alpha", b: "bravo", checkedAt: ago(60) },
    { a: "bravo", b: "charlie", checkedAt: ago(60) },
    { a: "charlie", b: "delta", checkedAt: ago(60) },
  ]);

  const result = await storeCompat(
    db,
    report({
      only: "bravo",
      tested: 3,
      conflicts: [{ a: "bravo", b: "delta" }],
    })
  );

  expect(result).toEqual({ stored: 1 });
  expect(await stored()).toEqual([
    `bravo+delta@${RELEASE}`,
    `charlie+delta@${RELEASE}`,
  ]);
});

test("a full sweep replaces every conflict", async () => {
  await addConflicts([
    { a: "alpha", b: "bravo", checkedAt: ago(60) },
    { a: "charlie", b: "delta", checkedAt: ago(60) },
  ]);

  await storeCompat(
    db,
    report({ tested: 6, conflicts: [{ a: "alpha", b: "delta" }] })
  );

  expect(await stored()).toEqual([`alpha+delta@${RELEASE}`]);
});

test("conflicts checked on another release are dropped, even ones the run didn't test", async () => {
  await addConflicts([
    { a: "alpha", b: "bravo", t3Version: "1.3.2", checkedAt: ago(60) },
    { a: "charlie", b: "delta", t3Version: "1.3.2", checkedAt: ago(60) },
  ]);

  await storeCompat(
    db,
    report({ only: "alpha", conflicts: [{ a: "alpha", b: "charlie" }] })
  );

  expect(await stored()).toEqual([`alpha+charlie@${RELEASE}`]);
});

test("a result for an older release than the one Swapui targets is refused and changes nothing", async () => {
  await addConflicts([
    { a: "alpha", b: "bravo", t3Version: "1.10.0", checkedAt: ago(60) },
  ]);
  await storeCompat(
    db,
    report({
      t3Version: "1.10.0",
      checkedAt: ago(60),
      conflicts: [{ a: "alpha", b: "bravo" }],
    })
  );

  const result = await storeCompat(db, report({ t3Version: "1.9.9" }));

  expect(result).toMatchObject({ reason: "older-release" });
  expect(await stored()).toEqual(["alpha+bravo@1.10.0"]);
});

test("a late report from the previous release is refused even when the new one has no conflicts", async () => {
  await addConflicts([{ a: "alpha", b: "bravo", checkedAt: ago(90) }]);
  // The sweep of the new release found nothing: no conflict row names it.
  await storeCompat(db, report({ t3Version: "1.5.0", checkedAt: ago(10) }));

  const late = await storeCompat(
    db,
    report({ checkedAt: ago(60), conflicts: [{ a: "alpha", b: "bravo" }] })
  );

  expect(late).toMatchObject({ reason: "older-release" });
  expect(await stored()).toEqual([]);
});

test("a sweep that read the catalog before a run --only one listing leaves that listing's pairs as the later run found them", async () => {
  await addConflicts([{ a: "alpha", b: "bravo", checkedAt: ago(90) }]);
  // At T10 a run --only alpha finds alpha and bravo apply together now, and alpha and charlie don't.
  await storeCompat(
    db,
    report({
      only: "alpha",
      checkedAt: ago(20),
      conflicts: [{ a: "alpha", b: "charlie" }],
    })
  );

  // At T30 the sweep that read the catalog at T0 reports what it saw then.
  await storeCompat(
    db,
    report({
      checkedAt: ago(30),
      conflicts: [
        { a: "alpha", b: "bravo" },
        { a: "charlie", b: "delta" },
      ],
    })
  );

  expect(await stored()).toEqual([
    `alpha+charlie@${RELEASE}`,
    `charlie+delta@${RELEASE}`,
  ]);
});

test("of two runs --only two listings, the one that read the catalog later decides their pair", async () => {
  // A run --only alpha reads the catalog first and finds the pair; one --only bravo reads it later
  // and doesn't, and reports first.
  await storeCompat(
    db,
    report({ only: "bravo", checkedAt: ago(5), conflicts: [] })
  );
  await storeCompat(
    db,
    report({
      only: "alpha",
      checkedAt: ago(10),
      conflicts: [{ a: "alpha", b: "bravo" }],
    })
  );

  expect(await stored()).toEqual([]);
});

test("a run never replaces a conflict found by a run that read the catalog after it", async () => {
  // A listing published while an earlier run --only bravo was going: its own run found the pair.
  await addConflicts([{ a: "alpha", b: "bravo", checkedAt: ago(1) }]);

  await storeCompat(
    db,
    report({ only: "bravo", checkedAt: ago(5), conflicts: [] })
  );

  expect(await stored()).toEqual([`alpha+bravo@${RELEASE}`]);
});

test("a result naming a slug that isn't a listing is refused and changes nothing", async () => {
  await addConflicts([{ a: "alpha", b: "bravo", checkedAt: ago(60) }]);

  const result = await storeCompat(
    db,
    report({ conflicts: [{ a: "alpha", b: "zulu" }] })
  );

  expect(result).toEqual({
    error: "Not listings: zulu.",
    reason: "unknown-listings",
  });
  expect(await stored()).toEqual([`alpha+bravo@${RELEASE}`]);
});

test.each([
  ["an unknown field", { ...report({}), extra: true }],
  ["a pair out of order", report({ conflicts: [{ a: "bravo", b: "alpha" }] })],
  [
    "a pair listed twice",
    report({
      conflicts: [
        { a: "alpha", b: "bravo" },
        { a: "alpha", b: "bravo" },
      ],
    }),
  ],
  [
    "a run --only one listing reporting another pair",
    report({ only: "alpha", conflicts: [{ a: "bravo", b: "charlie" }] }),
  ],
  ["a tag instead of a version", report({ t3Version: "v1.4.0" })],
  ["a check in the future", report({ checkedAt: "2999-01-01T00:00:00.000Z" })],
  ["a missing field", { t3Version: RELEASE, conflicts: [] }],
  [
    "a listing both broken and unreachable",
    report({ broken: ["alpha"], unreachable: ["alpha"] }),
  ],
  ["a pre-release", report({ t3Version: "1.5.0-nightly.1" })],
])("the report shape refuses %s", (_, body) => {
  expect(compatReport.safeParse(body).success).toBe(false);
});

test("the report shape takes what compat.mjs printed for real listings", () => {
  const printed = {
    t3Version: "0.1.16",
    checkedAt: "2026-12-20T00:38:59.716Z",
    only: "orca-model-picker",
    tested: 6,
    broken: [],
    conflicts: [
      { a: "grouped-model-picker", b: "orca-model-picker" },
      { a: "orca-model-picker", b: "recent-models" },
    ],
  };
  // A runner from before unreachable was reported sends none: nothing was out of reach.
  expect(compatReport.parse(printed)).toEqual({ ...printed, unreachable: [] });
});
