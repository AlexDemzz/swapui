const MINUTE_MS = 60_000;

// Mirror the `timeout-minutes` of the jobs in .github/workflows/capture.yml.
const PREPARE_JOB_TIMEOUT_MINUTES = 3;
const CAPTURE_JOB_TIMEOUT_MINUTES = 25;
const PUBLISH_JOB_TIMEOUT_MINUTES = 3;
// A runner isn't always free at once.
const RUNNER_WAIT_MINUTES = 5;
export const CAPTURE_STALE_AFTER_MS =
  (PREPARE_JOB_TIMEOUT_MINUTES +
    CAPTURE_JOB_TIMEOUT_MINUTES +
    PUBLISH_JOB_TIMEOUT_MINUTES +
    RUNNER_WAIT_MINUTES) *
  MINUTE_MS;

export const MAX_RUNNING_CAPTURES = 6;
// A safety net, not a quota: past it, the queue waits for the next UTC day. Above the two recapture
// budgets together, so a T3 Code release never uses up the starts people's submissions need.
export const CAPTURE_STARTS_PER_DAY = 500;
// Recaptures of listings whose source moved on, on a budget of their own.
export const REFRESH_CAPTURES_PER_DAY = 30;
// Refreshes one person can ask for from their listings' pages.
export const OWNER_CAPTURES_PER_DAY = 20;
// Recaptures that verify listings on a new T3 Code release, on a budget of their own so a release
// never holds back a listing whose source moved. MAX_RUNNING_RECAPTURES at a time, 300 take about
// nine hours; past it, the rest go the next day.
export const RELEASE_CAPTURES_PER_DAY = 300;
// Each one queued takes a few database calls, and a Worker request has a limit on those: the hourly
// refresh queues the next ones, well before the runners are done with these.
export const RELEASE_CAPTURES_PER_RUN = 100;
// Recaptures of either kind running at once: the other slots stay free for people's submissions.
export const MAX_RUNNING_RECAPTURES = 4;
// Against spam only: anyone can queue as many frontends as they like below it.
export const MAX_IN_REVIEW_PER_USER = 25;
// A successful capture.yml run, dispatch to report, took 6 to 7 minutes in December 2026.
export const TYPICAL_CAPTURE_MINUTES = 7;

// Its own capture, plus, from place 1, one capture already running per MAX_RUNNING_CAPTURES places:
// a submission only waits in line while every slot is busy.
export const estimatedWaitMinutes = (position: number) =>
  (Math.ceil(position / MAX_RUNNING_CAPTURES) + 1) * TYPICAL_CAPTURE_MINUTES;

export const MAX_COVER_BYTES = 10 * 1024 * 1024;
