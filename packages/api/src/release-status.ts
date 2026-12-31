import type { Database } from "@swapui/db";
import { frontend, submission, t3Release } from "@swapui/db/schema/catalog";
import { and, eq, isNull, ne, sql } from "drizzle-orm";
import semver from "semver";

// A stable T3 Code release, as its tag names it without the "v". Nightlies and other
// pre-releases never become the release listings are verified against.
export const STABLE_RELEASE = /^\d+\.\d+\.\d+$/u;

export const newestRelease = (versions: string[]) =>
  semver.rsort(versions.filter((version) => STABLE_RELEASE.test(version)))[0] ??
  null;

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

// A nightly of a later release counts: building the listing on this one again would only fail.
export const verifiedSince = (listing: ReleaseFields, release: string) => {
  const verified = verifiedOn(listing);
  return verified !== null && semver.gte(verified, release);
};

// A build on a nightly, and the release that nightly leads up to.
export interface NightlyBuild {
  nightly: string;
  needs: string;
}

export type ReleaseStatus =
  | { state: "works"; release: string }
  | {
      state: "unverified";
      release: string;
      lastWorked: string | null;
      builtOn: NightlyBuild | null;
    }
  | {
      state: "broken";
      release: string;
      lastWorked: string | null;
      builtOn: NightlyBuild | null;
    }
  | ({ state: "nightly"; release: string } & NightlyBuild);

// Null unless the version is a nightly that comes after the release.
const nightlyAfter = (
  version: string | null,
  release: string
): NightlyBuild | null => {
  const parsed = semver.parse(version);
  return parsed && parsed.prerelease.length > 0 && semver.gt(parsed, release)
    ? {
        nightly: parsed.version,
        needs: `${parsed.major}.${parsed.minor}.${parsed.patch}`,
      }
    : null;
};

// Whether the commit that installs works on the current release. A known failure wins over an
// older verification; lastWorked is only claimed for a release that built this very commit, and
// builtOn for a nightly that did and comes after the failure. That doesn't say it installs there:
// compat also marks a listing whose patches don't apply on its own nightly. While unverified,
// builtOn is the later nightly its last capture ran on, maybe with an older commit.
export const releaseStatus = (
  listing: ReleaseFields,
  release: string | null
): ReleaseStatus | null => {
  if (!release) {
    return null;
  }
  const verified = verifiedOn(listing);
  const lastWorked =
    verified && STABLE_RELEASE.test(verified) ? verified : null;
  if (listing.brokenOn && semver.gte(listing.brokenOn, release)) {
    return {
      state: "broken",
      release,
      lastWorked,
      builtOn: nightlyAfter(verified, listing.brokenOn),
    };
  }
  if (!(verified && semver.valid(verified) && semver.gte(verified, release))) {
    return {
      state: "unverified",
      release,
      // The compat check can fail a listing on the very release that built it.
      lastWorked: lastWorked === listing.brokenOn ? null : lastWorked,
      builtOn: nightlyAfter(listing.builtFor, release),
    };
  }
  // A capture only builds on a nightly when the listing fails on the newest release: it needs the
  // release that nightly leads up to.
  const build = nightlyAfter(verified, release);
  return build
    ? { state: "nightly", release, ...build }
    : { state: "works", release };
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
    // The reason comes from a runner that builds submitted code.
    if (!semver.valid(release)) {
      return null;
    }
    // After a push, the capture builds on the newest release T3 Code tagged, which listings may
    // not be verified against yet: failing there says nothing about the current release.
    const current = failed.forRelease ? null : await currentRelease(db);
    return release && current && semver.gt(release, current) ? null : release;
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
