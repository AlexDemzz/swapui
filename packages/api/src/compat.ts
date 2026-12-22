import type { Database } from "@swapui/db";
import { frontend, frontendConflict } from "@swapui/db/schema/catalog";
import {
  and,
  count,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  lte,
  ne,
  or,
} from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import semver from "semver";
import { z } from "zod";

import { STABLE_RELEASE, currentRelease, recordCompat } from "./release-status";

const MAX_SLUG_LENGTH = 120;
const MAX_LISTED_SLUGS = 2000;
const MAX_CONFLICTS = 5000;
// D1 binds at most 100 parameters per statement; a conflict row takes 4.
const ROWS_PER_INSERT = 25;
const SLUGS_PER_UPDATE = 90;
const MAX_CLOCK_SKEW_MS = 5 * 60_000;

const slug = z.string().min(1).max(MAX_SLUG_LENGTH);

// What packages/capture/src/compat.mjs prints, posted by the capture runner to /api/compat.
export const compatReport = z
  .strictObject({
    t3Version: z.string().regex(STABLE_RELEASE),
    // When the run read the catalog: a row from a run that read it later is never replaced.
    checkedAt: z.iso
      .datetime()
      .refine(
        (value) => Date.parse(value) <= Date.now() + MAX_CLOCK_SKEW_MS,
        "checkedAt is in the future"
      ),
    // Set when the run tested one listing against the others; null for a full sweep.
    only: slug.nullable(),
    tested: z.number().int().nonnegative(),
    // Listings whose patches don't apply on their own on the release, or on the nightly of a later
    // one their cover was built on.
    broken: z.array(slug).max(MAX_LISTED_SLUGS),
    // Listings whose patches or fork base couldn't be downloaded: not checked, so not marked.
    // Runners from before it was reported send none.
    unreachable: z.array(slug).max(MAX_LISTED_SLUGS).default([]),
    conflicts: z
      .array(
        z
          .strictObject({ a: slug, b: slug })
          .refine(({ a, b }) => a < b, "a conflict's slugs go in order, a < b")
      )
      .max(MAX_CONFLICTS),
  })
  .superRefine((report, context) => {
    const pairs = new Set(
      report.conflicts.map(({ a, b }) => JSON.stringify([a, b]))
    );
    if (pairs.size < report.conflicts.length) {
      context.addIssue({
        code: "custom",
        path: ["conflicts"],
        message: "a pair appears twice",
      });
    }
    if (report.unreachable.some((entry) => report.broken.includes(entry))) {
      context.addIssue({
        code: "custom",
        path: ["unreachable"],
        message: "a listing is either broken or unreachable",
      });
    }
    const { only } = report;
    if (only && report.conflicts.some(({ a, b }) => a !== only && b !== only)) {
      context.addIssue({
        code: "custom",
        path: ["conflicts"],
        message: `a run --only ${only} reports only that listing's conflicts`,
      });
    }
  });
export type CompatReport = z.infer<typeof compatReport>;

export type StoredCompat =
  | { stored: number }
  | { error: string; reason: "unknown-listings" | "older-release" };

const chunks = <T>(items: T[], size: number) =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, index) =>
    items.slice(index * size, (index + 1) * size)
  );

// Shown to the author at /submissions.
export const notApplyingReason = (release: string) =>
  `To work on T3 Code ${release}, update your branch or patches so they apply on it.`;

// Listings whose stored check is no newer than the report's: it may change their pairs.
const freshSince = (checkedAt: Date) =>
  or(
    isNull(frontend.conflictsCheckedAt),
    lte(frontend.conflictsCheckedAt, checkedAt)
  );

const slugsWhere = (db: Database, where: SQL | undefined) =>
  db.select({ slug: frontend.slug }).from(frontend).where(where);

// Every run applies each listing on its own: the broken ones are marked on its release, only the
// tested one for a run --only it, which runs right after its capture. A mark from an older release
// goes, and a mark on this release from a failed recapture keeps its reason. A listing's own run
// takes back a mark compat made on this release before, once its patches apply.
const releaseMarks = (db: Database, report: CompatReport, checkedAt: Date) => [
  db
    .update(frontend)
    .set({ brokenOn: null, brokenReason: null })
    .where(
      and(isNotNull(frontend.brokenOn), ne(frontend.brokenOn, report.t3Version))
    ),
  ...(report.only &&
  !report.broken.includes(report.only) &&
  !report.unreachable.includes(report.only)
    ? [
        db
          .update(frontend)
          .set({ brokenOn: null, brokenReason: null })
          .where(
            and(
              eq(frontend.slug, report.only),
              eq(frontend.brokenReason, notApplyingReason(report.t3Version)),
              freshSince(checkedAt)
            )
          ),
      ]
    : []),
  ...chunks(
    report.only
      ? report.broken.filter((entry) => entry === report.only)
      : report.broken,
    SLUGS_PER_UPDATE
  ).map((slugs) =>
    db
      .update(frontend)
      .set({
        brokenOn: report.t3Version,
        brokenReason: notApplyingReason(report.t3Version),
      })
      .where(
        and(
          inArray(frontend.slug, slugs),
          isNull(frontend.brokenOn),
          freshSince(checkedAt)
        )
      )
  ),
];

// Replaces the conflicts a run tested: one listing's for a run --only it, every row for a sweep.
// A pair stays as it is when either listing was tested by a run that read the catalog later, and
// rows for another T3 Code release go, since installs only target the newest one.
export const storeCompat = async (
  db: Database,
  report: CompatReport
): Promise<StoredCompat> => {
  const listings = await db.select({ slug: frontend.slug }).from(frontend);
  const known = new Set(listings.map((row) => row.slug));
  const mentioned = new Set([
    ...(report.only ? [report.only] : []),
    ...report.broken,
    ...report.unreachable,
    ...report.conflicts.flatMap(({ a, b }) => [a, b]),
  ]);
  const unknown = [...mentioned].filter((entry) => !known.has(entry));
  if (unknown.length > 0) {
    return {
      error: `Not listings: ${unknown.toSorted().join(", ")}.`,
      reason: "unknown-listings",
    };
  }

  const current = await currentRelease(db);
  if (current && semver.gt(current, report.t3Version)) {
    return {
      error: `Swapui already targets T3 Code ${current}, newer than ${report.t3Version}.`,
      reason: "older-release",
    };
  }

  const checkedAt = new Date(report.checkedAt);
  const fresh = slugsWhere(db, freshSince(checkedAt));
  const stale = slugsWhere(db, gt(frontend.conflictsCheckedAt, checkedAt));
  const replacedRows = report.only
    ? or(
        eq(frontendConflict.a, report.only),
        eq(frontendConflict.b, report.only)
      )
    : undefined;
  const rows = report.conflicts.map(({ a, b }) => ({
    a,
    b,
    t3Version: report.t3Version,
    checkedAt,
  }));
  await db.batch([
    recordCompat(db, report.t3Version, {
      at: checkedAt,
      sweep: report.only === null,
    }),
    db
      .delete(frontendConflict)
      .where(ne(frontendConflict.t3Version, report.t3Version)),
    db
      .delete(frontendConflict)
      .where(
        and(
          replacedRows,
          lte(frontendConflict.checkedAt, checkedAt),
          inArray(frontendConflict.a, fresh),
          inArray(frontendConflict.b, fresh)
        )
      ),
    ...chunks(rows, ROWS_PER_INSERT).map((chunk) =>
      db
        .insert(frontendConflict)
        .values(chunk)
        // A row left in place came from a run that read the catalog later.
        .onConflictDoNothing()
    ),
    // What this report wrote about a listing a later run tested goes again.
    db
      .delete(frontendConflict)
      .where(
        and(
          eq(frontendConflict.checkedAt, checkedAt),
          or(
            inArray(frontendConflict.a, stale),
            inArray(frontendConflict.b, stale)
          )
        )
      ),
    db
      .update(frontend)
      .set({ conflictsCheckedAt: checkedAt })
      .where(
        and(
          report.only
            ? eq(frontend.slug, report.only)
            : lte(frontend.addedAt, checkedAt),
          freshSince(checkedAt)
        )
      ),
    ...releaseMarks(db, report, checkedAt),
  ]);
  const [written] = await db
    .select({ count: count() })
    .from(frontendConflict)
    .where(
      and(
        eq(frontendConflict.t3Version, report.t3Version),
        eq(frontendConflict.checkedAt, checkedAt)
      )
    );
  return { stored: written?.count ?? 0 };
};
