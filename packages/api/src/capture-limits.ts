const MINUTE_MS = 60_000;

// Mirrors `timeout-minutes` in .github/workflows/capture.yml.
export const CAPTURE_JOB_TIMEOUT_MINUTES = 25;
// Covers the wait for a macOS runner and the failure report sent after a timeout.
export const CAPTURE_REPORT_GRACE_MINUTES = 5;
export const CAPTURE_STALE_AFTER_MS =
  (CAPTURE_JOB_TIMEOUT_MINUTES + CAPTURE_REPORT_GRACE_MINUTES) * MINUTE_MS;

export const MAX_RUNNING_CAPTURES = 2;
export const CAPTURES_PER_USER_PER_DAY = 3;
export const CAPTURES_PER_DAY = 20;

export const MAX_COVER_BYTES = 10 * 1024 * 1024;
