import { beforeEach, expect, test, vi } from "vitest";

import { loadRepoStars } from "./repo-stars";

const NOW = Date.UTC(2026, 11, 14, 12);
const MINUTE = 60 * 1000;

const github = vi.fn<typeof fetch>();
const store = { get: vi.fn(), put: vi.fn() };
const background: Promise<unknown>[] = [];

const load = () =>
  loadRepoStars({
    store,
    githubToken: "test-token",
    waitUntil: (promise) => background.push(promise),
  });

const storedCopy = (age: number, stars = 10) =>
  store.get.mockResolvedValue({ stars, fetchedAt: NOW - age });

const answerWithStars = (stars: number) =>
  github.mockImplementation(() =>
    Promise.resolve(Response.json({ stargazers_count: stars }))
  );

const backgroundWork = () => Promise.all(background);

const written = () => JSON.parse(store.put.mock.calls[0]?.[1] as string);

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  vi.stubGlobal("fetch", github);
  background.length = 0;
  github.mockReset();
  store.get.mockReset();
  store.put.mockReset();
});

test("serves a fresh copy without asking GitHub", async () => {
  storedCopy(5 * MINUTE);

  await expect(load()).resolves.toBe(10);

  expect(github).not.toHaveBeenCalled();
  expect(background).toHaveLength(0);
});

test("serves a stale copy without waiting for GitHub to answer", async () => {
  storedCopy(11 * MINUTE);
  github.mockReturnValue(Promise.withResolvers<Response>().promise);

  await expect(load()).resolves.toBe(10);

  expect(background).toHaveLength(1);
});

test("stores the count GitHub gives for a stale copy", async () => {
  storedCopy(11 * MINUTE);
  answerWithStars(12);

  await load();
  await backgroundWork();

  expect(written()).toEqual({ stars: 12, fetchedAt: NOW });
});

test("has no count before the first refresh, and asks GitHub for one", async () => {
  store.get.mockResolvedValue(null);
  answerWithStars(3);

  await expect(load()).resolves.toBeNull();
  await backgroundWork();

  expect(written()).toEqual({ stars: 3, fetchedAt: NOW });
});

test("keeps the stored copy when GitHub fails", async () => {
  storedCopy(11 * MINUTE);
  github.mockResolvedValue(new Response("rate limited", { status: 403 }));

  await expect(load()).resolves.toBe(10);
  await backgroundWork();

  expect(store.put).not.toHaveBeenCalled();
});

test("treats an entry of another shape as missing", async () => {
  store.get.mockResolvedValue({ count: 10 });
  answerWithStars(4);

  await expect(load()).resolves.toBeNull();
  await backgroundWork();

  expect(written()).toEqual({ stars: 4, fetchedAt: NOW });
});

test("has no count when KV can't be read", async () => {
  store.get.mockRejectedValue(new Error("KV unavailable"));
  answerWithStars(5);

  await expect(load()).resolves.toBeNull();
});

test("sends the token to GitHub", async () => {
  store.get.mockResolvedValue(null);
  answerWithStars(1);

  await load();
  await backgroundWork();

  const headers = github.mock.calls[0]?.[1]?.headers as Record<string, string>;
  expect(headers.authorization).toBe("Bearer test-token");
});
