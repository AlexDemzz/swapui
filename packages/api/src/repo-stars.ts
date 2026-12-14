import { z } from "zod";

import { SITE_REPO } from "./site-repo";

// Bump the version whenever the stored entry changes shape.
const STORE_KEY = "repo-stars/v1";
const FRESH_FOR_MS = 10 * 60 * 1000;

// The part of a Workers KV namespace the count uses.
export interface StarStore {
  get: (key: string, type: "json") => Promise<unknown>;
  put: (key: string, value: string) => Promise<void>;
}

interface StarSources {
  store: StarStore;
  githubToken: string;
  // Keeps the Worker alive for work that outlasts the response.
  waitUntil: (promise: Promise<unknown>) => void;
}

const storedSchema = z.object({ stars: z.number(), fetchedAt: z.number() });
const repoSchema = z.object({ stargazers_count: z.number() });

const fetchStars = async (githubToken: string) => {
  const response = await fetch(`https://api.github.com/repos/${SITE_REPO}`, {
    headers: {
      accept: "application/vnd.github+json",
      "user-agent": "swapui-site",
      ...(githubToken && { authorization: `Bearer ${githubToken}` }),
    },
  });
  if (!response.ok) {
    throw new Error(`GitHub answered ${response.status}`);
  }
  return repoSchema.parse(await response.json()).stargazers_count;
};

const refreshStars = async ({ store, githubToken }: StarSources) => {
  try {
    const stars = await fetchStars(githubToken);
    await store.put(
      STORE_KEY,
      JSON.stringify({ stars, fetchedAt: Date.now() })
    );
  } catch {
    // GitHub didn't answer, or concurrent refreshes hit KV's one-write-per-second limit: the
    // stored copy stays until the next refresh.
  }
};

const readStored = async (store: StarStore) => {
  try {
    return (
      storedSchema.safeParse(await store.get(STORE_KEY, "json")).data ?? null
    );
  } catch {
    return null;
  }
};

/**
 * KV holds one copy of the count for every Cloudflare location, so a page never waits on GitHub:
 * past ten minutes the stored copy is still served while GitHub refreshes it in the background.
 * Null until the first refresh lands, which renders the link without a count.
 */
export const loadRepoStars = async (
  sources: StarSources
): Promise<number | null> => {
  const stored = await readStored(sources.store);
  // A missing copy reads as `NaN`, which is stale too.
  const fresh = Date.now() - Number(stored?.fetchedAt) < FRESH_FOR_MS;
  if (!fresh) {
    sources.waitUntil(refreshStars(sources));
  }
  return stored?.stars ?? null;
};
