import {
  Alert02Icon,
  Cancel01Icon,
  CheckmarkCircle02Icon,
  Clock01Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type {
  CoverState,
  SubmissionStatus,
} from "@swapui/db/catalog-values";
import { Spinner } from "@swapui/ui/components/spinner";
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

const isGenerating = (status: SubmissionStatus, coverState: CoverState) =>
  status === "in-review" && coverState === "pending";

export const SubmissionStatusLabel = ({
  status,
  coverState,
}: {
  status: SubmissionStatus;
  coverState: CoverState;
}) => {
  if (isGenerating(status, coverState)) {
    return (
      <span className="inline-flex items-center gap-1.5">
        <Spinner className="size-3.5" />
        Generating the preview
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5">
      <HugeiconsIcon
        icon={statusIcons[status]}
        strokeWidth={2}
        className="size-3.5"
      />
      {statusLabels[status]}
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

const previewStep = (coverState: CoverState): StepState => {
  if (coverState === "failed") {
    return "failed";
  }
  return coverState === "pending" ? "active" : "done";
};

const reviewStep = (
  status: SubmissionStatus,
  coverState: CoverState
): StepState => {
  if (status !== "in-review") {
    return "done";
  }
  return coverState === "pending" ? "waiting" : "active";
};

export const SubmissionProgress = ({
  status,
  coverState,
}: {
  status: SubmissionStatus;
  coverState: CoverState;
}) => (
  <section aria-labelledby="progress-title" className="flex flex-col gap-3">
    <SectionLabel id="progress-title">Progress</SectionLabel>
    <ol className="flex flex-col gap-3">
      <Step state="done" title="Automatic check">
        It&apos;s a T3 Code frontend and it leaves the server and the desktop
        app alone.
      </Step>
      <Step state={previewStep(coverState)} title="Preview">
        {coverState === "failed"
          ? "We couldn't build it or capture it. We'll look into it before the review."
          : "We build your frontend, open it on a demo workspace and capture the screens it changes."}
      </Step>
      <Step state={reviewStep(status, coverState)} title="Review">
        {status === "in-review"
          ? "A person reads the diff and tries it once the preview is ready."
          : statusLabels[status]}
      </Step>
    </ol>
  </section>
);
