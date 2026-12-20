import { readFileSync, readdirSync } from "node:fs";

import { createClient } from "@libsql/client";
import type { Database } from "@swapui/db";
import type { SubmissionCheck } from "@swapui/db/catalog-values";
import { relations } from "@swapui/db/relations";
import { user } from "@swapui/db/schema/auth";
import { frontend, submission } from "@swapui/db/schema/catalog";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { beforeEach, expect, test } from "vitest";

import { publishListing } from "./publish-listing";
import { LINK_A_BRANCH } from "./submission-input";

const MIGRATIONS = `${import.meta.dirname}/../../db/src/migrations/`;
const COMMIT = "789e13a19c3ecdfb5e3fb5c9a6daf0d4be649c35";
const PATCH = "data/patches/pinned.patch";

const check: SubmissionCheck = {
  source: "patch",
  commit: COMMIT,
  base: null,
  ownerId: "1",
  forkOf: null,
  patches: [PATCH],
  files: ["apps/web/src/main.tsx"],
  outsideWeb: [],
  manifest: null,
  checkedAt: new Date(0).toISOString(),
};

const result = {
  scene: "home",
  fullFrame: false,
  changedFiles: 1,
  builtFor: "0.0.20",
};

let db: Database;

const migratedDb = async () => {
  const client = createClient({ url: ":memory:" });
  for (const folder of readdirSync(MIGRATIONS).toSorted()) {
    // oxlint-disable-next-line no-await-in-loop -- migrations run in order
    await client.executeMultiple(
      readFileSync(`${MIGRATIONS}${folder}/migration.sql`, "utf-8")
    );
  }
  return drizzle({ client, relations }) as unknown as Database;
};

// A submission whose capture is running, sent with this ref.
const capturing = async (id: string, ref: string) => {
  const [row] = await db
    .insert(submission)
    .values({
      id,
      userId: "author",
      owner: "someone",
      repo: "frontends",
      ref,
      path: PATCH,
      sourceUrl: `https://github.com/someone/frontends/blob/${ref}/${PATCH}`,
      sourceKey: `someone/frontends/${PATCH}@${id}`,
      title: `Frontend ${id}`,
      description: "A frontend.",
      slug: `frontend-${id}`,
      check,
      captureStartedAt: new Date(),
    })
    .returning();
  if (!row) {
    throw new Error("The submission wasn't inserted.");
  }
  return row;
};

const stored = async (id: string) => {
  const [row] = await db.select().from(submission).where(eq(submission.id, id));
  return row;
};

const listedFrom = (id: string) =>
  db
    .select({ slug: frontend.slug })
    .from(frontend)
    .where(eq(frontend.slug, `frontend-${id}`));

beforeEach(async () => {
  db = await migratedDb();
  await db
    .insert(user)
    .values({ id: "author", name: "author", email: "author@test.invalid" });
});

test("a submission sent at a full commit fails with the branch message instead of publishing", async () => {
  const item = await capturing("full", COMMIT);
  expect(await publishListing(db, "", item, result)).toEqual({
    error: LINK_A_BRANCH,
    coverInUse: false,
  });
  expect(await stored("full")).toMatchObject({
    status: "not-selected",
    coverState: "failed",
    reviewerNote: LINK_A_BRANCH,
  });
  expect(await listedFrom("full")).toEqual([]);
});

test("a submission sent at a short commit fails the same way", async () => {
  const item = await capturing("short", COMMIT.slice(0, 7));
  expect(await publishListing(db, "", item, result)).toEqual({
    error: LINK_A_BRANCH,
    coverInUse: false,
  });
  expect(await listedFrom("short")).toEqual([]);
});

test("a submission sent on a branch publishes", async () => {
  const item = await capturing("branch", "main");
  expect(await publishListing(db, "", item, result)).toEqual({
    slug: "frontend-branch",
  });
  expect(await stored("branch")).toMatchObject({ status: "selected" });
});

test("a retried report keeps the listing an earlier report published", async () => {
  const item = await capturing("retried", COMMIT);
  await db
    .update(submission)
    .set({ coverState: "generated", status: "selected" })
    .where(eq(submission.id, "retried"));
  const replay = await publishListing(db, "", item, result);
  expect(replay).toMatchObject({ coverInUse: true });
  expect(await stored("retried")).toMatchObject({ status: "selected" });
});
