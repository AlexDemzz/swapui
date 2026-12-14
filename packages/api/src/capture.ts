import type { Database } from "@swapui/db";
import { captureUsage, submission } from "@swapui/db/schema/catalog";
import { TRPCError } from "@trpc/server";
import { and, asc, eq, gt, isNotNull, isNull, lt, sql } from "drizzle-orm";

import {
  CAPTURES_PER_DAY,
  CAPTURES_PER_USER_PER_DAY,
  CAPTURE_STALE_AFTER_MS,
  MAX_RUNNING_CAPTURES,
} from "./capture-limits";
import type { GithubAccess } from "./github";

const WORKFLOW = "capture.yml";
const STALE_REASON =
  "The preview took too long to build, so we stopped it. Check that your frontend builds, then submit it again.";

export const utcDay = (date = new Date()) => date.toISOString().slice(0, 10);

const isPending = eq(submission.coverState, "pending");
const isRunning = and(isPending, isNotNull(submission.captureStartedAt));
const isQueued = and(isPending, isNull(submission.captureStartedAt));

export const captureUsageToday = async (db: Database, userId: string) => {
  const [usage] = await db
    .select({
      total: sql<number>`coalesce(sum(${captureUsage.captures}), 0)`,
      mine: sql<number>`coalesce(sum(case when ${captureUsage.userId} = ${userId} then ${captureUsage.captures} end), 0)`,
    })
    .from(captureUsage)
    .where(eq(captureUsage.day, utcDay()));
  return { total: usage?.total ?? 0, mine: usage?.mine ?? 0 };
};

export interface CaptureReservation {
  day: string;
  userId: string;
}

// Takes one capture from today's budgets in a single statement, so parallel submissions can't overshoot.
export const reserveCapture = async (
  db: Database,
  userId: string,
  perUser = CAPTURES_PER_USER_PER_DAY
): Promise<CaptureReservation> => {
  const day = utcDay();
  const [, reserved] = await db.batch([
    db
      .insert(captureUsage)
      .values({ day, userId, captures: 0 })
      .onConflictDoNothing(),
    db
      .update(captureUsage)
      .set({ captures: sql`${captureUsage.captures} + 1` })
      .where(
        and(
          eq(captureUsage.day, day),
          eq(captureUsage.userId, userId),
          lt(captureUsage.captures, perUser),
          sql`(select coalesce(sum(${captureUsage.captures}), 0) from ${captureUsage} where ${captureUsage.day} = ${day}) < ${CAPTURES_PER_DAY}`
        )
      )
      .returning({ captures: captureUsage.captures }),
  ]);
  if (reserved.length > 0) {
    return { day, userId };
  }
  const usage = await captureUsageToday(db, userId);
  throw new TRPCError({
    code: "TOO_MANY_REQUESTS",
    message:
      usage.mine >= perUser
        ? `You can send ${perUser} frontends a day. Send this one tomorrow (UTC).`
        : "We've built as many previews as we can for today. Send your frontend tomorrow (UTC).",
  });
};

export const refundCapture = (
  db: Database,
  { day, userId }: CaptureReservation
) =>
  db
    .update(captureUsage)
    .set({ captures: sql`${captureUsage.captures} - 1` })
    .where(
      and(
        eq(captureUsage.day, day),
        eq(captureUsage.userId, userId),
        gt(captureUsage.captures, 0)
      )
    );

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
  if (!response.ok) {
    throw new Error(
      `GitHub answered ${response.status}: ${await response.text()}`
    );
  }
};

const failStaleCaptures = (db: Database) =>
  db
    .update(submission)
    .set({
      coverState: "failed",
      status: "not-selected",
      reviewerNote: STALE_REASON,
    })
    .where(
      and(
        isPending,
        lt(
          submission.captureStartedAt,
          new Date(Date.now() - CAPTURE_STALE_AFTER_MS)
        )
      )
    );

// Claims the oldest queued job in one statement, only while fewer than MAX_RUNNING_CAPTURES run.
const claimNextCapture = async (db: Database) => {
  const oldestQueued = db
    .select({ id: submission.id })
    .from(submission)
    .where(isQueued)
    // People's submissions go before recaptures of listed covers.
    .orderBy(
      sql`${submission.updatesSlug} is not null`,
      asc(submission.createdAt)
    )
    .limit(1);
  const [claimed] = await db
    .update(submission)
    .set({ captureStartedAt: new Date() })
    .where(
      and(
        eq(submission.id, sql`(${oldestQueued})`),
        sql`(select count(*) from ${submission} where ${isRunning}) < ${MAX_RUNNING_CAPTURES}`
      )
    )
    .returning({ id: submission.id });
  return claimed?.id ?? null;
};

const startCapture = async (db: Database, github: GithubAccess, id: string) => {
  try {
    await dispatchCapture(github, id);
  } catch (error) {
    console.error(`[capture] couldn't start ${id}, it stays queued`, error);
    await db
      .update(submission)
      .set({ captureStartedAt: null })
      .where(and(eq(submission.id, id), isPending));
  }
};

// Fails the captures that never reported, then gives queued submissions, oldest first, the free slots.
export const startCaptures = async (db: Database, github: GithubAccess) => {
  await failStaleCaptures(db);
  if (!github.token) {
    console.warn(
      "[capture] SWAPUI_GITHUB_TOKEN isn't set: submissions stay queued."
    );
    return;
  }
  // Each claim is one statement, so parallel claims take distinct jobs and stop at the limit.
  const claimed = await Promise.all(
    Array.from({ length: MAX_RUNNING_CAPTURES }, () => claimNextCapture(db))
  );
  await Promise.all(
    claimed
      .filter((id): id is string => id !== null)
      .map((id) => startCapture(db, github, id))
  );
};

export const runningCapture = async (db: Database, id: string) => {
  const [row] = await db
    .select()
    .from(submission)
    .where(and(eq(submission.id, id), isRunning));
  return row ?? null;
};

export const failCapture = (db: Database, id: string, reason: string) =>
  db
    .update(submission)
    .set({ coverState: "failed", status: "not-selected", reviewerNote: reason })
    .where(and(eq(submission.id, id), isRunning));
