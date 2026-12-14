import {
  Alert02Icon,
  Cancel01Icon,
  CheckmarkCircle02Icon,
  Clock01Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  TYPICAL_CAPTURE_MINUTES,
  estimatedWaitMinutes,
} from "@swapui/api/capture-limits";
import type { CoverState, SubmissionStatus } from "@swapui/db/catalog-values";
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from "@swapui/ui/components/item";
import { Spinner } from "@swapui/ui/components/spinner";

import { QUEUED_CAPTION } from "./cover-frame";

export const statusLabels: Record<SubmissionStatus, string> = {
  "in-review": "In progress",
  selected: "Listed",
  "not-selected": "Failed",
};

export const statusIcons = {
  "in-review": Clock01Icon,
  selected: CheckmarkCircle02Icon,
  "not-selected": Cancel01Icon,
} as const;

export interface SubmissionState {
  status: SubmissionStatus;
  coverState: CoverState;
  captureStartedAt: Date | null;
  frontendSlug: string | null;
  reviewerNote: string | null;
  queuePosition: number | null;
}

const MINUTES_PER_HOUR = 60;

const formatWait = (minutes: number) =>
  minutes < MINUTES_PER_HOUR
    ? `about ${minutes} min`
    : `about ${Math.round(minutes / MINUTES_PER_HOUR)} h`;

export const readyIn = (position: number) =>
  `ready in ${formatWait(estimatedWaitMinutes(position))}`;

// Where a queued submission stands, and when its preview should be ready.
export const queueSummary = (position: number) =>
  `#${position} in line · ${readyIn(position)}`;

type CapturePhase = "queued" | "running" | "failed" | "done";

export const capturePhase = ({
  coverState,
  captureStartedAt,
}: SubmissionState): CapturePhase => {
  if (coverState === "failed") {
    return "failed";
  }
  if (coverState !== "pending") {
    return "done";
  }
  return captureStartedAt ? "running" : "queued";
};

export const SubmissionStatusLabel = ({ item }: { item: SubmissionState }) => {
  const phase = capturePhase(item);
  if (phase === "running") {
    return (
      <span className="inline-flex items-center gap-1.5">
        <Spinner className="size-3.5" />
        Generating the preview
      </span>
    );
  }
  const labels: Record<
    Exclude<CapturePhase, "running">,
    [typeof Clock01Icon, string]
  > = {
    queued: [
      Clock01Icon,
      item.queuePosition === null
        ? QUEUED_CAPTION
        : queueSummary(item.queuePosition),
    ],
    failed: [Alert02Icon, "Preview failed"],
    done: [statusIcons[item.status], statusLabels[item.status]],
  };
  const [icon, label] = labels[phase];
  return (
    <span className="inline-flex items-center gap-1.5 tabular-nums">
      <HugeiconsIcon icon={icon} strokeWidth={2} className="size-3.5" />
      {label}
    </span>
  );
};

const previewIcons = {
  queued: Clock01Icon,
  failed: Alert02Icon,
  done: CheckmarkCircle02Icon,
} as const;

const previewCopy = (
  item: SubmissionState,
  phase: CapturePhase
): { title: string; text: string } => {
  if (phase === "queued") {
    return {
      title:
        item.queuePosition === null
          ? QUEUED_CAPTION
          : queueSummary(item.queuePosition),
      text: "People are served in turn, so your place can change when someone else submits.",
    };
  }
  if (phase === "running") {
    return {
      title: "Generating the preview",
      text: `Usually ready in about ${TYPICAL_CAPTURE_MINUTES} minutes.`,
    };
  }
  if (phase === "failed") {
    return {
      title: "Preview failed",
      text: `${item.reviewerNote ?? "We couldn't build it or capture it."} Fix what stopped the preview, then submit it again.`,
    };
  }
  return { title: "Preview ready", text: "It goes live in a moment." };
};

// The preview is the one step an author waits on, so it's the only one shown.
export const SubmissionPreview = ({ item }: { item: SubmissionState }) => {
  const phase = item.status === "not-selected" ? "failed" : capturePhase(item);
  const { title, text } = previewCopy(item, phase);
  return (
    <Item variant="muted">
      <ItemMedia variant="icon">
        {phase === "running" ? (
          <Spinner />
        ) : (
          <HugeiconsIcon icon={previewIcons[phase]} strokeWidth={2} />
        )}
      </ItemMedia>
      <ItemContent>
        <ItemTitle>{title}</ItemTitle>
        <ItemDescription>{text}</ItemDescription>
      </ItemContent>
    </Item>
  );
};
