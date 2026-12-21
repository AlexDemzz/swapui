import type { Database } from "@swapui/db";
import { frontend, submission, t3Release } from "@swapui/db/schema/catalog";
import { and, eq, isNull, ne, sql } from "drizzle-orm";

// A stable T3 Code release, as its tag names it without the "v". Nightlies and other
// pre-releases never become the release listings are verified against.
export const STABLE_RELEASE = /^\d+\.\d+\.\d+$/u;

const releaseParts = (version: string) => version.split(".").map(Number);

export const isNewerRelease = (version: string, than: string) => {
  const [parts, otherParts] = [releaseParts(version), releaseParts(than)];
  for (const [index, part] of parts.entries()) {
    const other = otherParts[index] ?? 0;
    if (part !== other) {
      return part > other;
    }
  }
  return false;
};

export const newestRelease = (versions: string[]) => {
  let newest: string | null = null;
  for (const version of versions) {
    if (
      STABLE_RELEASE.test(version) &&
      (!newest || isNewerRelease(version, newest))
    ) {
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

// A capture built on this release. Only stable releases count.
export const recordRelease = async (db: Database, version: string) => {
  if (STABLE_RELEASE.test(version)) {
    await db.insert(t3Release).values({ version }).onConflictDoNothing();
  }
};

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

type ReleaseFields = Pick<
  typeof frontend.$inferSelect,
  "builtFor" | "brokenOn" | "coverCommit" | "commitSha"
>;

// The release or nightly the cover was built on vouches only for the commit it shows.
export const verifiedOn = (listing: ReleaseFields) =>
  listing.coverCommit === listing.commitSha ? listing.builtFor : null;

const stableVerifiedOn = (listing: ReleaseFields) => {
  const verified = verifiedOn(listing);
  return verified && STABLE_RELEASE.test(verified) ? verified : null;
};

const NIGHTLY = /^(?<release>\d+\.\d+\.\d+)-nightly\./u;

// The release a nightly leads up to: a listing built on it needs that release at least.
export const nightlyRelease = (version: string) =>
  NIGHTLY.exec(version)?.groups?.release ?? null;

export const worksOn = (listing: ReleaseFields, release: string) => {
  const verified = stableVerifiedOn(listing);
  return verified !== null && !isNewerRelease(release, verified);
};

export type ReleaseStatus =
  | { state: "works"; release: string }
  | { state: "unverified"; release: string }
  | { state: "broken"; release: string; lastWorked: string | null }
  | { state: "nightly"; release: string; nightly: string; needs: string };

// Whether the commit that installs works on the current release. A known failure wins over an
// older verification; lastWorked is only claimed for a release that built this very commit.
export const releaseStatus = (
  listing: ReleaseFields,
  release: string | null
): ReleaseStatus | null => {
  if (!release) {
    return null;
  }
  // Built on a nightly of a release newer than the current one: it needs that release.
  const verified = verifiedOn(listing);
  const needs = verified ? nightlyRelease(verified) : null;
  if (verified && needs && isNewerRelease(needs, release)) {
    return { state: "nightly", release, nightly: verified, needs };
  }
  if (listing.brokenOn && !isNewerRelease(release, listing.brokenOn)) {
    return { state: "broken", release, lastWorked: stableVerifiedOn(listing) };
  }
  return worksOn(listing, release)
    ? { state: "works", release }
    : { state: "unverified", release };
};

// Each listing with its status on the current release.
export const withReleaseStatus = async <T extends ReleaseFields>(
  db: Database,
  listings: T[]
) => {
  const release = await currentRelease(db);
  return listings.map((listing) => ({
    ...listing,
    release: releaseStatus(listing, release),
  }));
};

export interface FailedRecapture {
  id: string;
  updatesSlug: string | null;
  forRelease: string | null;
  commit: string;
  reason: string | null;
}

const FAILED_WITHOUT_REASON = "The preview couldn't be built.";
// What packages/capture/src/t3code.mjs reports when the listing itself doesn't work on the
// release it built on: its patches don't apply, or apps/web doesn't build with them. Older
// runners said "build failed:" without the release.
const LISTING_FAILURE =
  /^(?:(?:patch doesn't apply to|build failed on) T3 Code v(?<release>\d+\.\d+\.\d+)(?=:)|build failed:)/u;

const failedBefore = async (db: Database, failed: FailedRecapture) => {
  const [earlier] = await db
    .select({ id: submission.id })
    .from(submission)
    .where(
      and(
        eq(submission.updatesSlug, failed.updatesSlug ?? ""),
        eq(submission.forRelease, failed.forRelease ?? ""),
        eq(submission.coverState, "failed"),
        sql`json_extract(${submission.check}, '$.commit') = ${failed.commit}`,
        ne(submission.id, failed.id)
      )
    )
    .limit(1);
  return Boolean(earlier);
};

// The release a failed recapture says the listing doesn't work on, or null when the failure says
// nothing about the listing yet. A recapture after the author pushed counts when its reason names
// the release; a release recapture that timed out or hit an outage is retried once, and only a
// second failure counts.
const notWorkingOn = async (db: Database, failed: FailedRecapture) => {
  if (!failed.updatesSlug) {
    return null;
  }
  const listingFailure = LISTING_FAILURE.exec(failed.reason ?? "");
  if (listingFailure) {
    const release = listingFailure.groups?.release ?? failed.forRelease;
    // After a push, the capture builds on the newest release T3 Code tagged, which listings may
    // not be verified against yet: failing there says nothing about the current release.
    const current = failed.forRelease ? null : await currentRelease(db);
    return release && current && isNewerRelease(release, current)
      ? null
      : release;
  }
  if (!failed.forRelease) {
    return null;
  }
  return (await failedBefore(db, failed)) ? failed.forRelease : null;
};

// Marks the listing as not working on that release, as long as it still installs the commit the
// recapture tried. Its cover and its place in the catalog stay.
export const markNotWorking = async (
  db: Database,
  failures: FailedRecapture[]
) => {
  for (const failed of failures) {
    // oxlint-disable-next-line no-await-in-loop -- a capture fails one or a few at a time
    const release = await notWorkingOn(db, failed);
    if (release && failed.updatesSlug) {
      // oxlint-disable-next-line no-await-in-loop -- as above
      await db
        .update(frontend)
        .set({
          brokenOn: release,
          brokenReason: failed.reason ?? FAILED_WITHOUT_REASON,
        })
        .where(
          and(
            eq(frontend.slug, failed.updatesSlug),
            eq(frontend.commitSha, failed.commit),
            isNull(frontend.removedAt)
          )
        );
    }
  }
};
