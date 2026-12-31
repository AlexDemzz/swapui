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
  RELEASE_CAPTURES_PER_RUN,
} from "./capture-limits";
import { storeCompat } from "./compat";
import type { CompatReport } from "./compat";
import { capturePlan, planFor } from "./install-plan";
import { publishListing } from "./publish-listing";
import {
  queueReleaseRecaptures,
  recaptureListing,
  refreshListings,
} from "./refresh-listing";
import { compatRelease, currentRelease, recordCompat } from "./release-status";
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
  unreachable: [],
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
        eq(submission.coverState, "pending"),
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
    "ledger-sidebar": {
      state: "broken",
      release: NEW,
      lastWorked: OLD,
      builtOn: null,
    },
    "pinned-models": {
      state: "unverified",
      release: NEW,
      lastWorked: OLD,
      builtOn: null,
    },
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

  await failCapture(
    db,
    job.id,
    "build failed on T3 Code v0.1.17: vite exited with code 1"
  );

  const listing = await listingOf("orca-model-picker");
  expect(listing).toMatchObject({
    coverUrl: "/covers/orca-model-picker.png",
    coverState: "generated",
    removedAt: null,
    builtFor: OLD,
    brokenOn: NEW,
    brokenReason: "build failed on T3 Code v0.1.17: vite exited with code 1",
  });
  const status = await catalogStatus();
  expect(status["orca-model-picker"]).toEqual({
    state: "broken",
    release: NEW,
    lastWorked: OLD,
    builtOn: null,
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
  const [mostInstalled] = slugs;
  const [overBudget, moved] = slugs.slice(RELEASE_CAPTURES_PER_DAY);
  // One listing's source moved: its cover shows an older commit.
  await db
    .update(frontend)
    .set({ coverCommit: "f".repeat(40) })
    .where(eq(frontend.slug, moved ?? ""));
  await storeCompat(db, sweep());

  // Every run queues its share, until the day's budget is used up.
  const runs = RELEASE_CAPTURES_PER_DAY / RELEASE_CAPTURES_PER_RUN;
  for (let run = 0; run < runs; run += 1) {
    // oxlint-disable-next-line no-await-in-loop -- each run follows the previous one
    expect(await queueReleaseRecaptures(db, NEW)).toBe(
      RELEASE_CAPTURES_PER_RUN
    );
  }
  const report = await refreshListings(db, github);

  // The most installed go first; what's left waits for tomorrow's budget.
  expect(report).toMatchObject({ recaptures: 1, releaseRecaptures: 0 });
  const queued = await recapturesQueued();
  expect(queued).toContain(`${mostInstalled}@${NEW}`);
  expect(queued).not.toContain(`${overBudget}@${NEW}`);
  expect(queued).toContain(`${moved}@null`);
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
    builtOn: null,
  });
  // A run --only one listing marks only that one.
  expect(status["pinned-models"]).toEqual({ state: "works", release: NEW });
});

test("a listing's own check takes back a mark an earlier sweep made on the same release", async () => {
  await addListing("icon-pack", { builtFor: NEW });
  await addListing("pinned-models", { builtFor: NEW });
  await storeCompat(db, sweep({ broken: ["icon-pack", "pinned-models"] }));

  await storeCompat(
    db,
    sweep({ only: "icon-pack", broken: ["pinned-models"] })
  );

  const status = await catalogStatus();
  expect(status["icon-pack"]).toEqual({ state: "works", release: NEW });
  expect(status["pinned-models"]).toMatchObject({ state: "broken" });
});

test("a listing's own check keeps the mark of a build that failed on the release", async () => {
  await addListing("orca-model-picker");
  await storeCompat(db, sweep());
  await queueReleaseRecaptures(db, NEW);
  const job = await startedRecapture("orca-model-picker");
  await failCapture(db, job.id, "build failed on T3 Code v0.1.17: vite failed");

  await storeCompat(db, sweep({ only: "orca-model-picker" }));

  expect(await listingOf("orca-model-picker")).toMatchObject({ brokenOn: NEW });
});

test("a failure that names a malformed release marks nothing", async () => {
  await addListing("orca-model-picker");
  await storeCompat(db, sweep());
  await queueReleaseRecaptures(db, NEW);
  const job = await startedRecapture("orca-model-picker");

  await failCapture(db, job.id, "build failed on T3 Code v00.1.17: forged");

  const status = await catalogStatus();
  expect(status["orca-model-picker"]).toMatchObject({ state: "unverified" });
});

const failedAttempts = (slug: string) =>
  db
    .select({ id: submission.id, note: submission.reviewerNote })
    .from(submission)
    .where(
      and(eq(submission.updatesSlug, slug), eq(submission.coverState, "failed"))
    );

const startedHoursAgo = (id: string, hours: number) =>
  db
    .update(submission)
    .set({ captureStartedAt: new Date(Date.now() - hours * 3_600_000) })
    .where(eq(submission.id, id));

test("a listing whose patches couldn't be downloaded isn't marked, and gets its recapture", async () => {
  await addListing("ledger-sidebar");
  await addListing("orca-model-picker");

  await storeCompat(
    db,
    sweep({ broken: ["orca-model-picker"], unreachable: ["ledger-sidebar"] })
  );
  await queueReleaseRecaptures(db, NEW);

  const status = await catalogStatus();
  expect(status["ledger-sidebar"]).toEqual({
    state: "unverified",
    release: NEW,
    lastWorked: OLD,
    builtOn: null,
  });
  expect(status["orca-model-picker"]).toMatchObject({ state: "broken" });
  expect(await recapturesQueued()).toEqual([`ledger-sidebar@${NEW}`]);
});

test("a release recapture that times out is tried once more after an hour, and only a second failure marks the listing", async () => {
  await addListing("pinned-models");
  await storeCompat(db, sweep());
  await queueReleaseRecaptures(db, NEW);
  const first = await startedRecapture("pinned-models");

  // Past the capture timeout, the queue fails it as stale.
  await startedHoursAgo(first.id, 2);
  await startCaptures(db, github);
  expect(await failedAttempts("pinned-models")).toHaveLength(1);
  expect(await listingOf("pinned-models")).toMatchObject({ brokenOn: null });

  expect(await queueReleaseRecaptures(db, NEW)).toBe(1);
  const second = await startedRecapture("pinned-models");
  await failCapture(db, second.id, "GitHub answered 502");

  expect(await listingOf("pinned-models")).toMatchObject({
    brokenOn: NEW,
    brokenReason: "GitHub answered 502",
  });
  // No third try on this commit and release.
  expect(await queueReleaseRecaptures(db, NEW)).toBe(0);
});

test("a release recapture that failed less than an hour ago isn't tried again yet", async () => {
  await addListing("pinned-models");
  await storeCompat(db, sweep());
  await queueReleaseRecaptures(db, NEW);
  const first = await startedRecapture("pinned-models");

  await failCapture(
    db,
    first.id,
    "The capture stopped before it could report a result."
  );

  expect(await listingOf("pinned-models")).toMatchObject({ brokenOn: null });
  expect(await queueReleaseRecaptures(db, NEW)).toBe(0);
});

test("a patch that doesn't apply marks the listing at once, on the release the capture built on", async () => {
  await addListing("ledger-sidebar");
  await storeCompat(db, sweep());
  await queueReleaseRecaptures(db, NEW);
  const job = await startedRecapture("ledger-sidebar");

  // A newer release came out between the sweep and the capture.
  await failCapture(
    db,
    job.id,
    "patch doesn't apply to T3 Code v0.1.18: AlexDemzz/t3code"
  );

  expect(await listingOf("ledger-sidebar")).toMatchObject({
    brokenOn: "0.1.18",
  });
});

test("a listing whose commit moved since its cover only claims the release it last worked on for that commit", async () => {
  await addListing("ledger-sidebar");
  await db
    .update(frontend)
    .set({ commitSha: "f".repeat(40), brokenOn: NEW })
    .where(eq(frontend.slug, "ledger-sidebar"));
  await storeCompat(db, sweep({ only: "ledger-sidebar" }));

  const status = await catalogStatus();
  expect(status["ledger-sidebar"]).toEqual({
    state: "broken",
    release: NEW,
    lastWorked: null,
    builtOn: null,
  });
});

test("a capture on a pre-release never becomes the release listings are verified against", async () => {
  await addListing("pinned-models");
  await storeCompat(db, sweep());
  await queueReleaseRecaptures(db, NEW);
  const job = await startedRecapture("pinned-models");

  await publishListing(db, "token", job, {
    scene: "thread",
    fullFrame: false,
    reskin: false,
    changedFiles: 2,
    region: "sidebar",
    sceneArea: "thread",
    builtFor: "0.1.18-nightly.20261220",
  });

  expect(await currentRelease(db)).toBe(NEW);
});

// The author pushed: the listing installs a commit its cover doesn't show yet.
const startedSourceRecapture = async (slug: string) => {
  await db
    .update(frontend)
    .set({ coverCommit: "e".repeat(40) })
    .where(eq(frontend.slug, slug));
  await refreshListings(db, github);
  return startedRecapture(slug);
};

const NIGHTLY = "0.1.18-nightly.20261221.6587";
const FAILED_ON_STABLE =
  "build failed on T3 Code v0.1.17: vite exited with code 1";

test("a recapture after the author pushed that doesn't build on the release marks the listing on it", async () => {
  await addListing("ledger-sidebar");
  await storeCompat(db, sweep());
  const job = await startedSourceRecapture("ledger-sidebar");

  await failCapture(db, job.id, FAILED_ON_STABLE);

  expect(await listingOf("ledger-sidebar")).toMatchObject({
    brokenOn: NEW,
    brokenReason: FAILED_ON_STABLE,
  });
  const status = await catalogStatus();
  expect(status["ledger-sidebar"]).toEqual({
    state: "broken",
    release: NEW,
    lastWorked: null,
    builtOn: null,
  });
});

test("a recapture after a push that fails on a release listings aren't verified against yet marks nothing", async () => {
  await addListing("ledger-sidebar");
  await storeCompat(db, sweep());
  const job = await startedSourceRecapture("ledger-sidebar");

  await failCapture(
    db,
    job.id,
    "build failed on T3 Code v0.1.18: vite exited with code 1"
  );

  expect(await listingOf("ledger-sidebar")).toMatchObject({ brokenOn: null });
});

test("a listing built on a nightly of the next release says so until that release ships", async () => {
  await addListing("summit-shell");
  await storeCompat(db, sweep());
  const job = await startedSourceRecapture("summit-shell");

  await publishListing(db, "token", job, {
    scene: "thread",
    fullFrame: true,
    reskin: false,
    changedFiles: 74,
    region: "sidebar",
    sceneArea: "thread",
    builtFor: NIGHTLY,
  });

  const onNightly = await catalogStatus();
  expect(onNightly["summit-shell"]).toEqual({
    state: "nightly",
    release: NEW,
    nightly: NIGHTLY,
    needs: "0.1.18",
  });
  // The CLI tells someone on the release it failed on what it was tested on, not that the
  // author's branch is behind.
  const listing = await listingOf("summit-shell");
  if (!listing) {
    throw new Error("summit-shell isn't listed");
  }
  expect(planFor(listing)).toMatchObject({
    testedOn: NIGHTLY,
    brokenOn: null,
  });
  // Building it on the release it doesn't build on again would only fail again.
  expect(await queueReleaseRecaptures(db, NEW)).toBe(0);

  // Its compat check runs on that nightly: a listing the CLI can't apply there works nowhere.
  await storeCompat(
    db,
    sweep({ only: "summit-shell", broken: ["summit-shell"] })
  );
  const refused = await catalogStatus();
  expect(refused["summit-shell"]).toEqual({
    state: "broken",
    release: NEW,
    lastWorked: null,
    builtOn: { nightly: NIGHTLY, needs: "0.1.18" },
  });

  await storeCompat(db, sweep({ t3Version: "0.1.18" }));
  const shipped = await catalogStatus();
  expect(shipped["summit-shell"]).toEqual({
    state: "unverified",
    release: "0.1.18",
    lastWorked: null,
    builtOn: null,
  });
  await queueReleaseRecaptures(db, "0.1.18");
  expect(await recapturesQueued()).toContain("summit-shell@0.1.18");
});

test("a mark on a release only names a nightly that comes after it", async () => {
  await addListing("ledger-sidebar", { builtFor: "0.1.17-nightly.20261201.1" });
  await addListing("pinned-models");
  await db.update(frontend).set({ brokenOn: NEW });
  await db
    .update(frontend)
    .set({ builtFor: null })
    .where(eq(frontend.slug, "pinned-models"));
  await storeCompat(db, sweep());

  const broken = {
    state: "broken",
    release: NEW,
    lastWorked: null,
    builtOn: null,
  };
  expect(await catalogStatus()).toEqual({
    "ledger-sidebar": broken,
    "pinned-models": broken,
  });
});

// The Plugins listing once its description's migration ran on a changed row.
const pluginsAfter = async (sql: string) => {
  db = await migratedDb({ migration: "_plugins_description", sql });
  return listingOf("plugins");
};

test("the Plugins migration rewrites its seeded description and leaves an edited one", async () => {
  const moved = await pluginsAfter(
    "UPDATE frontend SET commit_sha = 'moved', built_for = NULL WHERE slug = 'plugins'"
  );
  expect(moved?.description).toContain(
    "JavaScript plugins get full app access once you accept them"
  );
  expect(moved).toMatchObject({ commitSha: "moved", builtFor: null });

  const edited = await pluginsAfter(
    "UPDATE frontend SET description = 'Mine.' WHERE slug = 'plugins'"
  );
  expect(edited?.description).toBe("Mine.");
});

test("the migration keeps reading the conflicts compat stored before it", async () => {
  db = await migratedDb({
    migration: "_release_status",
    sql: `
      INSERT INTO frontend (slug, title, description, kind, area, scope, author_handle, added_at)
        VALUES ('left-rail', 'l', 'l', 'component', 'sidebar', 'web-only', 'ada', 0),
               ('right-rail', 'r', 'r', 'component', 'sidebar', 'web-only', 'ada', 0);
      INSERT INTO frontend_conflict (a, b, t3_version, checked_at)
        VALUES ('left-rail', 'right-rail', '0.1.17', 1000);
    `,
  });

  expect(await compatRelease(db)).toBe("0.1.17");
});

test("a recapture asked for by hand runs on a cover that's up to date, one at a time", async () => {
  await addListing("profiles", { builtFor: NEW });

  expect(await recaptureListing(db, "profiles")).toBe("queued");
  expect(await recaptureListing(db, "profiles")).toBe("in-progress");
  const recapture = await startedRecapture("profiles");
  expect(capturePlan(recapture)).toMatchObject({ slug: "profiles" });

  await failCapture(
    db,
    recapture.id,
    "The capture took longer than 25 minutes."
  );
  expect(await recaptureListing(db, "profiles")).toBe("queued");
  expect(await recaptureListing(db, "no-such-listing")).toBe("not-found");
});
