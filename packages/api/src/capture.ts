import type { Database } from "@swapui/db";
import { submission } from "@swapui/db/schema/catalog";
import {
  and,
  count,
  asc,
  eq,
  gte,
  isNotNull,
  isNull,
  lt,
  lte,
  max,
  or,
  sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";

import {
  CAPTURE_STALE_AFTER_MS,
  CAPTURE_STARTS_PER_DAY,
  MAX_RUNNING_CAPTURES,
  MAX_RUNNING_RECAPTURES,
} from "./capture-limits";
import type { GithubAccess } from "./github";
import { markNotWorking } from "./release-status";

const WORKFLOW = "capture.yml";
const STALE_REASON =
  "The preview took too long to build, so we stopped it. Check that your frontend builds, then submit it again.";

export const utcDay = (date = new Date()) => date.toISOString().slice(0, 10);

const startOfUtcDay = (date = new Date()) =>
  new Date(`${utcDay(date)}T00:00:00.000Z`);

const isPending = eq(submission.coverState, "pending");
const isRunning = and(isPending, isNotNull(submission.captureStartedAt));
const isQueued = and(isPending, isNull(submission.captureStartedAt));

// When the submission's author last had a capture start, in ms; null if they never did.
const served = alias(submission, "served");
const lastServedAt = sql<
  number | null
>`(select max(${served.captureStartedAt}) from ${submission} as ${sql.identifier("served")} where ${served.userId} = ${submission.userId})`;

const dispatchCapture = async (github: GithubAccess, id: string) => {
  const response = await fetch(
    `https://api.github.com/repos/${github.captureRepo}/actions/workflows/${WORKFLOW}/dispatches`,
    {
      method: "POST",
      headers: {
        accept: "application/vnd.github+json",
        authorization: `Bearer ${github.token}`,
        "content-type": "application/json",
        "user-agent": "swapui-capture",
        "x-github-api-version": "2022-11-28",
      },
      body: JSON.stringify({ ref: "main", inputs: { submission_id: id } }),
    }
  );
  if (response.ok) {
    return null;
  }
  return `GitHub answered ${response.status}: ${await response.text()}`;
};

// What markNotWorking needs from a failed capture.
const failedRecaptureColumns = {
  id: submission.id,
  updatesSlug: submission.updatesSlug,
  forRelease: submission.forRelease,
  commit: sql<string>`json_extract(${submission.check}, '$.commit')`,
  reason: submission.reviewerNote,
};

const failStaleCaptures = async (db: Database) => {
  const rows = await db
    .update(submission)
    .set({
      coverState: "failed",
      status: "not-selected",
      reviewerNote: STALE_REASON,
    })
    .where(
      and(
        isRunning,
        lt(
          submission.captureStartedAt,
          new Date(Date.now() - CAPTURE_STALE_AFTER_MS)
        )
      )
    )
    .returning(failedRecaptureColumns);
  await markNotWorking(db, rows);
};

// Claims the next queued job in one statement, only while fewer than MAX_RUNNING_CAPTURES run and
// fewer than CAPTURE_STARTS_PER_DAY started today, and a recapture only while fewer than
// MAX_RUNNING_RECAPTURES do, so a slot stays free for people. A dispatch that fails clears its start, so it
// doesn't count. People go before recaptures, and the person served longest ago goes first: someone
// with many submissions waits their turn behind everyone else's next one.
const claimNextCapture = async (db: Database) => {
  const next = db
    .select({ id: submission.id })
    .from(submission)
    .where(isQueued)
    .orderBy(
      sql`${submission.updatesSlug} is not null`,
      sql`${lastServedAt} asc nulls first`,
      asc(submission.createdAt),
      asc(submission.id)
    )
    .limit(1);
  const running = db
    .select({ count: sql`count(*)` })
    .from(submission)
    .where(isRunning);
  const runningRecaptures = db
    .select({ count: sql`count(*)` })
    .from(submission)
    .where(and(isRunning, isNotNull(submission.updatesSlug)));
  const startedToday = db
    .select({ count: sql`count(*)` })
    .from(submission)
    .where(gte(submission.captureStartedAt, startOfUtcDay()));
  // Later than every start before it, so people claimed in the same millisecond keep their turns.
  // Starts more than a second ahead are left out, so one written in the future can't drag every
  // later one along.
  const now = Date.now();
  const latestStart = db
    .select({ at: max(submission.captureStartedAt) })
    .from(submission)
    .where(lte(submission.captureStartedAt, new Date(now + 1000)));
  const [claimed] = await db
    .update(submission)
    .set({
      captureStartedAt: sql`max(${now}, coalesce((${latestStart}), 0) + 1)`,
    })
    .where(
      and(
        eq(submission.id, sql`(${next})`),
        sql`(${running}) < ${MAX_RUNNING_CAPTURES}`,
        sql`(${startedToday}) < ${CAPTURE_STARTS_PER_DAY}`,
        or(
          isNull(submission.updatesSlug),
          sql`(${runningRecaptures}) < ${MAX_RUNNING_RECAPTURES}`
        )
      )
    )
    .returning({ id: submission.id });
  return claimed?.id ?? null;
};

// One claim at a time: each sees the slot and the turn the previous one took.
const claimCaptures = async (
  db: Database,
  claimed: string[] = []
): Promise<string[]> => {
  if (claimed.length >= MAX_RUNNING_CAPTURES) {
    return claimed;
  }
  const id = await claimNextCapture(db);
  return id ? claimCaptures(db, [...claimed, id]) : claimed;
};

const startCapture = async (db: Database, github: GithubAccess, id: string) => {
  const failure = await dispatchCapture(github, id).catch(
    (error: unknown) => `GitHub didn't answer: ${String(error)}`
  );
  if (!failure) {
    return;
  }
  console.error(
    `[capture] couldn't dispatch ${id}, it stays queued. ${failure}`
  );
  await db
    .update(submission)
    .set({ captureStartedAt: null })
    .where(and(eq(submission.id, id), isPending));
};

// Fails the captures that never reported, then gives queued submissions the free slots.
export const startCaptures = async (db: Database, github: GithubAccess) => {
  await failStaleCaptures(db);
  if (!github.token) {
    console.warn(
      "[capture] SWAPUI_GITHUB_TOKEN isn't set: submissions stay queued."
    );
    return;
  }
  const claimed = await claimCaptures(db);
  await Promise.all(claimed.map((id) => startCapture(db, github, id)));
};

export interface QueuedSubmission {
  id: string;
  userId: string;
  createdAt: Date;
  lastServedAt: number | null;
}

const servedEarlier = (a: number | null, b: number | null) => {
  if (a === b) {
    return 0;
  }
  if (a === null) {
    return -1;
  }
  return b === null ? 1 : a - b;
};

const inClaimOrder = (a: QueuedSubmission, b: QueuedSubmission) =>
  servedEarlier(a.lastServedAt, b.lastServedAt) ||
  a.createdAt.getTime() - b.createdAt.getTime() ||
  // SQLite compares ids byte by byte, not by locale.
  (a.id < b.id ? -1 : Number(a.id > b.id));

// The order claimNextCapture starts people's submissions in: each claim moves its author to the
// back, so every round gives one submission to each person waiting, least recently served first.
export const queueOrder = (queued: QueuedSubmission[]) => {
  // A Map keeps the order users first appear in: their turn.
  const byUser = new Map<string, QueuedSubmission[]>();
  for (const row of queued.toSorted(inClaimOrder)) {
    const rows = byUser.get(row.userId);
    if (rows) {
      rows.push(row);
    } else {
      byUser.set(row.userId, [row]);
    }
  }
  const turns = [...byUser.values()];
  const rounds = Math.max(0, ...turns.map((rows) => rows.length));
  return Array.from({ length: rounds }, (_, round) =>
    turns.flatMap((rows) => rows[round] ?? [])
  )
    .flat()
    .map((row) => row.id);
};

const queuedSubmissions = (db: Database): Promise<QueuedSubmission[]> =>
  db
    .select({
      id: submission.id,
      userId: submission.userId,
      createdAt: submission.createdAt,
      lastServedAt,
    })
    .from(submission)
    .where(and(isQueued, isNull(submission.updatesSlug)));

const positionsIn = (queued: QueuedSubmission[]) =>
  new Map(queueOrder(queued).map((id, index) => [id, index + 1]));

// Each queued submission's place in line, from 1. Recaptures wait behind everyone, so they have none.
export const queuePositions = async (db: Database) =>
  positionsIn(await queuedSubmissions(db));

// The place a submission the user sent now would take: 0 when a slot is free and nobody waits.
export const nextQueuePosition = async (db: Database, userId: string) => {
  const [queued, [user], [running]] = await Promise.all([
    queuedSubmissions(db),
    db
      .select({ at: max(submission.captureStartedAt) })
      .from(submission)
      .where(eq(submission.userId, userId)),
    db.select({ count: count() }).from(submission).where(isRunning),
  ]);
  if (queued.length === 0 && (running?.count ?? 0) < MAX_RUNNING_CAPTURES) {
    return 0;
  }
  const next: QueuedSubmission = {
    id: crypto.randomUUID(),
    userId,
    createdAt: new Date(),
    lastServedAt: user?.at?.getTime() ?? null,
  };
  return positionsIn([...queued, next]).get(next.id) ?? 1;
};

export const runningCapture = async (db: Database, id: string) => {
  const [row] = await db
    .select()
    .from(submission)
    .where(and(eq(submission.id, id), isRunning));
  return row ?? null;
};

// A release recapture that fails because of the listing also marks it as not working on that
// release; see markNotWorking.
export const failCapture = async (db: Database, id: string, reason: string) => {
  const rows = await db
    .update(submission)
    .set({ coverState: "failed", status: "not-selected", reviewerNote: reason })
    .where(and(eq(submission.id, id), isRunning))
    .returning(failedRecaptureColumns);
  await markNotWorking(db, rows);
};
