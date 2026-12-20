import type { Database } from "@swapui/db";
import type { SubmissionCheck } from "@swapui/db/catalog-values";
import { captureUsage, frontend, submission } from "@swapui/db/schema/catalog";
import { TRPCError } from "@trpc/server";
import { and, asc, eq, gt, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";

import { startCaptures, utcDay } from "./capture";
import { REFRESH_CAPTURES_PER_DAY } from "./capture-limits";
import { checkSource, filesChanged, headCommit } from "./github";
import type { GithubAccess } from "./github";
import { patchUrlsFor } from "./install-plan";
import { parseGithubLink, sourceKey } from "./submission-input";
import type { GithubLink } from "./submission-input";

// Recaptures belong to this user, seeded by a migration: nobody can sign in as it.
export const REFRESH_USER_ID = "swapui-refresh";

const MINUTE_MS = 60_000;
// A listing's source is checked at most this often, by an install or the scheduled refresh.
const RECHECK_AFTER_MS = 10 * MINUTE_MS;
// Each scheduled run checks the listings checked longest ago, a few at a time.
const LISTINGS_PER_RUN = 6;
// A full check costs up to ~15 GitHub calls; a request runs this many, so it stays well under
// the Worker's subrequest limit. The others wait for the next request.
const FULL_CHECKS_PER_REQUEST = 2;

export interface CheckBudget {
  full: number;
}

export const checkBudget = (): CheckBudget => ({
  full: FULL_CHECKS_PER_REQUEST,
});

type Listing = typeof frontend.$inferSelect;

// The branch or tag a listing follows: in its source key for a fork, in its link otherwise, and
// the default branch (HEAD) for a link to the repository itself.
const refOf = (listing: Listing, link: GithubLink) => {
  const key = listing.sourceKey ?? "";
  const name = `${link.owner}/${link.repo}`.toLowerCase();
  if (key.startsWith(`${name}@`)) {
    return key.slice(name.length + 1);
  }
  if (link.view === "repo") {
    return "HEAD";
  }
  const path = key.slice(name.length + 1);
  const pathLength = path ? path.split("/").length : 0;
  const ref = link.segments.slice(0, link.segments.length - pathLength);
  return ref.length > 0 ? ref.join("/") : null;
};

// A fork's whole branch is the frontend; patches are only their own files, so a commit elsewhere
// in their repository leaves the listing, and its cover, where they are.
const patchesChanged = async (
  token: string,
  listing: Listing,
  link: GithubLink,
  check: SubmissionCheck
) => {
  const from = listing.commitSha;
  if (!from || check.source === "fork-branch") {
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

// The newest commit, if it passes the submission checks and still belongs to the listing's
// author, and changes what installs. Anything else leaves the listing where it is.
const checkNewest = async (
  token: string,
  listing: Listing,
  link: GithubLink
): Promise<SubmissionCheck | null> => {
  const { check, ref, path } = await checkSource(link, token);
  const sameSource =
    sourceKey({ ...link, ref, path, source: check.source }) ===
    listing.sourceKey;
  const pinnable = check.source !== "fork-branch" || Boolean(check.base);
  if (
    !sameSource ||
    !pinnable ||
    check.ownerId !== listing.authorGithubId ||
    check.commit === listing.commitSha
  ) {
    return null;
  }
  return (await patchesChanged(token, listing, link, check)) ? check : null;
};

// Moves the listing to the checked commit, unless another check moved it first.
const moveTo = async (
  db: Database,
  listing: Listing,
  link: GithubLink,
  check: SubmissionCheck
) => {
  const [moved] = await db
    .update(frontend)
    .set({
      commitSha: check.commit,
      patchUrls: patchUrlsFor(link.owner, link.repo, check, check.commit),
      changedFiles: check.files,
      scope: check.outsideWeb.length > 0 ? "web-and-repo" : "web-only",
      sourceCheck: check,
      sourceHead: check.commit,
    })
    .where(
      and(
        eq(frontend.slug, listing.slug),
        isNull(frontend.removedAt),
        listing.commitSha
          ? eq(frontend.commitSha, listing.commitSha)
          : isNull(frontend.commitSha)
      )
    )
    .returning();
  return moved ?? listing;
};

// Follows the listing's source: when its head moved, the head is checked like a submission and
// the listing moves to it if it passes. One call answers while the head stays put; a check that
// fails or times out keeps the commit the listing has.
export const refreshSource = async (
  db: Database,
  token: string,
  listing: Listing,
  budget: CheckBudget
): Promise<Listing> => {
  const link = parseGithubLink(listing.sourceUrl ?? "");
  if (!(token && link && listing.sourceKey && listing.authorGithubId)) {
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
          lt(frontend.sourceCheckedAt, new Date(now - RECHECK_AFTER_MS))
        )
      )
    )
    .returning({ slug: frontend.slug });
  if (!claimed) {
    return listing;
  }
  let head: string | null = null;
  try {
    const ref = refOf(listing, link);
    head = ref ? await headCommit(token, link, ref) : null;
    if (head && head === listing.sourceHead) {
      return listing;
    }
    if (budget.full <= 0) {
      // Unclaimed, so the next request checks it.
      await db
        .update(frontend)
        .set({ sourceCheckedAt: listing.sourceCheckedAt })
        .where(eq(frontend.slug, listing.slug));
      return listing;
    }
    budget.full -= 1;
    const check = await checkNewest(token, listing, link);
    if (check) {
      return await moveTo(db, listing, link, check);
    }
    await db
      .update(frontend)
      .set({ sourceHead: head })
      .where(eq(frontend.slug, listing.slug));
    return listing;
  } catch (error) {
    console.warn(`[refresh] ${listing.slug} keeps its commit`, error);
    // A head the checks refuse stays refused until the author pushes again; GitHub being slow
    // or down is retried at the next check.
    if (error instanceof TRPCError && error.code === "BAD_REQUEST") {
      await db
        .update(frontend)
        .set({ sourceHead: head })
        .where(eq(frontend.slug, listing.slug));
    }
    return listing;
  }
};

// One recapture per listing at a time, and one per commit: a failed one isn't retried until the
// listing moves again.
const recaptureTaken = async (db: Database, slug: string, commit: string) => {
  const [found] = await db
    .select({ id: submission.id })
    .from(submission)
    .where(
      and(
        eq(submission.updatesSlug, slug),
        or(
          eq(submission.status, "in-review"),
          sql`json_extract(${submission.check}, '$.commit') = ${commit}`
        )
      )
    )
    .limit(1);
  return Boolean(found);
};

interface RecaptureReservation {
  day: string;
}

// Takes one recapture from today's budget in a single statement, so parallel refreshes can't
// overshoot. People's submissions don't draw from it, nor it from theirs.
const reserveRecapture = async (
  db: Database
): Promise<RecaptureReservation> => {
  const day = utcDay();
  const [, reserved] = await db.batch([
    db
      .insert(captureUsage)
      .values({ day, userId: REFRESH_USER_ID, captures: 0 })
      .onConflictDoNothing(),
    db
      .update(captureUsage)
      .set({ captures: sql`${captureUsage.captures} + 1` })
      .where(
        and(
          eq(captureUsage.day, day),
          eq(captureUsage.userId, REFRESH_USER_ID),
          lt(captureUsage.captures, REFRESH_CAPTURES_PER_DAY)
        )
      )
      .returning({ captures: captureUsage.captures }),
  ]);
  if (reserved.length === 0) {
    throw new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message: `The refresh queued its ${REFRESH_CAPTURES_PER_DAY} recaptures for today.`,
    });
  }
  return { day };
};

const refundRecapture = (db: Database, { day }: RecaptureReservation) =>
  db
    .update(captureUsage)
    .set({ captures: sql`${captureUsage.captures} - 1` })
    .where(
      and(
        eq(captureUsage.day, day),
        eq(captureUsage.userId, REFRESH_USER_ID),
        gt(captureUsage.captures, 0)
      )
    );

const queueRecapture = async (db: Database, listing: Listing) => {
  const check = listing.sourceCheck;
  const link = parseGithubLink(listing.sourceUrl ?? "");
  if (
    !(check && link && listing.sourceKey) ||
    check.commit !== listing.commitSha ||
    (await recaptureTaken(db, listing.slug, check.commit))
  ) {
    return false;
  }
  const reservation = await reserveRecapture(db);
  try {
    await db.insert(submission).values({
      id: crypto.randomUUID(),
      userId: REFRESH_USER_ID,
      owner: link.owner,
      repo: link.repo,
      sourceUrl: listing.sourceUrl ?? "",
      sourceKey: listing.sourceKey,
      title: listing.title,
      check,
      updatesSlug: listing.slug,
    });
  } catch (error) {
    await refundRecapture(db, reservation);
    throw error;
  }
  return true;
};

const listed = and(
  isNull(frontend.removedAt),
  isNotNull(frontend.sourceUrl),
  isNotNull(frontend.commitSha),
  eq(frontend.coverState, "generated")
);

// The scheduled refresh: follows the sources checked longest ago, then queues a recapture for
// each listing whose cover shows an older commit than the one it installs, within the refresh's
// own daily budget. Sequential recaptures: each one reserves from the same budget.
export const refreshListings = async (db: Database, github: GithubAccess) => {
  if (!github.token) {
    return { checked: 0, recaptures: 0 };
  }
  const due = await db
    .select()
    .from(frontend)
    .where(listed)
    .orderBy(asc(frontend.sourceCheckedAt), asc(frontend.slug))
    .limit(LISTINGS_PER_RUN);
  const budget = checkBudget();
  await Promise.all(
    due.map((listing) => refreshSource(db, github.token, listing, budget))
  );
  const stale = await db
    .select()
    .from(frontend)
    .where(
      and(
        listed,
        isNotNull(frontend.sourceCheck),
        sql`${frontend.coverCommit} is not ${frontend.commitSha}`
      )
    )
    .orderBy(asc(frontend.sourceCheckedAt), asc(frontend.slug));
  let recaptures = 0;
  for (const listing of stale) {
    try {
      // oxlint-disable-next-line no-await-in-loop -- each reservation must see the previous one
      if (await queueRecapture(db, listing)) {
        recaptures += 1;
      }
    } catch (error) {
      if (error instanceof TRPCError && error.code === "TOO_MANY_REQUESTS") {
        break;
      }
      console.warn(`[refresh] no recapture for ${listing.slug}`, error);
    }
  }
  await startCaptures(db, github);
  return { checked: due.length, recaptures };
};

// A recapture's cover replaces the listing's, unless the author removed it meanwhile. The
// previous cover stays in storage: shared links and social previews may still show it. The kind
// stays the author's.
export const applyRecapture = (
  db: Database,
  slug: string,
  values: Pick<
    typeof frontend.$inferInsert,
    "coverUrl" | "builtFor" | "coverCommit"
  > & { area: SQL }
) =>
  db
    .update(frontend)
    .set({ ...values, coverState: "generated" })
    .where(and(eq(frontend.slug, slug), isNull(frontend.removedAt)))
    .returning({ slug: frontend.slug });
