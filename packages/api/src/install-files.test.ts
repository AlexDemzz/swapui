import type { Database } from "@swapui/db";
import type { InstallFiles } from "@swapui/db/catalog-values";
import { frontend } from "@swapui/db/schema/catalog";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { checkSource, findInstall } from "./github";
import { patchUrlsFor, planFor } from "./install-plan";
import { checkBudget, refreshSource } from "./refresh-listing";
import { parseGithubLink } from "./submission-input";
import { migratedDb } from "./test-db";

const OLD = "1".repeat(40);
const NEW = "2".repeat(40);
const REPO = "https://github.com/ada/bots";
const PATCH = `diff --git a/apps/web/src/main.tsx b/apps/web/src/main.tsx
--- a/apps/web/src/main.tsx
+++ b/apps/web/src/main.tsx
@@ -1 +1 @@
-old
+new
`;
const INSTALL: InstallFiles = {
  patches: "src/patches",
  copy: [{ from: "src/bots", to: "apps/web/src/components/bots" }],
};

let db: Database;
let head: string;
let changed: string[];
// Every file of the repository, with its git mode.
let files: Record<string, string>;
let manifest: string | null;

const answer = (url: string, init?: RequestInit) => {
  const { hostname, pathname } = new URL(url);
  if (hostname === "raw.githubusercontent.com") {
    if (pathname.endsWith("/frontend.json") && manifest !== null) {
      return new Response(manifest);
    }
    return pathname.endsWith(".patch")
      ? new Response(PATCH)
      : new Response(null, { status: 404 });
  }
  if (pathname.includes("/commits/")) {
    if (pathname.endsWith("%2Fdist")) {
      return new Response(null, { status: 404 });
    }
    const wantsSha = new Headers(init?.headers).get("accept")?.endsWith(".sha");
    return wantsSha ? new Response(head) : Response.json({ sha: head });
  }
  if (pathname.includes("/contents/")) {
    const folder = pathname.split("/contents/")[1] ?? "";
    const prefix = folder ? `${folder}/` : "";
    return Response.json(
      Object.keys(files)
        .filter(
          (path) =>
            path.startsWith(prefix) && !path.slice(prefix.length).includes("/")
        )
        .map((path) => ({
          name: path.slice(prefix.length),
          path,
          type: "file",
        }))
    );
  }
  if (pathname.includes("/git/trees/")) {
    return Response.json({
      truncated: false,
      tree: Object.entries(files).map(([path, mode]) => ({
        path,
        mode,
        type: "blob",
      })),
    });
  }
  if (pathname.includes("/compare/")) {
    return Response.json({
      status: "ahead",
      ahead_by: 1,
      merge_base_commit: { sha: OLD },
      files: changed.map((filename) => ({ filename })),
    });
  }
  return Response.json({
    owner: { id: 42 },
    default_branch: "main",
    description: null,
    private: false,
  });
};

const link = parseGithubLink(REPO);
if (!link) {
  throw new Error("Not a GitHub link");
}
const check = async (chosen: InstallFiles | null = INSTALL) => {
  const found = await checkSource(link, "test-token", chosen);
  return found.check;
};

beforeEach(async () => {
  db = await migratedDb();
  head = OLD;
  changed = [];
  manifest = null;
  files = {
    "README.md": "100644",
    "install.sh": "100755",
    "src/patches/0.1.17.patch": "100644",
    "src/bots/Bots.tsx": "100644",
    "src/bots/faces/round.ts": "100644",
  };
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string, init?: RequestInit) =>
      Promise.resolve(answer(url, init))
    )
  );
});
afterEach(() => vi.unstubAllGlobals());

test("a repository with its patch and new files apart is one frontend", async () => {
  const found = await check();
  expect(found.patches).toEqual(["src/patches/0.1.17.patch"]);
  expect(found.files).toEqual([
    "apps/web/src/main.tsx",
    "apps/web/src/components/bots/Bots.tsx",
    "apps/web/src/components/bots/faces/round.ts",
  ]);
  await expect(check(null)).rejects.toThrow("doesn't hold a T3 Code frontend");
});

test("the author's frontend.json wins over what swapUI chose", async () => {
  files["frontend.json"] = "100644";
  files["mine/bots.patch"] = "100644";
  manifest = JSON.stringify({ title: "Bots", install: { patches: "mine/" } });
  const found = await check();
  expect(found.install).toEqual({ patches: "mine", copy: [] });
  expect(found.patches).toEqual(["mine/bots.patch"]);
});

test("a week of nightlies doesn't push out the release's patch", async () => {
  for (const build of [6491, 6504, 6600, 6652, 6670]) {
    files[`src/patches/0.1.18-nightly.20261223.${build}.patch`] = "100644";
  }
  const { patches } = await check();
  expect(patches).toEqual([
    "src/patches/0.1.17.patch",
    "src/patches/0.1.18-nightly.20261223.6670.patch",
    "src/patches/0.1.18-nightly.20261223.6652.patch",
  ]);
});

test("a linked folder called dist is still read as it is", async () => {
  files["dist/bots.patch"] = "100644";
  const dist = parseGithubLink(`${REPO}/tree/main/dist`);
  expect(dist && (await findInstall(dist, "test-token"))).toBeNull();
});

test("a series named after one version keeps its order, whole", async () => {
  const series = ["0.1.17-01-base", "0.1.17-02-bots", "0.1.17-03-polish"].map(
    (name) => `mods/${name}.patch`
  );
  for (const file of series) {
    files[file] = "100644";
  }
  const { patches } = await check({ patches: "mods", copy: [] });
  expect(patches).toEqual(series);
});

test("a pull request's branch isn't one of the repository's", async () => {
  for (const ref of ["refs/pull/5/head", "pull/5/head", "pull/5/head~0"]) {
    const pull = parseGithubLink(`${REPO}/tree/${ref}`);
    // oxlint-disable-next-line no-await-in-loop -- one answer at a time reads better in a failure
    await expect(
      pull && checkSource(pull, "test-token", INSTALL),
      ref
    ).rejects.toThrow("wasn't found");
  }
});

test("a folder that is gone, holds a link, or goes to the server is refused", async () => {
  await expect(
    check({ ...INSTALL, copy: [{ from: "src/gone", to: "apps/web/src/a" }] })
  ).rejects.toThrow("src/gone");
  await expect(
    check({ ...INSTALL, copy: [{ from: "src/bots", to: "apps/server/src" }] })
  ).rejects.toThrow("can't change the server");
  files["src/bots/link.ts"] = "120000";
  await expect(check()).rejects.toThrow("plain files");
});

test("the listing follows the folder it copies, not the rest of the repository", async () => {
  const sourceCheck = await check();
  const [listing] = await db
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
      coverState: "generated",
      sourceUrl: REPO,
      sourceKey: "ada/bots",
      commitSha: OLD,
      sourceHead: OLD,
      sourceCheck,
      patchUrls: patchUrlsFor("ada", "bots", sourceCheck, OLD),
      addedAt: new Date(),
    })
    .returning();
  if (!listing) {
    throw new Error("The listing wasn't added.");
  }
  expect(planFor(listing).copies).toEqual([
    { repo: "ada/bots", commit: OLD, ...INSTALL.copy[0] },
  ]);

  const refresh = async () => {
    await db
      .update(frontend)
      .set({ sourceCheckedAt: null, sourceHead: OLD })
      .where(eq(frontend.slug, "bots"));
    return refreshSource(db, "test-token", listing, checkBudget());
  };
  head = NEW;
  changed = ["install.sh"];
  const unmoved = await refresh();
  expect(unmoved.commitSha).toBe(OLD);
  changed = ["src/bots/faces/round.ts"];
  const moved = await refresh();
  expect(planFor(moved).copies).toMatchObject([{ commit: NEW }]);
});
