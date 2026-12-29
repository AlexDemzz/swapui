import type { Database } from "@swapui/db";
import type { SubmissionCheck } from "@swapui/db/catalog-values";
import { captureUsage, frontend, submission } from "@swapui/db/schema/catalog";
import { TRPCError } from "@trpc/server";
import {
  and,
  asc,
  desc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  lt,
  max,
  or,
  sql,
} from "drizzle-orm";
import type { SQL, SQLWrapper } from "drizzle-orm";
import type { SQLiteColumn } from "drizzle-orm/sqlite-core";

import { startCaptures, utcDay } from "./capture";
import {
  OWNER_CAPTURES_PER_DAY,
  REFRESH_CAPTURES_PER_DAY,
  RELEASE_CAPTURES_PER_DAY,
  RELEASE_CAPTURES_PER_RUN,
} from "./capture-limits";
import { checkSource, filesChanged, headCommit } from "./github";
import type { GithubAccess } from "./github";
import { patchUrlsFor } from "./install-plan";
import { sweptRelease, verifiedSince } from "./release-status";
import { parseGithubLink, sourceKey } from "./submission-input";
import type { GithubLink } from "./submission-input";

// Recaptures nobody asked for belong to this user, seeded by a migration: nobody can sign in as it.
export const REFRESH_USER_ID = "swapui-refresh";
// The capture_usage row that counts release recaptures, apart from the refresh's.
const RELEASE_BUDGET_ID = "swapui-release";

const MINUTE_MS = 60_000;
// A listing's source is checked at most this often, by an install or the scheduled refresh.
const RECHECK_AFTER_MS = 10 * MINUTE_MS;
// Each scheduled run checks the listings checked longest ago, a few at a time.
const LISTINGS_PER_RUN = 20;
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

// A fork's whole branch is the frontend; patches are only their own files and their demo script,
// so a commit elsewhere in their repository leaves the listing, and its cover, where they are.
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
  const install = check.install ?? null;
  const sameInstall =
    JSON.stringify(install) ===
    JSON.stringify(listing.sourceCheck?.install ?? null);
  const samePatches =
    JSON.stringify(patchUrlsFor(link.owner, link.repo, check, from)) ===
    JSON.stringify(listing.patchUrls);
  const demo = check.demo ?? null;
  const sameDemo = demo === (listing.sourceCheck?.demo ?? null);
  if (!(sameInstall && samePatches && sameDemo)) {
    return true;
  }
  return await filesChanged(
    token,
    link,
    { from, to: check.commit },
    demo ? [...check.patches, demo] : check.patches,
    install?.copy.map((copy) => copy.from)
  );
};

// The source's newest commit, if it passes the submission checks and still belongs to the
// listing's author.
const checkOwnSource = async (
  token: string,
  listing: Listing,
  link: GithubLink
): Promise<SubmissionCheck | null> => {
  const { check, ref, path } = await checkSource(
    link,
    token,
    listing.sourceCheck?.install
  );
  const sameSource =
    sourceKey({ ...link, ref, path, source: check.source }) ===
    listing.sourceKey;
  const pinnable = check.source !== "fork-branch" || Boolean(check.base);
  const sameOwner = check.ownerId === listing.authorGithubId;
  return sameSource && pinnable && sameOwner ? check : null;
};

// That commit when it changes what installs. Anything else leaves the listing where it is.
const checkNewest = async (
  token: string,
  listing: Listing,
  link: GithubLink
): Promise<SubmissionCheck | null> => {
  const check = await checkOwnSource(token, listing, link);
  if (!check || check.commit === listing.commitSha) {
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
      sourceError: null,
      // Whether a new commit works is unknown until it's captured.
      ...(check.commit === listing.commitSha
        ? {}
        : { brokenOn: null, brokenReason: null }),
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

// Dates the source's newest commit, whether or not the listing can move to it.
const recordCommitDate = async (
  db: Database,
  listing: Listing,
  committedAt: Date | null
) => {
  if (committedAt?.getTime() === listing.sourceCommittedAt?.getTime()) {
    return;
  }
  await db
    .update(frontend)
    .set({ sourceCommittedAt: committedAt })
    .where(eq(frontend.slug, listing.slug));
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
    const newest = ref ? await headCommit(token, link, ref) : null;
    await recordCommitDate(db, listing, newest?.committedAt ?? null);
    head = newest?.sha ?? null;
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
      .set({ sourceHead: head, sourceError: null })
      .where(eq(frontend.slug, listing.slug));
    return listing;
  } catch (error) {
    console.warn(`[refresh] ${listing.slug} keeps its commit`, error);
    // A head the checks refuse stays refused until the author pushes again; GitHub being slow
    // or down is retried at the next check.
    if (error instanceof TRPCError && error.code === "BAD_REQUEST") {
      await db
        .update(frontend)
        .set({ sourceHead: head, sourceError: error.message })
        .where(eq(frontend.slug, listing.slug));
    }
    return listing;
  }
};

const HOUR_MS = 60 * MINUTE_MS;
// A release recapture that failed for a reason that says nothing about the listing (a timeout,
// an outage) is tried once more after this long.
const RELEASE_RETRY_AFTER_MS = HOUR_MS;
const RELEASE_ATTEMPTS = 2;

const sameCommit = (commit: string) =>
  sql`json_extract(${submission.check}, '$.commit') = ${commit}`;

// One recapture per listing at a time, and one per commit: a failed one isn't retried until the
// listing moves again. The unique index on in-review recaptures keeps two refreshes from queueing
// the same listing at once: the second insert fails and gives its reservation back.
const recaptureTaken = async (db: Database, slug: string, commit: string) => {
  const [found] = await db
    .select({ id: submission.id })
    .from(submission)
    .where(
      and(
        eq(submission.updatesSlug, slug),
        or(eq(submission.status, "in-review"), sameCommit(commit))
      )
    )
    .limit(1);
  return Boolean(found);
};

// A release recapture runs once per commit and release, twice when the first failed over an hour
// ago without the listing being marked: markNotWorking marks it after a second failure.
const releaseRecaptureTaken = async (
  db: Database,
  slug: string,
  commit: string,
  release: string
) => {
  const attempts = await db
    .select({
      status: submission.status,
      coverState: submission.coverState,
      startedAt: submission.captureStartedAt,
    })
    .from(submission)
    .where(
      and(
        eq(submission.updatesSlug, slug),
        or(
          eq(submission.status, "in-review"),
          and(sameCommit(commit), eq(submission.forRelease, release))
        )
      )
    );
  const [only] = attempts;
  if (attempts.length !== 1 || !only) {
    return attempts.length >= RELEASE_ATTEMPTS;
  }
  const retryFrom = Date.now() - RELEASE_RETRY_AFTER_MS;
  return !(
    only.coverState === "failed" &&
    only.startedAt !== null &&
    only.startedAt.getTime() < retryFrom
  );
};

interface Budget {
  // The capture_usage row it counts on.
  id: string;
  perDay: number;
}

const refreshBudget: Budget = {
  id: REFRESH_USER_ID,
  perDay: REFRESH_CAPTURES_PER_DAY,
};
const releaseBudget: Budget = {
  id: RELEASE_BUDGET_ID,
  perDay: RELEASE_CAPTURES_PER_DAY,
};

interface RecaptureReservation {
  day: string;
  budget: Budget;
}

// Takes one recapture from today's budget in a single statement, so parallel refreshes can't
// overshoot. People's submissions don't draw from it, nor it from theirs.
const reserveRecapture = async (
  db: Database,
  budget: Budget
): Promise<RecaptureReservation> => {
  const day = utcDay();
  const [, reserved] = await db.batch([
    db
      .insert(captureUsage)
      .values({ day, userId: budget.id, captures: 0 })
      .onConflictDoNothing(),
    db
      .update(captureUsage)
      .set({ captures: sql`${captureUsage.captures} + 1` })
      .where(
        and(
          eq(captureUsage.day, day),
          eq(captureUsage.userId, budget.id),
          lt(captureUsage.captures, budget.perDay)
        )
      )
      .returning({ captures: captureUsage.captures }),
  ]);
  if (reserved.length === 0) {
    throw new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message: `${budget.perDay} listings were refreshed today. Refresh this one tomorrow.`,
    });
  }
  return { day, budget };
};

const refundRecapture = (db: Database, { day, budget }: RecaptureReservation) =>
  db
    .update(captureUsage)
    .set({ captures: sql`${captureUsage.captures} - 1` })
    .where(
      and(
        eq(captureUsage.day, day),
        eq(captureUsage.userId, budget.id),
        gt(captureUsage.captures, 0)
      )
    );

// The submission a recapture of the listing's commit runs as, or null when its source can't be
// built from.
const recaptureOf = (
  listing: Listing,
  forRelease: string | null = null,
  userId = REFRESH_USER_ID
) => {
  const check = listing.sourceCheck;
  const link = parseGithubLink(listing.sourceUrl ?? "");
  if (
    !(check && link && listing.sourceKey) ||
    check.commit !== listing.commitSha
  ) {
    return null;
  }
  return {
    id: crypto.randomUUID(),
    userId,
    owner: link.owner,
    repo: link.repo,
    sourceUrl: listing.sourceUrl ?? "",
    sourceKey: listing.sourceKey,
    title: listing.title,
    check,
    updatesSlug: listing.slug,
    forRelease,
  };
};

const queueRecapture = async (
  db: Database,
  listing: Listing,
  forRelease: string | null = null
) => {
  const recapture = recaptureOf(listing, forRelease);
  if (
    !recapture ||
    (forRelease
      ? await releaseRecaptureTaken(
          db,
          listing.slug,
          recapture.check.commit,
          forRelease
        )
      : await recaptureTaken(db, listing.slug, recapture.check.commit))
  ) {
    return false;
  }
  const reservation = await reserveRecapture(
    db,
    forRelease ? releaseBudget : refreshBudget
  );
  try {
    await db.insert(submission).values(recapture);
  } catch (error) {
    await refundRecapture(db, reservation);
    throw error;
  }
  return true;
};

// Queues one by one, each reservation seeing the previous one, until today's budget or this run's
// limit runs out.
const queueEach = async (
  db: Database,
  listings: Listing[],
  forRelease: string | null = null,
  limit = Infinity
) => {
  let queued = 0;
  for (const listing of listings) {
    if (queued >= limit) {
      break;
    }
    try {
      // oxlint-disable-next-line no-await-in-loop -- each reservation must see the previous one
      if (await queueRecapture(db, listing, forRelease)) {
        queued += 1;
      }
    } catch (error) {
      if (error instanceof TRPCError && error.code === "TOO_MANY_REQUESTS") {
        break;
      }
      console.warn(`[refresh] no recapture for ${listing.slug}`, error);
    }
  }
  return queued;
};

const listed = and(
  isNull(frontend.removedAt),
  isNotNull(frontend.sourceUrl),
  isNotNull(frontend.commitSha),
  eq(frontend.coverState, "generated")
);

// A recapture asked for by hand: it runs even when the cover already shows the listing's commit,
// and draws from no budget. The unique index on in-review recaptures refuses a second one.
export const recaptureListing = async (db: Database, slug: string) => {
  const [listing] = await db
    .select()
    .from(frontend)
    .where(and(listed, eq(frontend.slug, slug)));
  const recapture = listing && recaptureOf(listing);
  if (!recapture) {
    return "not-found";
  }
  const queued = await db
    .insert(submission)
    .values(recapture)
    .onConflictDoNothing()
    .returning({ id: submission.id });
  return queued.length > 0 ? "queued" : "in-progress";
};

const inProgress = () =>
  new TRPCError({
    code: "CONFLICT",
    message: "This listing is already being updated.",
  });

// Everything a new submission goes through, for a listing: its source's newest commit is checked
// from scratch and becomes what installs, whatever it changed, then it's captured, which verifies it
// on the newest T3 Code release and checks its conflicts again. Its title, description and kind stay
// the owner's. The capture belongs to the owner, so the queue serves it before the recaptures nobody
// waits for.
export const refreshOwnListing = async (
  db: Database,
  token: string,
  listing: Listing,
  userId: string
) => {
  const [running] = await db
    .select({ id: submission.id })
    .from(submission)
    .where(
      and(
        eq(submission.updatesSlug, listing.slug),
        eq(submission.status, "in-review")
      )
    )
    .limit(1);
  if (running) {
    throw inProgress();
  }
  const link = parseGithubLink(listing.sourceUrl ?? "");
  const check = link && (await checkOwnSource(token, listing, link));
  if (!check) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message:
        "This listing's link leads to another frontend or owner on GitHub now. Put its branch or files back, then refresh.",
    });
  }
  const reservation = await reserveRecapture(db, {
    id: userId,
    perDay: OWNER_CAPTURES_PER_DAY,
  });
  const moved = await moveTo(db, listing, link, check);
  await recordCommitDate(
    db,
    listing,
    check.committedAt ? new Date(check.committedAt) : null
  );
  const recapture = recaptureOf(moved, null, userId);
  const queued = recapture
    ? await db
        .insert(submission)
        .values(recapture)
        .onConflictDoNothing()
        .returning({ id: submission.id })
    : [];
  if (queued.length === 0) {
    await refundRecapture(db, reservation);
    throw inProgress();
  }
};

export interface RecaptureState {
  state: "queued" | "running" | "failed";
  reason: string | null;
}

// Where the latest recapture of each listing the query selects stands, unless it succeeded: the
// cover shows that.
export const recaptureStates = async (db: Database, slugs: SQLWrapper) => {
  const rows = await db
    .select({
      slug: submission.updatesSlug,
      coverState: submission.coverState,
      startedAt: submission.captureStartedAt,
      reason: submission.reviewerNote,
      // SQLite reads the other columns from the row that holds the max.
      createdAt: max(submission.createdAt),
    })
    .from(submission)
    .where(inArray(submission.updatesSlug, slugs))
    .groupBy(submission.updatesSlug);
  const states = new Map<string, RecaptureState>();
  for (const { slug, coverState, startedAt, reason } of rows) {
    if (slug && coverState === "failed") {
      states.set(slug, { state: "failed", reason });
    } else if (slug && coverState === "pending") {
      states.set(slug, {
        state: startedAt ? "running" : "queued",
        reason: null,
      });
    }
  }
  return states;
};

// Verifies the catalog on a swept release: every listing the sweep found applying, whose commit
// wasn't built on that release yet, gets a recapture there, most installed first, within the
// release recaptures' daily budget. The hourly refresh queues what's left.
export const queueReleaseRecaptures = async (db: Database, release: string) => {
  const rows = await db
    .select()
    .from(frontend)
    .where(and(listed, isNotNull(frontend.sourceCheck)))
    .orderBy(desc(frontend.installs), asc(frontend.slug));
  const due = rows.filter(
    (row) => row.brokenOn !== release && !verifiedSince(row, release)
  );
  return queueEach(db, due, release, RELEASE_CAPTURES_PER_RUN);
};

// The scheduled refresh: follows the sources checked longest ago, then queues a recapture for
// each listing whose cover shows an older commit than the one it installs, within the refresh's
// own daily budget, and the release recaptures today's budget still allows.
export const refreshListings = async (db: Database, github: GithubAccess) => {
  if (!github.token) {
    return { checked: 0, recaptures: 0, releaseRecaptures: 0 };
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
  const recaptures = await queueEach(db, stale);
  const release = await sweptRelease(db);
  const releaseRecaptures = release
    ? await queueReleaseRecaptures(db, release)
    : 0;
  await startCaptures(db, github);
  return { checked: due.length, recaptures, releaseRecaptures };
};

// A recapture's cover replaces the listing's, unless the author removed it meanwhile. The
// previous cover stays in storage: shared links and social previews may still show it. The kind
// stays the author's. A recapture of the commit that installs proves it works on its release.
export const applyRecapture = (
  db: Database,
  slug: string,
  values: Pick<typeof frontend.$inferInsert, "coverUrl" | "builtFor"> & {
    area: SQL;
    coverCommit: string;
  }
) => {
  const clearedForThisCommit = (column: SQLiteColumn) =>
    sql`case when ${frontend.commitSha} = ${values.coverCommit} then null else ${column} end`;
  return db
    .update(frontend)
    .set({
      ...values,
      coverState: "generated",
      brokenOn: clearedForThisCommit(frontend.brokenOn),
      brokenReason: clearedForThisCommit(frontend.brokenReason),
    })
    .where(and(eq(frontend.slug, slug), isNull(frontend.removedAt)))
    .returning({ slug: frontend.slug });
};
