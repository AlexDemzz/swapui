import type { Database } from "@swapui/db";
import { frontend, frontendConflict } from "@swapui/db/schema/catalog";
import { and, eq, lte, ne, or } from "drizzle-orm";
import { z } from "zod";

const RELEASE = /^\d+\.\d+\.\d+$/u;
const MAX_SLUG_LENGTH = 120;
const MAX_LISTED_SLUGS = 2000;
const MAX_CONFLICTS = 5000;
// D1 binds at most 100 parameters per statement; a conflict row takes 4.
const ROWS_PER_INSERT = 25;
const MAX_CLOCK_SKEW_MS = 5 * 60_000;

const slug = z.string().min(1).max(MAX_SLUG_LENGTH);

// What packages/capture/src/compat.mjs prints, posted by the capture runner to /api/compat.
export const compatReport = z
  .strictObject({
    t3Version: z.string().regex(RELEASE),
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
    broken: z.array(slug).max(MAX_LISTED_SLUGS),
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

const releaseParts = (version: string) => version.split(".").map(Number);

const isNewerRelease = (version: string, than: string) => {
  const [parts, otherParts] = [releaseParts(version), releaseParts(than)];
  for (const [index, part] of parts.entries()) {
    const other = otherParts[index] ?? 0;
    if (part !== other) {
      return part > other;
    }
  }
  return false;
};

export type StoredCompat =
  | { stored: number }
  | { error: string; reason: "unknown-listings" | "older-release" };

const chunks = <T>(items: T[], size: number) =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, index) =>
    items.slice(index * size, (index + 1) * size)
  );

// Replaces the conflicts a run tested: one listing's for a run --only it, every row for a sweep.
// Rows for another T3 Code release go, since installs only target the newest one.
export const storeCompat = async (
  db: Database,
  report: CompatReport
): Promise<StoredCompat> => {
  const listings = await db.select({ slug: frontend.slug }).from(frontend);
  const known = new Set(listings.map((row) => row.slug));
  const mentioned = new Set([
    ...(report.only ? [report.only] : []),
    ...report.broken,
    ...report.conflicts.flatMap(({ a, b }) => [a, b]),
  ]);
  const unknown = [...mentioned].filter((entry) => !known.has(entry));
  if (unknown.length > 0) {
    return {
      error: `Not listings: ${unknown.toSorted().join(", ")}.`,
      reason: "unknown-listings",
    };
  }

  const versions = await db
    .selectDistinct({ t3Version: frontendConflict.t3Version })
    .from(frontendConflict);
  const newer = versions.find((row) =>
    isNewerRelease(row.t3Version, report.t3Version)
  );
  if (newer) {
    return {
      error: `Conflicts were already checked on T3 Code ${newer.t3Version}, newer than ${report.t3Version}.`,
      reason: "older-release",
    };
  }

  const checkedAt = new Date(report.checkedAt);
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
    db
      .delete(frontendConflict)
      .where(ne(frontendConflict.t3Version, report.t3Version)),
    db
      .delete(frontendConflict)
      .where(and(replacedRows, lte(frontendConflict.checkedAt, checkedAt))),
    ...chunks(rows, ROWS_PER_INSERT).map((chunk) =>
      db
        .insert(frontendConflict)
        .values(chunk)
        // A row left in place came from a run that read the catalog later.
        .onConflictDoNothing()
    ),
  ]);
  return { stored: rows.length };
};
