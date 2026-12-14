import {
  Alert02Icon,
  Cancel01Icon,
  CheckmarkCircle02Icon,
  Clock01Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { CoverState, SubmissionStatus } from "@swapui/db/catalog-values";
import { Button } from "@swapui/ui/components/button";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from "@swapui/ui/components/item";
import { Spinner } from "@swapui/ui/components/spinner";
import { Link } from "@tanstack/react-router";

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
}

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
    queued: [Clock01Icon, QUEUED_CAPTION],
    failed: [Alert02Icon, "Preview failed"],
    done: [statusIcons[item.status], statusLabels[item.status]],
  };
  const [icon, label] = labels[phase];
  return (
    <span className="inline-flex items-center gap-1.5">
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
      title: QUEUED_CAPTION,
      text: "It starts as soon as one frees up.",
    };
  }
  if (phase === "running") {
    // Successful captures take 5 to 7 minutes, rarely more.
    return {
      title: "Generating the preview",
      text: "Usually ready in about 7 minutes.",
    };
  }
  if (phase === "failed") {
    return {
      title: "Preview failed",
      text: `${item.reviewerNote ?? "We couldn't build it or capture it."} Fix what stopped the preview, then submit it again.`,
    };
  }
  if (item.frontendSlug) {
    return { title: "Listed", text: "It's live." };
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
      {item.frontendSlug ? (
        <ItemActions>
          <Button
            size="sm"
            shape="pill"
            variant="secondary"
            render={<Link to="/f/$slug" params={{ slug: item.frontendSlug }} />}
          >
            See your listing
          </Button>
        </ItemActions>
      ) : null}
    </Item>
  );
};
