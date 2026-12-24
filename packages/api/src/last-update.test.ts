import type { Database } from "@swapui/db";
import type { SubmissionCheck } from "@swapui/db/catalog-values";
import { user } from "@swapui/db/schema/auth";
import { frontend, submission } from "@swapui/db/schema/catalog";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { publishListing } from "./publish-listing";
import { checkBudget, refreshSource } from "./refresh-listing";
import { appRouter } from "./routers/index";
import { githubCommit, migratedDb } from "./test-db";

const LISTED = "1".repeat(40);
const PUSHED = "2".repeat(40);
const LISTED_AT = "2026-11-02T08:30:00Z";
const PUSHED_AT = "2026-12-20T23:45:00Z";
const SLUG = "bots-rail";

const check: SubmissionCheck = {
  source: "fork-branch",
  commit: LISTED,
  committedAt: LISTED_AT,
  base: "3".repeat(40),
  ownerId: "42",
  forkOf: "pingdotgg/t3code",
  patches: [],
  files: ["apps/web/src/main.tsx"],
  outsideWeb: [],
  manifest: null,
  checkedAt: new Date(0).toISOString(),
};

let db: Database;
// GitHub's answer for the listing's branch; the fork's commits all change T3 Code's server, which
// the submission checks refuse.
let branch: () => Response;

const answer = (url: string) => {
  const { pathname, searchParams } = new URL(url);
  if (pathname === "/repos/ada/t3code/commits") {
    return searchParams.get("sha") === "bots"
      ? branch()
      : new Response(null, { status: 404 });
  }
  if (pathname === "/repos/ada/t3code/commits/bots") {
    return Response.json(githubCommit(PUSHED, PUSHED_AT));
  }
  if (pathname.includes("/compare/")) {
    return Response.json({
      status: "ahead",
      ahead_by: 1,
      merge_base_commit: { sha: check.base },
      files: [{ filename: "apps/server/src/main.ts" }],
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

const addListing = (sourceCommittedAt: Date | null) =>
  db.insert(frontend).values({
    slug: SLUG,
    title: "Bots rail",
    description: "Bots rail",
    kind: "component",
    area: "sidebar",
    scope: "web-only",
    authorHandle: "ada",
    authorGithubId: "42",
    coverUrl: "/covers/bots.png",
    coverState: "generated",
    sourceUrl: "https://github.com/ada/t3code/tree/bots",
    sourceKey: "ada/t3code@bots",
    commitSha: LISTED,
    coverCommit: LISTED,
    sourceHead: LISTED,
    sourceCheck: check,
    sourceCommittedAt,
    addedAt: new Date(0),
  });

const refresh = async () => {
  const [listing] = await db
    .select()
    .from(frontend)
    .where(eq(frontend.slug, SLUG));
  if (!listing) {
    throw new Error("The listing wasn't added.");
  }
  await refreshSource(db, "test-token", listing, checkBudget());
};

// As the cards read it.
const cardOf = async (slug: string) => {
  const cards = await appRouter
    .createCaller({
      db,
      session: null,
      github: { token: "", captureRepo: "" },
      linkCheckLimiter: { limit: () => Promise.resolve({ success: true }) },
    })
    .frontend.list();
  const card = cards.find((item) => item.slug === slug);
  return { commit: card?.commitSha, lastUpdate: card?.sourceCommittedAt };
};

beforeEach(async () => {
  db = await migratedDb();
  branch = () => Response.json([githubCommit(LISTED, LISTED_AT)]);
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) => Promise.resolve(answer(url)))
  );
  vi.spyOn(console, "warn").mockReturnValue();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test("a listing from before last updates gets its date at the next refresh, without a new push", async () => {
  await addListing(null);
  expect(await cardOf(SLUG)).toEqual({ commit: LISTED, lastUpdate: null });

  await refresh();
  expect(await cardOf(SLUG)).toEqual({
    commit: LISTED,
    lastUpdate: new Date(LISTED_AT),
  });
});

test("a push the checks refuse still counts as the last update", async () => {
  await addListing(new Date(LISTED_AT));
  branch = () => Response.json([githubCommit(PUSHED, PUSHED_AT)]);

  await refresh();
  expect(await cardOf(SLUG)).toEqual({
    commit: LISTED,
    lastUpdate: new Date(PUSHED_AT),
  });
});

test("the date stays while GitHub is down and goes with a deleted source", async () => {
  await addListing(new Date(LISTED_AT));
  branch = () => new Response(null, { status: 503 });
  await refresh();
  expect(await cardOf(SLUG)).toMatchObject({ lastUpdate: new Date(LISTED_AT) });

  await db
    .update(frontend)
    .set({ sourceCheckedAt: null })
    .where(eq(frontend.slug, SLUG));
  branch = () => new Response(null, { status: 404 });
  await refresh();
  expect(await cardOf(SLUG)).toMatchObject({ lastUpdate: null });
});

test("a new listing is dated as soon as it publishes", async () => {
  await db
    .insert(user)
    .values({ id: "ada", name: "ada", email: "ada@test.invalid" });
  const [item] = await db
    .insert(submission)
    .values({
      id: SLUG,
      userId: "ada",
      owner: "ada",
      repo: "t3code",
      sourceUrl: "https://github.com/ada/t3code/tree/bots",
      sourceKey: "ada/t3code@bots",
      title: "Bots rail",
      description: "What it changes.",
      slug: SLUG,
      check,
      captureStartedAt: new Date(),
    })
    .returning();
  if (!item) {
    throw new Error("The submission wasn't inserted.");
  }
  await publishListing(db, "", item, {
    scene: "thread",
    fullFrame: false,
    changedFiles: 1,
    builtFor: "0.1.17",
  });
  expect(await cardOf(SLUG)).toMatchObject({ lastUpdate: new Date(LISTED_AT) });
});
