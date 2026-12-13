import type { Database } from "@swapui/db";
import { captureUsage, submission } from "@swapui/db/schema/catalog";
import { TRPCError } from "@trpc/server";
import { and, asc, count, eq, isNotNull, isNull, lt, sql } from "drizzle-orm";

import {
  CAPTURES_PER_DAY,
  CAPTURES_PER_USER_PER_DAY,
  CAPTURE_STALE_AFTER_MS,
  MAX_RUNNING_CAPTURES,
} from "./capture-limits";

export interface CaptureDispatch {
  /** GitHub token allowed to dispatch workflows on `repo`. Empty leaves captures queued. */
  token: string;
  repo: string;
}

const WORKFLOW = "capture.yml";
const STALE_REASON =
  "The preview took too long to build, so we stopped it. Check that your frontend builds, then submit it again.";

const utcDay = (date = new Date()) => date.toISOString().slice(0, 10);

const isPending = eq(submission.coverState, "pending");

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

export const assertCaptureBudget = async (db: Database, userId: string) => {
  const usage = await captureUsageToday(db, userId);
  if (usage.mine >= CAPTURES_PER_USER_PER_DAY) {
    throw new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message: `You can send ${CAPTURES_PER_USER_PER_DAY} frontends a day. Send this one tomorrow (UTC).`,
    });
  }
  if (usage.total >= CAPTURES_PER_DAY) {
    throw new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message:
        "We've built as many previews as we can for today. Send your frontend tomorrow (UTC).",
    });
  }
};

export const countCapture = (db: Database, userId: string) =>
  db
    .insert(captureUsage)
    .values({ day: utcDay(), userId, captures: 1 })
    .onConflictDoUpdate({
      target: [captureUsage.day, captureUsage.userId],
      set: { captures: sql`${captureUsage.captures} + 1` },
    });

const dispatchCapture = async (dispatch: CaptureDispatch, id: string) => {
  const response = await fetch(
    `https://api.github.com/repos/${dispatch.repo}/actions/workflows/${WORKFLOW}/dispatches`,
    {
      method: "POST",
      headers: {
        accept: "application/vnd.github+json",
        authorization: `Bearer ${dispatch.token}`,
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

const startCapture = async (
  db: Database,
  dispatch: CaptureDispatch,
  id: string
) => {
  const [claimed] = await db
    .update(submission)
    .set({ captureStartedAt: new Date() })
    .where(and(eq(submission.id, id), isNull(submission.captureStartedAt)))
    .returning({ id: submission.id });
  if (!claimed) {
    return;
  }
  try {
    await dispatchCapture(dispatch, id);
  } catch (error) {
    console.error(`[capture] couldn't start ${id}, it stays queued`, error);
    await db
      .update(submission)
      .set({ captureStartedAt: null })
      .where(eq(submission.id, id));
  }
};

// Gives queued submissions, oldest first, the capture slots that are free.
export const startCaptures = async (
  db: Database,
  dispatch: CaptureDispatch
) => {
  await failStaleCaptures(db);
  if (!dispatch.token) {
    console.warn(
      "[capture] CAPTURE_DISPATCH_TOKEN isn't set: submissions stay queued."
    );
    return;
  }
  const [running] = await db
    .select({ jobs: count() })
    .from(submission)
    .where(and(isPending, isNotNull(submission.captureStartedAt)));
  const free = MAX_RUNNING_CAPTURES - (running?.jobs ?? 0);
  if (free <= 0) {
    return;
  }
  const queued = await db
    .select({ id: submission.id })
    .from(submission)
    .where(and(isPending, isNull(submission.captureStartedAt)))
    .orderBy(asc(submission.createdAt))
    .limit(free);

  await Promise.all(queued.map(({ id }) => startCapture(db, dispatch, id)));
};

export const runningCapture = async (db: Database, id: string) => {
  const [row] = await db
    .select()
    .from(submission)
    .where(
      and(
        eq(submission.id, id),
        isPending,
        isNotNull(submission.captureStartedAt)
      )
    );
  return row ?? null;
};

export const failCapture = (db: Database, id: string, reason: string) =>
  db
    .update(submission)
    .set({ coverState: "failed", status: "not-selected", reviewerNote: reason })
    .where(eq(submission.id, id));
