import { createHash } from "node:crypto";

import type { Database } from "@swapui/db";
import type { SubmissionCheck } from "@swapui/db/catalog-values";
import { user } from "@swapui/db/schema/auth";
import {
  frontend,
  frontendConflict,
  submission,
} from "@swapui/db/schema/catalog";
import { and, eq, isNotNull } from "drizzle-orm";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { failCapture, startCaptures } from "./capture";
import {
  MAX_RUNNING_CAPTURES,
  MAX_RUNNING_RECAPTURES,
  RELEASE_CAPTURES_PER_DAY,
} from "./capture-limits";
import { storeCompat } from "./compat";
import type { CompatReport } from "./compat";
import { publishListing } from "./publish-listing";
import { queueReleaseRecaptures, refreshListings } from "./refresh-listing";
import { recordCompat } from "./release-status";
import { appRouter } from "./routers/index";
import { migratedDb } from "./test-db";

const OLD = "0.1.16";
const NEW = "0.1.17";
const github = { token: "test-token", captureRepo: "swapui/test" };

let db: Database;
let dispatched: string[];

const commitOf = (slug: string) =>
  createHash("sha1").update(slug).digest("hex");

const checkOf = (slug: string): SubmissionCheck => ({
  source: "fork-branch",
  commit: commitOf(slug),
  base: "abcdef1234567890abcdef1234567890abcdef12",
  ownerId: "42",
  forkOf: "pingdotgg/t3code",
  patches: [],
  files: ["apps/web/src/main.tsx"],
  outsideWeb: [],
  manifest: null,
  checkedAt: new Date(0).toISOString(),
});

// A listing built on a release, at the commit it installs, its source checked just now so the
// refresh asks GitHub nothing.
const addListing = (
  slug: string,
  {
    builtFor = OLD,
    installs = 0,
  }: { builtFor?: string; installs?: number } = {}
) =>
  db.insert(frontend).values({
    slug,
    title: slug,
    description: slug,
    kind: "component",
    area: "sidebar",
    scope: "web-only",
    authorHandle: "ada",
    authorGithubId: "42",
    coverUrl: `/covers/${slug}.png`,
    coverState: "generated",
    sourceUrl: `https://github.com/ada/t3code/tree/${slug}`,
    sourceKey: `ada/t3code@${slug}`,
    commitSha: commitOf(slug),
    coverCommit: commitOf(slug),
    sourceHead: commitOf(slug),
    sourceCheck: checkOf(slug),
    sourceCheckedAt: new Date(),
    builtFor,
    installs,
    changedFiles: ["apps/web/src/main.tsx"],
    patchUrls: [
      `https://github.com/pingdotgg/t3code/compare/x...ada:t3code:${slug}.diff`,
    ],
    addedAt: new Date(0),
  });

const sweep = (fields: Partial<CompatReport> = {}): CompatReport => ({
  t3Version: NEW,
  checkedAt: new Date().toISOString(),
  only: null,
  tested: 0,
  broken: [],
  conflicts: [],
  ...fields,
});

const recapturesQueued = async () => {
  const rows = await db
    .select({ slug: submission.updatesSlug, forRelease: submission.forRelease })
    .from(submission)
    .where(isNotNull(submission.updatesSlug));
  return rows.map((row) => `${row.slug}@${row.forRelease}`).toSorted();
};

const listingOf = async (slug: string) => {
  const [row] = await db.select().from(frontend).where(eq(frontend.slug, slug));
  return row;
};

// The migrations seed demo listings; only the ones a test adds count.
const catalogStatus = async () => {
  const rows = await appRouter
    .createCaller({
      db,
      session: null,
      github,
      linkCheckLimiter: { limit: () => Promise.resolve({ success: true }) },
    })
    .frontend.list();
  return Object.fromEntries(
    rows
      .filter((row) => row.sourceUrl?.startsWith("https://github.com/ada/"))
      .map((row) => [row.slug, row.release])
  );
};

const startedRecapture = async (slug: string) => {
  await startCaptures(db, github);
  const [row] = await db
    .select()
    .from(submission)
    .where(
      and(
        eq(submission.updatesSlug, slug),
        isNotNull(submission.captureStartedAt)
      )
    );
  if (!row) {
    throw new Error(`No running recapture of ${slug}.`);
  }
  return row;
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
  vi.unstubAllGlobals();
});

test("a sweep marks the listings that don't apply and recaptures only the ones that do and weren't built on it", async () => {
  await addListing("ledger-sidebar");
  await addListing("pinned-models");
  await addListing("fresh-theme", { builtFor: NEW });

  await storeCompat(db, sweep({ broken: ["ledger-sidebar"] }));
  const queued = await queueReleaseRecaptures(db, NEW);

  expect(queued).toBe(1);
  expect(await recapturesQueued()).toEqual([`pinned-models@${NEW}`]);
  expect(await catalogStatus()).toEqual({
    "ledger-sidebar": { state: "broken", release: NEW, lastWorked: OLD },
    "pinned-models": { state: "unverified", release: NEW },
    "fresh-theme": { state: "works", release: NEW },
  });
  // Queued once per commit and release, however often the refresh asks.
  expect(await queueReleaseRecaptures(db, NEW)).toBe(0);
});

test("a failed release recapture keeps the listing and its cover, and tells the author why", async () => {
  await addListing("orca-model-picker");
  await storeCompat(db, sweep());
  await queueReleaseRecaptures(db, NEW);
  const job = await startedRecapture("orca-model-picker");

  await failCapture(db, job.id, "build failed: vite exited with code 1");

  const listing = await listingOf("orca-model-picker");
  expect(listing).toMatchObject({
    coverUrl: "/covers/orca-model-picker.png",
    coverState: "generated",
    removedAt: null,
    builtFor: OLD,
    brokenOn: NEW,
    brokenReason: "build failed: vite exited with code 1",
  });
  const status = await catalogStatus();
  expect(status["orca-model-picker"]).toEqual({
    state: "broken",
    release: NEW,
    lastWorked: OLD,
  });
});

test("a successful release recapture moves the listing to the release, with its new cover", async () => {
  await addListing("pinned-models");
  await storeCompat(db, sweep());
  await queueReleaseRecaptures(db, NEW);
  const job = await startedRecapture("pinned-models");

  const published = await publishListing(db, "token", job, {
    scene: "thread",
    fullFrame: false,
    reskin: false,
    changedFiles: 2,
    region: "sidebar",
    sceneArea: "thread",
    builtFor: NEW,
  });

  expect(published).toEqual({ slug: "pinned-models" });
  expect(await listingOf("pinned-models")).toMatchObject({
    builtFor: NEW,
    coverUrl: `/covers/${job.id}.png`,
    brokenOn: null,
  });
  const status = await catalogStatus();
  expect(status["pinned-models"]).toEqual({
    state: "works",
    release: NEW,
  });
});

test("release recaptures keep to their daily budget, apart from the refresh's", async () => {
  const slugs = Array.from(
    { length: RELEASE_CAPTURES_PER_DAY + 2 },
    (_, index) => `listing-${String(index).padStart(3, "0")}`
  );
  for (const slug of slugs) {
    // oxlint-disable-next-line no-await-in-loop -- a few rows, in order
    await addListing(slug, { installs: slugs.length - slugs.indexOf(slug) });
  }
  // One listing's source moved: its cover shows an older commit.
  await db
    .update(frontend)
    .set({ coverCommit: "f".repeat(40) })
    .where(eq(frontend.slug, "listing-051"));
  await storeCompat(db, sweep());

  expect(await queueReleaseRecaptures(db, NEW)).toBe(RELEASE_CAPTURES_PER_DAY);
  const report = await refreshListings(db, github);

  // The most installed go first; what's left waits for tomorrow's budget.
  expect(report).toMatchObject({ recaptures: 1, releaseRecaptures: 0 });
  const queued = await recapturesQueued();
  expect(queued).toContain(`listing-000@${NEW}`);
  expect(queued).not.toContain(`listing-050@${NEW}`);
  expect(queued).toContain("listing-051@null");
});

test("recaptures leave capture slots free for people's submissions", async () => {
  for (const slug of [
    "a-one",
    "a-two",
    "a-three",
    "a-four",
    "a-five",
    "a-six",
  ]) {
    // oxlint-disable-next-line no-await-in-loop -- a few rows, in order
    await addListing(slug);
  }
  await storeCompat(db, sweep());
  await queueReleaseRecaptures(db, NEW);

  await startCaptures(db, github);
  expect(dispatched).toHaveLength(MAX_RUNNING_RECAPTURES);

  await db
    .insert(user)
    .values({ id: "ada", name: "ada", email: "ada@test.invalid" });
  await db.insert(submission).values({
    id: "ada-first",
    userId: "ada",
    owner: "ada",
    repo: "t3code",
    title: "First",
    check: checkOf("ada-first"),
  });
  await startCaptures(db, github);

  expect(dispatched).toContain("ada-first");
  expect(dispatched.length).toBeLessThanOrEqual(MAX_RUNNING_CAPTURES);
});

test("installs and the builder only read the conflicts checked on the release compat last reported on", async () => {
  await addListing("left-rail");
  await addListing("right-rail");
  await db.insert(frontendConflict).values({
    a: "left-rail",
    b: "right-rail",
    t3Version: OLD,
    checkedAt: new Date(),
  });
  // A compat run on the new release reported, and the old release's rows are still there.
  await recordCompat(db, NEW, { at: new Date(), sweep: false });
  const caller = appRouter.createCaller({
    db,
    session: null,
    github,
    linkCheckLimiter: { limit: () => Promise.resolve({ success: true }) },
  });
  const conflictsOf = async () => {
    const plan = await caller.frontend.installPlan({
      slugs: ["left-rail", "right-rail"],
    });
    return plan.map((item) => item.conflictsWith);
  };

  expect(await conflictsOf()).toEqual([[], []]);
  expect(
    await caller.frontend.available({ step: "sidebar", picks: ["left-rail"] })
  ).toContain("right-rail");

  await storeCompat(
    db,
    sweep({
      only: "left-rail",
      conflicts: [{ a: "left-rail", b: "right-rail" }],
    })
  );

  expect(await conflictsOf()).toEqual([["right-rail"], ["left-rail"]]);
});

test("a listing that builds in its capture but doesn't apply the way the CLI applies it shows so", async () => {
  await addListing("icon-pack", { builtFor: NEW });
  await addListing("pinned-models", { builtFor: NEW });

  await storeCompat(
    db,
    sweep({ only: "icon-pack", broken: ["icon-pack", "pinned-models"] })
  );

  const status = await catalogStatus();
  expect(status["icon-pack"]).toEqual({
    state: "broken",
    release: NEW,
    lastWorked: NEW,
  });
  // A run --only one listing marks only that one.
  expect(status["pinned-models"]).toEqual({ state: "works", release: NEW });
});
