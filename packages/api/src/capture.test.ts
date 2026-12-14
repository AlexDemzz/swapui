import { readFileSync, readdirSync } from "node:fs";

import { createClient } from "@libsql/client";
import type { Session } from "@swapui/auth";
import type { Database } from "@swapui/db";
import type { SubmissionCheck } from "@swapui/db/catalog-values";
import { relations } from "@swapui/db/relations";
import { user } from "@swapui/db/schema/auth";
import { submission } from "@swapui/db/schema/catalog";
import { TRPCError } from "@trpc/server";
import { and, eq, isNull } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { nextQueuePosition, queuePositions, startCaptures } from "./capture";
import {
  CAPTURE_STARTS_PER_DAY,
  MAX_IN_REVIEW_PER_USER,
  MAX_RUNNING_CAPTURES,
} from "./capture-limits";
import { REFRESH_USER_ID } from "./refresh-listing";
import { appRouter } from "./routers/index";

const MIGRATIONS = `${import.meta.dirname}/../../db/src/migrations/`;
const MINUTE_MS = 60_000;
const github = { token: "test-token", captureRepo: "swapui/test" };

const check: SubmissionCheck = {
  source: "fork-branch",
  commit: "1234567890abcdef1234567890abcdef12345678",
  base: "abcdef1234567890abcdef1234567890abcdef12",
  ownerId: "1",
  forkOf: "pingdotgg/t3code",
  patches: [],
  files: ["apps/web/src/main.tsx"],
  outsideWeb: [],
  manifest: null,
  checkedAt: new Date(0).toISOString(),
};

let db: Database;
let dispatched: string[];

// Every migration the app runs on D1, on an in-memory SQLite database.
const migratedDb = async () => {
  const client = createClient({ url: ":memory:" });
  const folders = readdirSync(MIGRATIONS).toSorted();
  for (const folder of folders) {
    // oxlint-disable-next-line no-await-in-loop -- migrations run in order
    await client.executeMultiple(
      readFileSync(`${MIGRATIONS}${folder}/migration.sql`, "utf-8")
    );
  }
  return drizzle({ client, relations }) as unknown as Database;
};

const addUser = async (id: string) => {
  await db.insert(user).values({ id, name: id, email: `${id}@test.invalid` });
};

const ago = (minutes: number) => new Date(Date.now() - minutes * MINUTE_MS);

interface Row {
  id: string;
  userId: string;
  createdAt: Date;
  captureStartedAt?: Date;
  done?: boolean;
  updatesSlug?: string;
}

const addSubmissions = (rows: Row[]) =>
  db.insert(submission).values(
    rows.map((row) => ({
      id: row.id,
      userId: row.userId,
      owner: "someone",
      repo: "t3code",
      title: row.id,
      check,
      createdAt: row.createdAt,
      captureStartedAt: row.captureStartedAt ?? null,
      coverState: row.done ? ("generated" as const) : ("pending" as const),
      status: row.done ? ("selected" as const) : ("in-review" as const),
      updatesSlug: row.updatesSlug ?? null,
    }))
  );

const inLine = (positions: Map<string, number>) =>
  [...positions].toSorted(([, a], [, b]) => a - b).map(([id]) => id);

const finish = (id: string) =>
  db
    .update(submission)
    .set({ coverState: "generated", status: "selected" })
    .where(eq(submission.id, id));

const queued = async () => {
  const rows = await db
    .select({ id: submission.id })
    .from(submission)
    .where(
      and(
        eq(submission.coverState, "pending"),
        isNull(submission.captureStartedAt)
      )
    )
    .orderBy(submission.createdAt);
  return rows.map((row) => row.id);
};

beforeEach(async () => {
  db = await migratedDb();
  dispatched = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((_url: string, init: RequestInit) => {
      dispatched.push(JSON.parse(String(init.body)).inputs.submission_id);
      return Promise.resolve(new Response(null, { status: 204 }));
    })
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test("the queue serves people in turn, least recently served first, recaptures last", async () => {
  await Promise.all(["alice", "bob", "carol"].map(addUser));
  await addSubmissions([
    // Alice was served an hour ago, Carol two hours ago, Bob never.
    {
      id: "alice-0",
      userId: "alice",
      createdAt: ago(90),
      captureStartedAt: ago(60),
      done: true,
    },
    {
      id: "carol-0",
      userId: "carol",
      createdAt: ago(150),
      captureStartedAt: ago(120),
      done: true,
    },
    {
      id: "recapture",
      userId: REFRESH_USER_ID,
      createdAt: ago(70),
      updatesSlug: "listed",
    },
    { id: "alice-1", userId: "alice", createdAt: ago(50) },
    { id: "alice-2", userId: "alice", createdAt: ago(40) },
    { id: "alice-3", userId: "alice", createdAt: ago(30) },
    { id: "carol-1", userId: "carol", createdAt: ago(20) },
    { id: "bob-1", userId: "bob", createdAt: ago(10) },
    { id: "bob-2", userId: "bob", createdAt: ago(5) },
  ]);

  const expected = [
    "bob-1",
    "carol-1",
    "alice-1",
    "bob-2",
    "alice-2",
    "alice-3",
  ];
  expect(inLine(await queuePositions(db))).toEqual(expected);
  // Someone never served would go right after Bob; Alice's fourth waits for a fourth round.
  await addUser("dave");
  expect(await nextQueuePosition(db, "dave")).toBe(2);
  expect(await nextQueuePosition(db, "alice")).toBe(7);

  await startCaptures(db, github);
  expect(dispatched).toEqual(expected.slice(0, MAX_RUNNING_CAPTURES));
  expect(await queued()).toEqual([
    ...expected.slice(MAX_RUNNING_CAPTURES),
    "recapture",
  ]);

  // A slot frees up: the recapture, behind every person, takes it.
  await finish("bob-1");
  await startCaptures(db, github);
  expect(dispatched.at(-1)).toBe("recapture");
});

test("each round follows the turn of the previous one, even within one drain", async () => {
  // One frozen millisecond for the whole drain: only the strictly later start keeps the turns.
  vi.useFakeTimers({ toFake: ["Date"] });
  await Promise.all(["erin", "frank"].map(addUser));
  // Frank's submissions are all older, yet Erin was never served.
  await addSubmissions([
    {
      id: "frank-0",
      userId: "frank",
      createdAt: ago(300),
      captureStartedAt: ago(200),
      done: true,
    },
    { id: "frank-1", userId: "frank", createdAt: ago(100) },
    { id: "frank-2", userId: "frank", createdAt: ago(99) },
    { id: "erin-1", userId: "erin", createdAt: ago(10) },
    { id: "erin-2", userId: "erin", createdAt: ago(9) },
  ]);
  const positions = inLine(await queuePositions(db));
  expect(positions).toEqual(["erin-1", "frank-1", "erin-2", "frank-2"]);

  await startCaptures(db, github);
  expect(dispatched).toEqual(positions);
});

test("the daily safety net stops claims, and a failed dispatch doesn't count", async () => {
  // Frozen, so the starts seeded as today stay today even across midnight UTC.
  vi.useFakeTimers({ toFake: ["Date"] });
  await Promise.all(["gina", "hugo"].map(addUser));
  const startedToday = Array.from(
    { length: CAPTURE_STARTS_PER_DAY - 1 },
    (_, index): Row => ({
      id: `today-${index}`,
      userId: "gina",
      createdAt: ago(1),
      captureStartedAt: new Date(),
      done: true,
    })
  );
  // Midnight UTC can't be more than a day ago, so these started yesterday.
  const startedYesterday = Array.from({ length: 10 }, (_, index): Row => ({
    id: `yesterday-${index}`,
    userId: "gina",
    createdAt: ago(3000),
    captureStartedAt: ago(24 * 60 + 1),
    done: true,
  }));
  await addSubmissions([...startedToday, ...startedYesterday]);
  await addSubmissions([
    { id: "hugo-1", userId: "hugo", createdAt: ago(2) },
    { id: "hugo-2", userId: "hugo", createdAt: ago(1) },
  ]);

  const error = vi.spyOn(console, "error").mockImplementation(() => null);
  vi.mocked(fetch).mockResolvedValueOnce(
    new Response("Bad credentials", { status: 401 })
  );
  await startCaptures(db, github);
  expect(error).toHaveBeenCalledOnce();
  expect(error.mock.calls[0]?.[0]).toContain("GitHub answered 401");
  // The failed dispatch gave the start back, so one of today's 200 is left, for the oldest.
  expect(await queued()).toEqual(["hugo-1", "hugo-2"]);

  await startCaptures(db, github);
  expect(dispatched.at(-1)).toBe("hugo-1");
  expect(await queued()).toEqual(["hugo-2"]);
});

const allowAll = () => vi.fn(() => Promise.resolve({ success: true }));

const callerFor = (userId: string, limit = allowAll()) =>
  appRouter.createCaller({
    db,
    session: { user: { id: userId } } as unknown as Session,
    github,
    linkCheckLimiter: { limit },
  });

test("someone with the ceiling of submissions in review is refused before GitHub is asked", async () => {
  await addUser("ivan");
  await addSubmissions(
    Array.from({ length: MAX_IN_REVIEW_PER_USER }, (_, index) => ({
      id: `ivan-${index}`,
      userId: "ivan",
      createdAt: ago(index),
    }))
  );
  const limit = allowAll();
  const caller = callerFor("ivan", limit);
  const url = "https://github.com/someone/t3code/tree/next";

  const refusal = await caller.submission
    .inspect({ url })
    .catch((error: unknown) => error);
  expect(refusal).toBeInstanceOf(TRPCError);
  expect(refusal).toMatchObject({
    code: "TOO_MANY_REQUESTS",
    message: `You have ${MAX_IN_REVIEW_PER_USER} frontends waiting or in progress. Send another once one of them is ready.`,
  });
  await expect(
    caller.submission.create({
      url,
      title: "Next frontend",
      description: "One more.",
      slug: "next-frontend",
    })
  ).rejects.toThrow(/waiting or in progress/u);
  expect(fetch).not.toHaveBeenCalled();
  // Refusals that never reach GitHub leave the rate limit untouched.
  expect(limit).not.toHaveBeenCalled();

  // One ready frees a place: the check goes on to GitHub.
  await finish("ivan-0");
  await caller.submission.inspect({ url }).catch(() => null);
  expect(fetch).toHaveBeenCalled();
  expect(limit).toHaveBeenCalledOnce();
});
