import type { RateLimiter } from "@swapui/api/context";
import type { GithubAccess } from "@swapui/api/github";
import { appRouter } from "@swapui/api/routers/index";
import { createAuth as createConfiguredAuth } from "@swapui/auth";
import { createDb } from "@swapui/db";
import type { Database } from "@swapui/db";

import { ENV } from "./env.server";

export const getDb = (): Database => createDb(ENV);

export const linkCheckLimiter = (): RateLimiter => ENV.LINK_CHECKS;

export const githubAccess = (): GithubAccess => ({
  token: ENV.SWAPUI_GITHUB_TOKEN,
  captureRepo: ENV.CAPTURE_REPO,
});

export const createAuth = async (database?: Database) =>
  createConfiguredAuth(ENV, database ?? (await getDb()));

// The public catalog, for server routes that answer outside tRPC (llms.txt, the sitemap, Markdown pages).
export const listFrontends = () =>
  appRouter
    .createCaller({
      db: getDb(),
      session: null,
      github: githubAccess(),
      linkCheckLimiter: linkCheckLimiter(),
    })
    .frontend.list();
