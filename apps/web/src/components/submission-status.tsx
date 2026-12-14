import {
  Alert02Icon,
  Cancel01Icon,
  CheckmarkCircle02Icon,
  Clock01Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { CoverState, SubmissionStatus } from "@swapui/db/catalog-values";
import { Spinner } from "@swapui/ui/components/spinner";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { QUEUED_CAPTION } from "./cover-frame";
import { SectionLabel } from "./security-checks";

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

type StepState = "done" | "active" | "queued" | "waiting" | "failed";

const stepIcons = {
  done: CheckmarkCircle02Icon,
  queued: Clock01Icon,
  waiting: Clock01Icon,
  failed: Alert02Icon,
} as const;

const Step = ({
  state,
  title,
  children,
}: {
  state: StepState;
  title: string;
  children: ReactNode;
}) => (
  <li data-state={state} className="group/step flex gap-3">
    <span className="group-data-[state=waiting]/step:text-muted-foreground flex size-5 shrink-0 items-center justify-center">
      {state === "active" ? (
        <Spinner className="size-4" />
      ) : (
        <HugeiconsIcon
          icon={stepIcons[state]}
          strokeWidth={2}
          className="size-4"
        />
      )}
    </span>
    <div className="flex flex-col gap-0.5">
      <span className="group-data-[state=waiting]/step:text-muted-foreground text-sm">
        {title}
      </span>
      <span className="text-muted-foreground text-xs/relaxed">{children}</span>
    </div>
  </li>
);

const previewSteps: Record<CapturePhase, StepState> = {
  queued: "queued",
  running: "active",
  failed: "failed",
  done: "done",
};

const previewText = (item: SubmissionState, phase: CapturePhase) => {
  if (phase === "failed") {
    return item.reviewerNote ?? "We couldn't build it or capture it.";
  }
  if (phase === "queued") {
    return `${QUEUED_CAPTION}. It starts as soon as one frees up.`;
  }
  if (phase === "done") {
    return "Ready.";
  }
  // Successful captures take 5 to 7 minutes, rarely more.
  return "Usually ready in about 7 minutes.";
};

const ListingText = ({ item }: { item: SubmissionState }) => {
  if (item.frontendSlug) {
    return (
      <>
        It&apos;s live.{" "}
        <Link
          to="/f/$slug"
          params={{ slug: item.frontendSlug }}
          className="text-foreground underline underline-offset-2"
        >
          See your listing
        </Link>
      </>
    );
  }
  if (item.coverState === "failed") {
    return "Fix what stopped the preview, then submit it again.";
  }
  return "It goes live as soon as the preview is ready.";
};

const listingStep = (item: SubmissionState, phase: CapturePhase): StepState => {
  if (item.frontendSlug) {
    return "done";
  }
  return phase === "failed" ? "failed" : "waiting";
};

export const SubmissionProgress = ({ item }: { item: SubmissionState }) => {
  const phase = capturePhase(item);
  return (
    <section aria-labelledby="progress-title" className="flex flex-col gap-3">
      <SectionLabel id="progress-title">Progress</SectionLabel>
      <ol className="flex flex-col gap-3">
        <Step state="done" title="Automatic check">
          It&apos;s a T3 Code frontend and it leaves the server and the desktop
          app alone.
        </Step>
        <Step state={previewSteps[phase]} title="Preview">
          {previewText(item, phase)}
        </Step>
        <Step state={listingStep(item, phase)} title="Listing">
          <ListingText item={item} />
        </Step>
      </ol>
    </section>
  );
};
