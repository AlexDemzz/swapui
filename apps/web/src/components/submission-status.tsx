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

import { SectionLabel } from "./security-checks";

export const statusLabels: Record<SubmissionStatus, string> = {
  "in-review": "In review",
  selected: "Selected",
  "not-selected": "Not selected",
};

const statusIcons = {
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

const capturePhase = ({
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
    queued: [Clock01Icon, "Waiting for a preview slot"],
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

type StepState = "done" | "active" | "waiting" | "failed";

const stepIcons = {
  done: CheckmarkCircle02Icon,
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
  <li data-state={state} className="flex gap-3 data-[state=waiting]:opacity-50">
    <span className="flex size-5 shrink-0 items-center justify-center">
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
      <span className="text-sm">{title}</span>
      <span className="text-muted-foreground text-xs/relaxed">{children}</span>
    </div>
  </li>
);

const previewSteps: Record<CapturePhase, StepState> = {
  queued: "active",
  running: "active",
  failed: "failed",
  done: "done",
};

const previewText = (item: SubmissionState, phase: CapturePhase) => {
  if (phase === "failed") {
    return item.reviewerNote ?? "We couldn't build it or capture it.";
  }
  if (phase === "queued") {
    return "It's in line and starts as soon as a capture slot frees up.";
  }
  return "We build your frontend, open it on a demo workspace and capture the screens it changes.";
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
        <Step state={item.frontendSlug ? "done" : "waiting"} title="Listing">
          <ListingText item={item} />
        </Step>
      </ol>
    </section>
  );
};
