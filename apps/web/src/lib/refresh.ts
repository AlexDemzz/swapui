import { refreshListings } from "@swapui/api/refresh-listing";
import { sweepNewRelease } from "@swapui/api/release-watch";

import { getDb, githubAccess } from "@/services";

// The hourly Cron Trigger (REFRESH_CRON), also run on demand through /api/refresh: follows
// listings' sources, recaptures stale covers, and starts the compat sweep of a new T3 Code release.
export const REFRESH_CRON = "17 * * * *";

const sweepRelease = async () => {
  try {
    return await sweepNewRelease(getDb(), githubAccess());
  } catch (error) {
    console.error("[refresh] no release sweep this run", error);
    return null;
  }
};

export const refreshCatalog = async () => {
  const [listings, sweptRelease] = await Promise.all([
    refreshListings(getDb(), githubAccess()),
    sweepRelease(),
  ]);
  return { ...listings, sweepStarted: sweptRelease };
};
