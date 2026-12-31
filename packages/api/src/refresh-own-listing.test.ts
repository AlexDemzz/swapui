import type { Session } from "@swapui/auth";
import type { Database } from "@swapui/db";
import type { SubmissionCheck } from "@swapui/db/catalog-values";
import { account, user } from "@swapui/db/schema/auth";
import { captureUsage, frontend, submission } from "@swapui/db/schema/catalog";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { failCapture, startCaptures, utcDay } from "./capture";
import { OWNER_CAPTURES_PER_DAY } from "./capture-limits";
import { planFor } from "./install-plan";
import { publishListing } from "./publish-listing";
import { REFRESH_USER_ID } from "./refresh-listing";
import { recordRelease } from "./release-status";
import { appRouter } from "./routers/index";
import { githubCommit, migratedDb } from "./test-db";

const LISTED = "1".repeat(40);
const PUSHED = "2".repeat(40);
const BASE = "3".repeat(40);
const SLUG = "bots-rail";
const github = { token: "test-token", captureRepo: "swapui/test" };

const check: SubmissionCheck = {
  source: "fork-branch",
  commit: LISTED,
  base: BASE,
  ownerId: "42",
  forkOf: "pingdotgg/t3code",
  patches: [],
  files: ["apps/web/src/old.tsx"],
  outsideWeb: [],
  manifest: null,
  checkedAt: new Date(0).toISOString(),
};

let db: Database;
let head: string;
let changedFile: string;
let dispatched: string[];

const answer = (url: string, init?: RequestInit) => {
  const { pathname } = new URL(url);
  if (pathname.endsWith("/dispatches")) {
    dispatched.push(JSON.parse(String(init?.body)).inputs.submission_id);
    return new Response(null, { status: 204 });
  }
  if (pathname === "/repos/ada/t3code/commits/bots") {
    return Response.json(githubCommit(head));
  }
  if (pathname.includes("/compare/")) {
    return Response.json({
      status: "ahead",
      ahead_by: 1,
      merge_base_commit: { sha: BASE },
      files: [{ filename: changedFile }],
    });
  }
  if (pathname === "/repos/ada/t3code") {
    return Response.json({
      owner: { id: 42 },
      default_branch: "main",
      description: null,
      private: false,
      parent: { full_name: "pingdotgg/t3code" },
    });
  }
  return new Response(null, { status: 404 });
};

const as = (id: string) =>
  appRouter.createCaller({
    db,
    session: { user: { id } } as unknown as Session,
    github,
    linkCheckLimiter: { limit: () => Promise.resolve({ success: true }) },
  });

const listing = async () => {
  const { listings } = await as("ada").listing.mine();
  const [own] = listings;
  if (!own) {
    throw new Error("ada has no listing.");
  }
  return own;
};

const running = async () => {
  const [row] = await db
    .select()
    .from(submission)
    .where(eq(submission.coverState, "pending"));
  if (!row) {
    throw new Error("Nothing is being captured.");
  }
  return row;
};

const addFailedSubmission = (id: string, slug: string) =>
  db.insert(submission).values({
    id,
    userId: "ada",
    owner: "ada",
    repo: "t3code",
    ref: "bots",
    sourceUrl: "https://github.com/ada/t3code/tree/bots",
    sourceKey: "ada/t3code@bots",
    title: "Bots rail",
    description: "What it changes.",
    slug,
    check,
    status: "not-selected",
    coverState: "failed",
    reviewerNote: "build failed: nope",
    captureStartedAt: new Date(),
  });

const addListing = () =>
  db.insert(frontend).values({
    slug: SLUG,
    title: "The owner's title",
    description: "Bots rail",
    kind: "component",
    area: "sidebar",
    scope: "web-only",
    authorHandle: "ada",
    authorGithubId: "42",
    coverUrl: "/covers/old.png",
    coverState: "generated",
    sourceUrl: "https://github.com/ada/t3code/tree/bots",
    sourceKey: "ada/t3code@bots",
    commitSha: LISTED,
    coverCommit: LISTED,
    sourceHead: LISTED,
    sourceCheck: check,
    // Just checked: the hourly refresh and installs would leave it alone.
    sourceCheckedAt: new Date(),
    addedAt: new Date(0),
  });

beforeEach(async () => {
  db = await migratedDb();
  head = PUSHED;
  changedFile = "apps/web/src/new.tsx";
  dispatched = [];
  for (const [id, githubId] of [
    ["ada", "42"],
    ["bob", "43"],
  ] as const) {
    // oxlint-disable-next-line no-await-in-loop -- two rows
    await db.insert(user).values({ id, name: id, email: `${id}@test.invalid` });
    // oxlint-disable-next-line no-await-in-loop -- as above
    await db.insert(account).values({
      id: `${id}-github`,
      accountId: githubId,
      providerId: "github",
      userId: id,
      updatedAt: new Date(),
    });
  }
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string, init?: RequestInit) =>
      Promise.resolve(answer(url, init))
    )
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

test("refreshing a listing installs the newest commit at once and captures it, keeping the owner's details", async () => {
  await addListing();
  await as("ada").listing.refresh({ slug: SLUG });

  expect(await listing()).toMatchObject({
    commitSha: PUSHED,
    changedFiles: ["apps/web/src/new.tsx"],
    title: "The owner's title",
    coverUrl: "/covers/old.png",
    recapture: { state: "running" },
  });
  const capture = await running();
  expect(dispatched).toEqual([capture.id]);
  expect(capture.check.commit).toBe(PUSHED);
  // It shows on the listing, not as a submission of its own.
  expect(await as("ada").submission.mine()).toEqual([]);
  await expect(as("ada").listing.refresh({ slug: SLUG })).rejects.toThrow(
    "already being updated"
  );

  await publishListing(db, "", capture, {
    scene: "thread",
    fullFrame: false,
    changedFiles: 1,
    builtFor: "0.1.18",
  });
  expect(await listing()).toMatchObject({
    coverUrl: `/covers/${capture.id}.png`,
    coverCommit: PUSHED,
    recapture: null,
  });
});

test("a listing that needs a nightly keeps naming it when it moves to a commit no capture has built", async () => {
  const nightly = "0.1.19-nightly.20261231.7058";
  await addListing();
  await recordRelease(db, "0.1.18");
  await db.update(frontend).set({ builtFor: nightly, brokenOn: "0.1.18" });
  await as("ada").listing.refresh({ slug: SLUG });

  const moved = await listing();
  expect(moved.release).toEqual({
    state: "unverified",
    release: "0.1.18",
    lastWorked: null,
    builtOn: { nightly, needs: "0.1.19" },
  });
  expect(planFor(moved)).toMatchObject({
    commit: PUSHED,
    testedOn: null,
    lastBuiltOn: nightly,
  });

  await publishListing(db, "", await running(), {
    scene: "thread",
    fullFrame: false,
    changedFiles: 1,
    builtFor: "0.1.18",
  });
  const built = await listing();
  expect(built.release).toEqual({ state: "works", release: "0.1.18" });
});

test("refreshing without a new push checks and captures the same commit again", async () => {
  await addListing();
  head = LISTED;
  await as("ada").listing.refresh({ slug: SLUG });
  expect(await listing()).toMatchObject({
    commitSha: LISTED,
    changedFiles: ["apps/web/src/new.tsx"],
  });
  expect(dispatched).toHaveLength(1);
});

test("a failed update tells the owner why, and can be refreshed again", async () => {
  await addListing();
  await as("ada").listing.refresh({ slug: SLUG });
  const capture = await running();
  await failCapture(
    db,
    capture.id,
    "nothing visible changed in any demo scene"
  );
  expect(await listing()).toMatchObject({
    recapture: {
      state: "failed",
      reason: "nothing visible changed in any demo scene",
    },
  });
  await as("ada").listing.refresh({ slug: SLUG });
  expect(dispatched).toHaveLength(2);
});

test("a commit the checks refuse leaves the listing as it was and says why", async () => {
  await addListing();
  changedFile = "apps/server/src/main.ts";
  await expect(as("ada").listing.refresh({ slug: SLUG })).rejects.toThrow(
    "apps/server"
  );
  expect(await listing()).toMatchObject({ commitSha: LISTED, recapture: null });
  expect(dispatched).toEqual([]);
});

test("only the owner refreshes a listing, within a daily budget", async () => {
  await addListing();
  await expect(as("bob").listing.refresh({ slug: SLUG })).rejects.toThrow(
    "You have no listing with this name."
  );
  await db.insert(captureUsage).values({
    day: utcDay(),
    userId: "ada",
    captures: OWNER_CAPTURES_PER_DAY,
  });
  await expect(as("ada").listing.refresh({ slug: SLUG })).rejects.toThrow(
    "Refresh this one tomorrow."
  );
  expect(await listing()).toMatchObject({ commitSha: LISTED });
});

test("an owner's update starts before the recaptures nobody asked for", async () => {
  await addListing();
  const recapture = {
    owner: "ada",
    repo: "t3code",
    title: "x",
    check,
    userId: REFRESH_USER_ID,
  };
  await db.insert(submission).values(
    [1, 2, 3, 4].map((n) => ({
      ...recapture,
      id: `running-${n}`,
      updatesSlug: `running-${n}`,
      captureStartedAt: new Date(),
    }))
  );
  await db.insert(submission).values({
    ...recapture,
    id: "waiting",
    updatesSlug: "waiting",
    createdAt: new Date(0),
  });
  await as("ada").listing.refresh({ slug: SLUG });
  expect(await listing()).toMatchObject({ recapture: { state: "queued" } });

  await failCapture(db, "running-1", "The capture was cancelled.");
  await startCaptures(db, github);
  expect(await listing()).toMatchObject({ recapture: { state: "running" } });
});

test("a failed submission goes back in the queue at the newest commit", async () => {
  await addFailedSubmission("first-try", SLUG);
  await as("ada").submission.refresh({ id: "first-try" });
  expect(await as("ada").submission.byId({ id: "first-try" })).toMatchObject({
    status: "in-review",
    coverState: "pending",
    reviewerNote: null,
    check: { commit: PUSHED, files: ["apps/web/src/new.tsx"] },
  });
  expect(dispatched).toEqual(["first-try"]);
  await expect(
    as("ada").submission.refresh({ id: "first-try" })
  ).rejects.toThrow("Only a submission whose preview failed");
});

test("a failed submission whose source got listed meanwhile stays failed", async () => {
  await addFailedSubmission("first-try", "bots-again");
  await addListing();
  await expect(
    as("ada").submission.refresh({ id: "first-try" })
  ).rejects.toMatchObject({ code: "CONFLICT" });
  expect(dispatched).toEqual([]);
});
