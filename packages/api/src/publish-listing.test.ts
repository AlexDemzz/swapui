import type { Session } from "@swapui/auth";
import type { Database } from "@swapui/db";
import type {
  FrontendKind,
  ReplaceableArea,
  SubmissionCheck,
} from "@swapui/db/catalog-values";
import { account, user } from "@swapui/db/schema/auth";
import { frontend, submission } from "@swapui/db/schema/catalog";
import { eq } from "drizzle-orm";
import { beforeEach, expect, test } from "vitest";

import { publishListing } from "./publish-listing";
import type { CaptureResult } from "./publish-listing";
import { appRouter } from "./routers/index";
import { LINK_A_BRANCH } from "./submission-input";
import { frontendManifest } from "./t3-frontend";
import { migratedDb } from "./test-db";

const OWNER_ID = "42";

const check: SubmissionCheck = {
  source: "fork-branch",
  commit: "1234567890abcdef1234567890abcdef12345678",
  base: "abcdef1234567890abcdef1234567890abcdef12",
  ownerId: OWNER_ID,
  forkOf: "pingdotgg/t3code",
  patches: [],
  files: ["apps/web/src/main.tsx"],
  outsideWeb: [],
  manifest: null,
  checkedAt: new Date(0).toISOString(),
};

const recoloured: CaptureResult = {
  scene: "thread",
  fullFrame: true,
  reskin: true,
  changedFiles: 4,
  region: null,
  sceneArea: "thread",
  builtFor: "0.1.16",
};

const sidebarChange: CaptureResult = {
  ...recoloured,
  fullFrame: true,
  reskin: false,
  region: "sidebar",
};

let db: Database;

beforeEach(async () => {
  db = await migratedDb();
  await db
    .insert(user)
    .values({ id: "ada", name: "ada", email: "ada@test.invalid" });
});

const submit = async (
  id: string,
  declared: {
    kind?: FrontendKind | null;
    replaces?: ReplaceableArea[];
    updatesSlug?: string;
  } = {}
) => {
  const [row] = await db
    .insert(submission)
    .values({
      id,
      userId: "ada",
      owner: "ada",
      repo: "t3code",
      sourceUrl: `https://github.com/ada/t3code/tree/${id}`,
      sourceKey: `ada/t3code@${id}`,
      title: `Listing ${id}`,
      description: "What it changes.",
      slug: declared.updatesSlug ? null : id,
      kind: declared.kind ?? null,
      replaces: declared.replaces ?? null,
      updatesSlug: declared.updatesSlug ?? null,
      check,
      captureStartedAt: new Date(),
    })
    .returning();
  if (!row) {
    throw new Error("The submission wasn't inserted.");
  }
  return row;
};

const listingOf = async (slug: string) => {
  const [row] = await db
    .select({
      kind: frontend.kind,
      area: frontend.area,
      replaces: frontend.replaces,
    })
    .from(frontend)
    .where(eq(frontend.slug, slug));
  return row;
};

const publish = async (
  id: string,
  result: CaptureResult,
  declared: Parameters<typeof submit>[1] = {}
) => {
  const published = await publishListing(
    db,
    "token",
    await submit(id, declared),
    result
  );
  expect(published).not.toHaveProperty("error");
  return published;
};

test("the author's kind wins over the capture's suggestion, and a Layout keeps what it replaces", async () => {
  await publish("shell", recoloured, {
    kind: "layout",
    replaces: ["sidebar"],
  });
  expect(await listingOf("shell")).toEqual({
    kind: "layout",
    area: "thread",
    replaces: ["sidebar"],
  });
});

test("without a declared kind, only a recoloured page becomes a Theme", async () => {
  await publish("nord", recoloured);
  await publish("rail", sidebarChange);
  expect(await listingOf("nord")).toEqual({
    kind: "whole-ui",
    area: "reskin",
    replaces: null,
  });
  // As wide as the page, but not recoloured: a sidebar, not a theme.
  expect(await listingOf("rail")).toEqual({
    kind: "component",
    area: "sidebar",
    replaces: null,
  });
});

test("a recapture never changes the kind, and keeps a Theme's area", async () => {
  await publish("shell", sidebarChange, {
    kind: "layout",
    replaces: ["sidebar"],
  });
  await publish("nord", recoloured);

  await publish("shell-again", recoloured, { updatesSlug: "shell" });
  await publish("nord-again", sidebarChange, { updatesSlug: "nord" });

  expect(await listingOf("shell")).toEqual({
    kind: "layout",
    area: "thread",
    replaces: ["sidebar"],
  });
  expect(await listingOf("nord")).toEqual({
    kind: "whole-ui",
    area: "reskin",
    replaces: null,
  });
});

test("the owner changes the kind; only a Layout keeps what it replaces", async () => {
  await db.insert(account).values({
    id: "ada-github",
    accountId: OWNER_ID,
    providerId: "github",
    userId: "ada",
    updatedAt: new Date(),
  });
  await publish("nord", recoloured);
  const caller = appRouter.createCaller({
    db,
    session: { user: { id: "ada" } } as unknown as Session,
    github: { token: "", captureRepo: "" },
    linkCheckLimiter: { limit: () => Promise.resolve({ success: true }) },
  });
  const edit = (kind: FrontendKind, replaces: ReplaceableArea[]) =>
    caller.listing.update({
      slug: "nord",
      title: "Nord",
      description: "What it changes.",
      kind,
      replaces,
    });

  await edit("layout", ["sidebar", "sidebar", "composer"]);
  // A former Theme has no place yet: it stays out of every area until its next capture.
  expect(await listingOf("nord")).toEqual({
    kind: "layout",
    area: "reskin",
    replaces: ["sidebar", "composer"],
  });

  await edit("component", ["sidebar"]);
  expect(await listingOf("nord")).toEqual({
    kind: "component",
    area: "reskin",
    replaces: null,
  });

  await publish("nord-again", sidebarChange, { updatesSlug: "nord" });
  expect(await listingOf("nord")).toEqual({
    kind: "component",
    area: "sidebar",
    replaces: null,
  });

  await edit("whole-ui", []);
  expect(await listingOf("nord")).toEqual({
    kind: "whole-ui",
    area: "reskin",
    replaces: null,
  });
});

test("frontend.json declares a kind and areas by name, and refuses anything else", () => {
  expect(
    frontendManifest.parse({
      title: "Workspace shell",
      kind: "layout",
      replaces: ["sidebar"],
    })
  ).toMatchObject({ kind: "layout", replaces: ["sidebar"] });
  expect(
    frontendManifest.safeParse({ title: "Nord", kind: "whole-ui" }).success
  ).toBe(false);
  expect(
    frontendManifest.safeParse({
      title: "Shell",
      kind: "layout",
      replaces: ["reskin"],
    }).success
  ).toBe(false);
});

const PINNED = "789e13a19c3ecdfb5e3fb5c9a6daf0d4be649c35";
const PATCH = "data/patches/pinned.patch";

// A .patch submission whose capture is running, sent with this ref.
const submitPatch = async (id: string, ref: string) => {
  const [row] = await db
    .insert(submission)
    .values({
      id,
      userId: "ada",
      owner: "ada",
      repo: "frontends",
      ref,
      path: PATCH,
      sourceUrl: `https://github.com/ada/frontends/blob/${ref}/${PATCH}`,
      sourceKey: `ada/frontends/${PATCH}@${id}`,
      title: `Listing ${id}`,
      description: "What it changes.",
      slug: id,
      check: { ...check, source: "patch", commit: PINNED, patches: [PATCH] },
      captureStartedAt: new Date(),
    })
    .returning();
  if (!row) {
    throw new Error("The submission wasn't inserted.");
  }
  return row;
};

const statusOf = async (id: string) => {
  const [row] = await db
    .select({
      status: submission.status,
      coverState: submission.coverState,
      reviewerNote: submission.reviewerNote,
    })
    .from(submission)
    .where(eq(submission.id, id));
  return row;
};

test("a submission sent at a full commit fails with the branch message instead of publishing", async () => {
  const item = await submitPatch("full", PINNED);
  expect(await publishListing(db, "", item, sidebarChange)).toEqual({
    error: LINK_A_BRANCH,
    coverInUse: false,
  });
  expect(await statusOf("full")).toEqual({
    status: "not-selected",
    coverState: "failed",
    reviewerNote: LINK_A_BRANCH,
  });
  expect(await listingOf("full")).toBeUndefined();
});

test("a submission sent at a short commit fails the same way", async () => {
  const item = await submitPatch("short", PINNED.slice(0, 7));
  expect(await publishListing(db, "", item, sidebarChange)).toEqual({
    error: LINK_A_BRANCH,
    coverInUse: false,
  });
  expect(await listingOf("short")).toBeUndefined();
});

test("a submission sent on a branch publishes", async () => {
  const item = await submitPatch("branch", "main");
  expect(await publishListing(db, "", item, sidebarChange)).toEqual({
    slug: "branch",
  });
  expect(await statusOf("branch")).toMatchObject({ status: "selected" });
});

test("a retried report keeps the listing an earlier report published", async () => {
  const item = await submitPatch("retried", PINNED);
  await db
    .update(submission)
    .set({ coverState: "generated", status: "selected" })
    .where(eq(submission.id, "retried"));
  expect(await publishListing(db, "", item, sidebarChange)).toMatchObject({
    coverInUse: true,
  });
  expect(await statusOf("retried")).toMatchObject({ status: "selected" });
});
