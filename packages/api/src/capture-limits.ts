const MINUTE_MS = 60_000;

// Mirror the `timeout-minutes` of the jobs in .github/workflows/capture.yml.
const PREPARE_JOB_TIMEOUT_MINUTES = 3;
const CAPTURE_JOB_TIMEOUT_MINUTES = 25;
const PUBLISH_JOB_TIMEOUT_MINUTES = 3;
// A macOS runner isn't always free at once.
const RUNNER_WAIT_MINUTES = 5;
export const CAPTURE_STALE_AFTER_MS =
  (PREPARE_JOB_TIMEOUT_MINUTES +
    CAPTURE_JOB_TIMEOUT_MINUTES +
    PUBLISH_JOB_TIMEOUT_MINUTES +
    RUNNER_WAIT_MINUTES) *
  MINUTE_MS;

export const MAX_RUNNING_CAPTURES = 2;
export const CAPTURES_PER_USER_PER_DAY = 3;
export const CAPTURES_PER_DAY = 20;
// Recaptures of listings whose source moved on, taken from the same daily budget.
export const REFRESH_CAPTURES_PER_DAY = 6;

export const MAX_COVER_BYTES = 10 * 1024 * 1024;
