import type { Database } from "@swapui/db";
import semver from "semver";

import { dispatchWorkflow, latestUpstreamRelease } from "./github";
import type { GithubAccess } from "./github";
import { STABLE_RELEASE, sweptRelease } from "./release-status";

const COMPAT_WORKFLOW = "compat.yml";

// Starts the compat sweep of every pair of listings when T3 Code's latest release is newer than
// the last release a sweep reported on. Its report marks the listings that don't apply there and
// queues a recapture on it for the others. Until it reports, every run starts it again; GitHub
// keeps one sweep running and one waiting. Returns the release it started a sweep for.
export const sweepNewRelease = async (db: Database, github: GithubAccess) => {
  if (!github.token) {
    return null;
  }
  const release = await latestUpstreamRelease(github.token);
  if (!release || !STABLE_RELEASE.test(release)) {
    return null;
  }
  const swept = await sweptRelease(db);
  if (swept && semver.lte(release, swept)) {
    return null;
  }
  const failure = await dispatchWorkflow(github, COMPAT_WORKFLOW, {
    only: "",
  });
  if (failure) {
    throw new Error(
      `Couldn't start the compat sweep of ${release}. ${failure}`
    );
  }
  return release;
};
