import type { Database } from "@swapui/db";
import { frontend, t3Release } from "@swapui/db/schema/catalog";
import { and, eq, isNull } from "drizzle-orm";

const releaseParts = (version: string) => version.split(".").map(Number);

export const isNewerRelease = (version: string, than: string) => {
  const [x, y] = [releaseParts(version), releaseParts(than)];
  for (const [index, part] of x.entries()) {
    const other = y[index] ?? 0;
    if (part !== other) {
      return part > other;
    }
  }
  return false;
};

export const newestRelease = (versions: string[]) => {
  let newest: string | null = null;
  for (const version of versions) {
    if (!newest || isNewerRelease(version, newest)) {
      newest = version;
    }
  }
  return newest;
};

const newestWhere = async (
  db: Database,
  keep: (row: typeof t3Release.$inferSelect) => boolean
) => {
  const rows = await db.select().from(t3Release);
  return newestRelease(rows.filter(keep).map((row) => row.version));
};

// The newest T3 Code release Swapui has built on or checked: listings are verified against it.
export const currentRelease = (db: Database) => newestWhere(db, () => true);

// The newest release a compat run reported on: the conflicts the builder and the CLI read.
export const compatRelease = (db: Database) =>
  newestWhere(db, (row) => row.compatAt !== null);

// The newest release whose compat sweep reported: release recaptures follow its broken list.
export const sweptRelease = (db: Database) =>
  newestWhere(db, (row) => row.sweptAt !== null);

// A capture built on this release.
export const recordRelease = (db: Database, version: string) =>
  db.insert(t3Release).values({ version }).onConflictDoNothing();

export const recordCompat = (
  db: Database,
  version: string,
  { at, sweep }: { at: Date; sweep: boolean }
) => {
  const values = sweep ? { compatAt: at, sweptAt: at } : { compatAt: at };
  return db
    .insert(t3Release)
    .values({ version, ...values })
    .onConflictDoUpdate({ target: t3Release.version, set: values });
};

type Row = Pick<
  typeof frontend.$inferSelect,
  "builtFor" | "brokenOn" | "coverCommit" | "commitSha"
>;

// The release the cover was built on vouches only for the commit it shows.
export const verifiedOn = (row: Row) =>
  row.coverCommit === row.commitSha ? row.builtFor : null;

export const worksOn = (row: Row, release: string) => {
  const verified = verifiedOn(row);
  return verified !== null && !isNewerRelease(release, verified);
};

export type ReleaseStatus =
  | { state: "works"; release: string }
  | { state: "unverified"; release: string }
  | { state: "broken"; release: string; lastWorked: string | null };

// Whether the commit that installs works on the current release. A known failure wins over an
// older verification, and lastWorked is the release the listing was last built on.
export const releaseStatus = (
  row: Row,
  release: string | null
): ReleaseStatus | null => {
  if (!release) {
    return null;
  }
  if (row.brokenOn && !isNewerRelease(release, row.brokenOn)) {
    return { state: "broken", release, lastWorked: row.builtFor };
  }
  return worksOn(row, release)
    ? { state: "works", release }
    : { state: "unverified", release };
};

export interface FailedRecapture {
  updatesSlug: string | null;
  forRelease: string | null;
  commit: string;
  reason: string | null;
}

const FAILED_WITHOUT_REASON = "The preview couldn't be built.";

// A release recapture that fails marks the listing as not working on that release, as long as
// the listing still installs the commit it tried. Its cover and its place in the catalog stay.
export const markNotWorking = async (
  db: Database,
  failed: FailedRecapture[]
) => {
  const marks = failed.flatMap(({ updatesSlug, forRelease, commit, reason }) =>
    updatesSlug && forRelease
      ? [
          db
            .update(frontend)
            .set({
              brokenOn: forRelease,
              brokenReason: reason ?? FAILED_WITHOUT_REASON,
            })
            .where(
              and(
                eq(frontend.slug, updatesSlug),
                eq(frontend.commitSha, commit),
                isNull(frontend.removedAt)
              )
            ),
        ]
      : []
  );
  const [first, ...rest] = marks;
  if (first) {
    await db.batch([first, ...rest]);
  }
};
