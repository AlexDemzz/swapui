import type { Session } from "@swapui/auth";
import type { Database } from "@swapui/db";

import type { GithubAccess } from "./github";

// Cloudflare's Rate Limiting binding: whether `key` has a call left in the current window.
export interface RateLimiter {
  limit: (options: { key: string }) => Promise<{ success: boolean }>;
}

export interface Context {
  session: Session | null;
  db: Database;
  github: GithubAccess;
  // Paces link checks: each one makes about 15 GitHub calls on the server's token.
  linkCheckLimiter: RateLimiter;
}
