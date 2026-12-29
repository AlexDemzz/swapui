import { TRPCError } from "@trpc/server";

import type { RateLimiter } from "./context";

// Shared by everything that checks a link for someone, per user, and spent only by a check that is
// about to reach GitHub.
export const assertLinkCheckAllowed = async (
  limiter: RateLimiter,
  userId: string
) => {
  const { success } = await limiter.limit({ key: userId });
  if (!success) {
    throw new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message: "Too many tries in a minute. Wait a minute, then try again.",
    });
  }
};
