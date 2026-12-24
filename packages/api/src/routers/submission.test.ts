import type { Session } from "@swapui/auth";
import type { Database } from "@swapui/db";
import { user } from "@swapui/db/schema/auth";
import { frontend } from "@swapui/db/schema/catalog";
import { eq } from "drizzle-orm";
import { beforeEach, expect, test, vi } from "vitest";

import { ALREADY_LISTED, SLUG_TAKEN } from "../submission-input";
import { githubCommit, migratedDb } from "../test-db";
import { appRouter } from "./index";

const HEAD = "a".repeat(40);
const PATCH = `diff --git a/apps/web/src/main.tsx b/apps/web/src/main.tsx
--- a/apps/web/src/main.tsx
+++ b/apps/web/src/main.tsx
@@ -1 +1 @@
-old
+new
`;

let db: Database;

// A public, non-fork repository whose main branch holds the patches.
const fakeGithub = (url: string) => {
  const { hostname, pathname } = new URL(url);
  if (hostname === "raw.githubusercontent.com") {
    return pathname.endsWith(".patch")
      ? new Response(PATCH)
      : new Response(null, { status: 404 });
  }
  if (/^\/repos\/[^/]+\/[^/]+$/u.test(pathname)) {
    return Response.json({
      owner: { id: 1 },
      default_branch: "main",
      description: null,
      private: false,
    });
  }
  if (pathname.endsWith("/commits/main")) {
    return Response.json(githubCommit(HEAD));
  }
  if (pathname.includes("/commits/")) {
    return new Response(null, { status: 404 });
  }
  // The capture dispatch after a submission.
  return new Response(null, { status: 204 });
};

const caller = () =>
  appRouter.createCaller({
    db,
    session: { user: { id: "author" } } as unknown as Session,
    github: { token: "test-token", captureRepo: "swapui/test" },
    linkCheckLimiter: { limit: () => Promise.resolve({ success: true }) },
  });

const onBranch = (path: string) =>
  `https://github.com/nihar5hah/t3swap/blob/main/${path}`;

const submit = (url: string, slug: string) =>
  caller().submission.create({
    url,
    title: "Recent models in the picker",
    description: "The model picker leads with your most-used models.",
    slug,
    kind: null,
    replaces: [],
    install: null,
  });

beforeEach(async () => {
  db = await migratedDb();
  await db
    .insert(user)
    .values({ id: "author", name: "author", email: "author@test.invalid" });
  vi.stubGlobal(
    "fetch",
    vi.fn((input: string) => Promise.resolve(fakeGithub(input)))
  );
});

test("a listing unlisted for its commit link can come back from a branch, under a new slug", async () => {
  const url = onBranch("data/patches/recent-models.patch");
  await expect(caller().submission.inspect({ url })).resolves.toMatchObject({
    slug: "",
  });
  await expect(submit(url, "recent-models")).rejects.toThrow(SLUG_TAKEN);
  await expect(submit(url, "recent-models-again")).resolves.toMatchObject({
    sourceKey: "nihar5hah/t3swap/data/patches/recent-models.patch",
    slug: "recent-models-again",
  });
});

test("speed-and-cache keeps its slug and frees its source too", async () => {
  const url = onBranch("data/patches/speed-and-cache.patch");
  await expect(submit(url, "speed-and-cache")).rejects.toThrow(SLUG_TAKEN);
  await expect(submit(url, "speed-and-cache-again")).resolves.toMatchObject({
    slug: "speed-and-cache-again",
  });
});

test("any other removed listing keeps its source taken", async () => {
  const [removed] = await db
    .select()
    .from(frontend)
    .where(eq(frontend.slug, "activity-bar-sidebar"));
  if (!removed) {
    throw new Error("The catalog migrations should list activity-bar-sidebar.");
  }
  await db.insert(frontend).values({
    ...removed,
    slug: "taken-down",
    sourceKey: "nihar5hah/t3swap/data/patches/taken-down.patch",
    coverUrl: "/covers/taken-down.png",
  });
  await expect(
    submit(onBranch("data/patches/taken-down.patch"), "taken-down-again")
  ).rejects.toThrow(ALREADY_LISTED);
});
