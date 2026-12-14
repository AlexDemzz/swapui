import { z } from "zod";

import { publicProcedure, router } from "../index";
import { SITE_REPO } from "../site-repo";

// Every page asks for the count, so each Worker isolate reuses one answer for a while.
const STARS_TTL_MS = 10 * 60 * 1000;
// The root loader waits on it, so a slow GitHub holds back the page only this long.
const GITHUB_TIMEOUT_MS = 1000;

const repoSchema = z.object({ stargazers_count: z.number() });

let cached: { stars: number; expiresAt: number } | null = null;

const fetchStars = async (token: string) => {
  const headers: Record<string, string> = {
    accept: "application/vnd.github+json",
    "user-agent": "swapui-site",
  };
  if (token) {
    headers.authorization = `Bearer ${token}`;
  }
  const response = await fetch(`https://api.github.com/repos/${SITE_REPO}`, {
    headers,
    signal: AbortSignal.timeout(GITHUB_TIMEOUT_MS),
  }).catch(() => null);
  if (!response?.ok) {
    return null;
  }
  const parsed = repoSchema.safeParse(await response.json().catch(() => null));
  return parsed.success ? parsed.data.stargazers_count : null;
};

export const siteRouter = router({
  // Null when GitHub doesn't answer: the header then shows the link without a count, and no error toast.
  stars: publicProcedure.query(async ({ ctx }) => {
    const now = Date.now();
    if (cached && cached.expiresAt > now) {
      return cached.stars;
    }
    const stars = await fetchStars(ctx.github.token);
    if (stars === null) {
      return cached?.stars ?? null;
    }
    cached = { stars, expiresAt: now + STARS_TTL_MS };
    return stars;
  }),
});
