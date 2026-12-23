import type { Database } from "@swapui/db";
import { frontend, submission } from "@swapui/db/schema/catalog";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { checkSource } from "./github";
import { capturePlan } from "./install-plan";
import {
  checkBudget,
  recaptureListing,
  refreshSource,
} from "./refresh-listing";
import { parseGithubLink } from "./submission-input";
import { migratedDb } from "./test-db";

const OLD = "1".repeat(40);
const NEW = "2".repeat(40);
const BASE = "3".repeat(40);
const FOLDER = "https://github.com/ada/frontends/tree/main/bots";
const FORK = "https://github.com/ada/t3code/tree/bots";
const PATCH = `diff --git a/apps/web/src/main.tsx b/apps/web/src/main.tsx
--- a/apps/web/src/main.tsx
+++ b/apps/web/src/main.tsx
@@ -1 +1 @@
-old
+new
`;

let db: Database;
let head: string;
let changed: string[];
let folder: string[];

const answer = (url: string, init?: RequestInit) => {
  const { hostname, pathname } = new URL(url);
  if (hostname === "raw.githubusercontent.com") {
    return pathname.endsWith(".patch")
      ? new Response(PATCH)
      : new Response(null, { status: 404 });
  }
  if (pathname.includes("/commits/")) {
    if (!pathname.endsWith("/main") && !pathname.endsWith("/bots")) {
      return new Response(null, { status: 404 });
    }
    const wantsSha = new Headers(init?.headers).get("accept")?.endsWith(".sha");
    return wantsSha ? new Response(head) : Response.json({ sha: head });
  }
  if (pathname.includes("/contents/")) {
    return Response.json(
      folder.map((name) => ({ name, path: `bots/${name}`, type: "file" }))
    );
  }
  if (pathname.includes("/compare/")) {
    return Response.json({
      status: "ahead",
      ahead_by: 1,
      merge_base_commit: { sha: BASE },
      files: changed.map((filename) => ({ filename })),
    });
  }
  return Response.json({
    owner: { id: 42 },
    default_branch: "main",
    description: null,
    private: false,
    ...(pathname === "/repos/ada/t3code"
      ? { parent: { full_name: "pingdotgg/t3code" } }
      : {}),
  });
};

const check = async (url: string) => {
  const link = parseGithubLink(url);
  if (!link) {
    throw new Error(`Not a GitHub link: ${url}`);
  }
  const found = await checkSource(link, "test-token");
  return found.check;
};

const addListing = async () => {
  const sourceCheck = await check(FOLDER);
  const [row] = await db
    .insert(frontend)
    .values({
      slug: "bots",
      title: "Bots",
      description: "Bots",
      kind: "component",
      area: "sidebar",
      scope: "web-only",
      authorHandle: "ada",
      authorGithubId: "42",
      coverUrl: "/covers/bots.png",
      coverState: "generated",
      sourceUrl: FOLDER,
      sourceKey: "ada/frontends/bots",
      commitSha: head,
      coverCommit: head,
      sourceHead: head,
      sourceCheck,
      patchUrls: [
        `https://raw.githubusercontent.com/ada/frontends/${head}/bots/bots.patch`,
      ],
      addedAt: new Date(),
    })
    .returning();
  if (!row) {
    throw new Error("The listing wasn't added.");
  }
  return row;
};

beforeEach(async () => {
  db = await migratedDb();
  head = OLD;
  changed = [];
  folder = ["bots.patch"];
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

test("a demo.js at a fork's root is its demo script, and the fork still only changes apps/web", async () => {
  changed = ["apps/web/src/main.tsx", "demo.js"];
  expect(await check(FORK)).toMatchObject({ demo: "demo.js", outsideWeb: [] });

  changed = ["apps/web/src/main.tsx", "apps/web/src/demo.js"];
  expect(await check(FORK)).toMatchObject({ demo: null });
});

test("adding a demo.js beside unchanged patches moves the listing, and its capture runs it", async () => {
  const listing = await addListing();
  head = NEW;
  folder = ["bots.patch", "demo.js"];
  changed = ["bots/demo.js"];

  const moved = await refreshSource(db, "test-token", listing, checkBudget());
  expect(moved.commitSha).toBe(NEW);

  await recaptureListing(db, "bots");
  const [recapture] = await db
    .select()
    .from(submission)
    .where(eq(submission.updatesSlug, "bots"));
  expect(recapture && capturePlan(recapture)).toMatchObject({
    slug: "bots",
    demo: `https://raw.githubusercontent.com/ada/frontends/${NEW}/bots/demo.js`,
  });
});
