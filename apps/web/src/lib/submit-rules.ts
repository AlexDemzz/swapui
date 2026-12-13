import { CAPTURES_PER_USER_PER_DAY } from "@swapui/api/capture-limits";
import { MAX_IN_REVIEW } from "@swapui/api/submission-input";

// Mirrors T3CODE_VERSION in packages/capture/src/config.mjs.
export const PREVIEW_T3_VERSION = "0.1.16";

export type SubmitAllowance =
  | { kind: "open"; leftToday: number; sentToday: number }
  | { kind: "daily-limit" }
  | { kind: "in-progress-limit" };

export const submitAllowance = ({
  sentToday,
  inProgress,
}: {
  sentToday: number;
  inProgress: number;
}): SubmitAllowance => {
  if (inProgress >= MAX_IN_REVIEW) {
    return { kind: "in-progress-limit" };
  }
  if (sentToday >= CAPTURES_PER_USER_PER_DAY) {
    return { kind: "daily-limit" };
  }
  return {
    kind: "open",
    leftToday: CAPTURES_PER_USER_PER_DAY - sentToday,
    sentToday,
  };
};
