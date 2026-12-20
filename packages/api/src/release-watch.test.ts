import type { Database } from "@swapui/db";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { recordCompat } from "./release-status";
import { sweepNewRelease } from "./release-watch";
import { migratedDb } from "./test-db";

const github = { token: "test-token", captureRepo: "swapui/test" };

let db: Database;
let latestTag: string;
let dispatches: { url: string; inputs: unknown }[];

beforeEach(async () => {
  db = await migratedDb();
  latestTag = "v0.1.18";
  dispatches = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string, init?: RequestInit) => {
      if (url.endsWith("/releases/latest")) {
        return Promise.resolve(Response.json({ tag_name: latestTag }));
      }
      dispatches.push({ url, inputs: JSON.parse(String(init?.body)).inputs });
      return Promise.resolve(new Response(null, { status: 204 }));
    })
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

test("a release newer than the last swept one starts a sweep of every pair", async () => {
  await recordCompat(db, "0.1.17", { at: new Date(), sweep: true });

  expect(await sweepNewRelease(db, github)).toBe("0.1.18");
  expect(dispatches).toStrictEqual([
    {
      url: "https://api.github.com/repos/swapui/test/actions/workflows/compat.yml/dispatches",
      inputs: { only: "" },
    },
  ]);
});

test("a release a sweep already reported on starts nothing", async () => {
  await recordCompat(db, "0.1.18", { at: new Date(), sweep: true });

  expect(await sweepNewRelease(db, github)).toBeNull();
  expect(dispatches).toStrictEqual([]);
});

test("a release only a single-listing check reported on still gets its sweep", async () => {
  await recordCompat(db, "0.1.17", { at: new Date(), sweep: true });
  await recordCompat(db, "0.1.18", { at: new Date(), sweep: false });

  expect(await sweepNewRelease(db, github)).toBe("0.1.18");
});

test("a latest tag that isn't a stable version starts nothing", async () => {
  latestTag = "v0.2.0-rc.1";

  expect(await sweepNewRelease(db, github)).toBeNull();
  expect(dispatches).toStrictEqual([]);
});
