import type { Database } from "@swapui/db";
import type { SubmissionCheck } from "@swapui/db/catalog-values";
import { frontend, submission } from "@swapui/db/schema/catalog";
import { and, asc, eq, isNotNull, isNull, lt, or, sql } from "drizzle-orm";

import { reserveCapture, startCaptures } from "./capture";
import { REFRESH_CAPTURES_PER_DAY } from "./capture-limits";
import { checkSource, filesChanged } from "./github";
import type { GithubAccess } from "./github";
import { patchUrlsFor } from "./install-plan";
import { parseGithubLink, sourceKey } from "./submission-input";

// Recaptures belong to this user, seeded by a migration: nobody can sign in as it.
export const REFRESH_USER_ID = "swapui-refresh";

const MINUTE_MS = 60_000;
// Installs recheck a listing's source at most this often.
const INSTALL_RECHECK_MS = 10 * MINUTE_MS;
// Each scheduled run checks the listings checked longest ago, a few at a time.
const LISTINGS_PER_RUN = 6;

type Listing = typeof frontend.$inferSelect;

interface Checked {
  check: SubmissionCheck;
  ref: string;
  path: string;
}

// A fork's whole branch is the frontend; patches are only their own files, so a commit elsewhere
// in their repository leaves the listing, and its cover, where they are.
const patchesMoved = async (
  token: string,
  listing: Listing,
  check: SubmissionCheck
) => {
  const link = parseGithubLink(listing.sourceUrl ?? "");
  const from = listing.commitSha;
  if (
    !link ||
    !from ||
    check.source === "fork-branch" ||
    check.commit === from
  ) {
    return true;
  }
  const samePatches =
    JSON.stringify(patchUrlsFor(link.owner, link.repo, check, from)) ===
    JSON.stringify(listing.patchUrls);
  if (!samePatches) {
    return true;
  }
  return await filesChanged(
    token,
    link,
    { from, to: check.commit },
    check.patches
  );
};

// The source's newest commit, if it still passes the submission checks and still belongs to the
// listing's author. Anything else keeps the listing on the commit it has.
const checkNewest = async (
  token: string,
  listing: Listing
): Promise<Checked | null> => {
  const link = listing.sourceUrl ? parseGithubLink(listing.sourceUrl) : null;
  if (!(link && listing.sourceKey && listing.authorGithubId)) {
    return null;
  }
  try {
    const { check, ref, path } = await checkSource(link, token);
    const sameSource =
      sourceKey({ ...link, ref, path, source: check.source }) ===
      listing.sourceKey;
    const pinnable = check.source !== "fork-branch" || Boolean(check.base);
    if (!sameSource || !pinnable || check.ownerId !== listing.authorGithubId) {
      return null;
    }
    const moved = await patchesMoved(token, listing, check);
    return moved ? { check, ref, path } : null;
  } catch (error) {
    console.warn(`[refresh] ${listing.slug} keeps its commit`, error);
    return null;
  }
};

const moveTo = async (
  db: Database,
  listing: Listing,
  { check }: Checked
): Promise<Listing> => {
  const link = parseGithubLink(listing.sourceUrl ?? "");
  if (!link || check.commit === listing.commitSha) {
    return listing;
  }
  const [moved] = await db
    .update(frontend)
    .set({
      commitSha: check.commit,
      patchUrls: patchUrlsFor(link.owner, link.repo, check, check.commit),
      changedFiles: check.files,
      scope: check.outsideWeb.length > 0 ? "web-and-repo" : "web-only",
    })
    .where(and(eq(frontend.slug, listing.slug), isNull(frontend.removedAt)))
    .returning();
  return moved ?? listing;
};

// Called before an install plan: the listing follows its source's newest commit that passes the
// checks. One install every INSTALL_RECHECK_MS asks GitHub; the others get what it found.
export const refreshForInstall = async (
  db: Database,
  token: string,
  listing: Listing
): Promise<Listing> => {
  if (!token) {
    return listing;
  }
  const now = Date.now();
  const [claimed] = await db
    .update(frontend)
    .set({ sourceCheckedAt: new Date(now) })
    .where(
      and(
        eq(frontend.slug, listing.slug),
        or(
          isNull(frontend.sourceCheckedAt),
          lt(frontend.sourceCheckedAt, new Date(now - INSTALL_RECHECK_MS))
        )
      )
    )
    .returning({ slug: frontend.slug });
  if (!claimed) {
    return listing;
  }
  const newest = await checkNewest(token, listing);
  return newest ? moveTo(db, listing, newest) : listing;
};

// A commit is recaptured once: a failed recapture isn't retried until the source moves again.
const alreadyRecaptured = async (
  db: Database,
  slug: string,
  commit: string
) => {
  const [found] = await db
    .select({ id: submission.id })
    .from(submission)
    .where(
      and(
        eq(submission.updatesSlug, slug),
        sql`json_extract(${submission.check}, '$.commit') = ${commit}`
      )
    )
    .limit(1);
  return Boolean(found);
};

const queueRecapture = async (
  db: Database,
  listing: Listing,
  { check, ref, path }: Checked
) => {
  const link = parseGithubLink(listing.sourceUrl ?? "");
  if (
    !(link && listing.sourceKey) ||
    (await alreadyRecaptured(db, listing.slug, check.commit))
  ) {
    return false;
  }
  await reserveCapture(db, REFRESH_USER_ID, REFRESH_CAPTURES_PER_DAY);
  await db.insert(submission).values({
    id: crypto.randomUUID(),
    userId: REFRESH_USER_ID,
    owner: link.owner,
    repo: link.repo,
    ref,
    path,
    sourceUrl: listing.sourceUrl ?? "",
    sourceKey: listing.sourceKey,
    title: listing.title,
    check,
    updatesSlug: listing.slug,
  });
  return true;
};

const refreshOne = async (db: Database, token: string, listing: Listing) => {
  await db
    .update(frontend)
    .set({ sourceCheckedAt: new Date() })
    .where(eq(frontend.slug, listing.slug));
  const newest = await checkNewest(token, listing);
  if (!newest) {
    return { moved: false, recaptured: false };
  }
  const current = await moveTo(db, listing, newest);
  const moved = current.commitSha !== listing.commitSha;
  if (current.coverCommit === current.commitSha) {
    return { moved, recaptured: false };
  }
  const recaptured = await queueRecapture(db, current, newest).catch(
    (error: unknown) => {
      console.warn(`[refresh] no recapture for ${listing.slug}`, error);
      return false;
    }
  );
  return { moved, recaptured };
};

// The scheduled refresh: moves listings to their source's newest passing commit and queues a
// recapture where the cover shows an older one, within the refresh's own daily budget.
export const refreshListings = async (db: Database, github: GithubAccess) => {
  if (!github.token) {
    return { checked: 0, moved: 0, recaptures: 0 };
  }
  const listings = await db
    .select()
    .from(frontend)
    .where(
      and(
        isNull(frontend.removedAt),
        isNotNull(frontend.sourceUrl),
        isNotNull(frontend.commitSha),
        eq(frontend.coverState, "generated")
      )
    )
    .orderBy(asc(frontend.sourceCheckedAt), asc(frontend.slug))
    .limit(LISTINGS_PER_RUN);
  const results = await Promise.all(
    listings.map((listing) => refreshOne(db, github.token, listing))
  );
  const report = {
    checked: results.length,
    moved: results.filter((result) => result.moved).length,
    recaptures: results.filter((result) => result.recaptured).length,
  };
  if (report.recaptures > 0) {
    await startCaptures(db, github);
  }
  return report;
};

// A recapture's cover replaces the listing's, unless the author removed it meanwhile.
export const applyRecapture = (
  db: Database,
  slug: string,
  values: Pick<
    typeof frontend.$inferInsert,
    "coverUrl" | "builtFor" | "kind" | "area" | "coverCommit"
  >
) =>
  db
    .update(frontend)
    .set({ ...values, coverState: "generated" })
    .where(and(eq(frontend.slug, slug), isNull(frontend.removedAt)))
    .returning({ slug: frontend.slug });
