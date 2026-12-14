import { GithubIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { SubmissionSource } from "@swapui/db/catalog-values";
import { Badge } from "@swapui/ui/components/badge";
import { Button } from "@swapui/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@swapui/ui/components/dialog";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, notFound, rootRouteId } from "@tanstack/react-router";
import { TRPCClientError } from "@trpc/client";
import type { ReactNode } from "react";

import { CoverFrame } from "@/components/cover-frame";
import { CheckBadge, SectionLabel } from "@/components/security-checks";
import {
  SubmissionProgress,
  SubmissionStatusLabel,
  capturePhase,
} from "@/components/submission-status";
import { formatDay } from "@/lib/frontends";
import { useTRPC } from "@/utils/trpc";

const sourceLabels: Record<SubmissionSource, string> = {
  "fork-branch": "Branch of a pingdotgg/t3code fork",
  patch: "Patch file",
  folder: "Folder with a patch",
};

const MAX_FILES_LISTED = 3;
const PENDING_REFRESH_MS = 10_000;

const CheckRow = ({
  name,
  ok,
  children,
}: {
  name: string;
  ok: boolean;
  children: ReactNode;
}) => (
  <li className="flex flex-col gap-1">
    <div className="flex items-center justify-between gap-3">
      <span className="text-sm">{name}</span>
      <CheckBadge status={ok ? "pass" : "warn"} />
    </div>
    <p className="text-muted-foreground text-xs/relaxed break-words">
      {children}
    </p>
  </li>
);

const listFiles = (files: string[]) =>
  `${files.slice(0, MAX_FILES_LISTED).join(", ")}${files.length > MAX_FILES_LISTED ? ` and ${files.length - MAX_FILES_LISTED} more` : ""}`;

const SubmissionOverlay = () => {
  const { id } = Route.useParams();
  const navigate = Route.useNavigate();
  const trpc = useTRPC();
  const { data: item } = useSuspenseQuery(
    trpc.submission.byId.queryOptions(
      { id },
      {
        refetchInterval: (query) =>
          query.state.data?.coverState === "pending"
            ? PENDING_REFRESH_MS
            : false,
      }
    )
  );
  const { check } = item;

  return (
    <Dialog
      defaultOpen
      onOpenChange={(open) => {
        if (!open) {
          navigate({
            to: "/submissions",
            search: (prev) => prev,
            resetScroll: false,
          });
        }
      }}
    >
      <DialogContent variant="media" initialFocus="content">
        <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_20rem] md:items-center md:gap-10">
          <div className="overflow-hidden rounded-3xl">
            <CoverFrame
              state={item.coverState}
              src={item.coverUrl}
              alt={`Preview of ${item.title}`}
              queued={capturePhase(item) === "queued"}
            />
          </div>
          <div className="flex flex-col gap-5">
            <div className="flex flex-col gap-2">
              <Badge variant="secondary" className="w-fit">
                <SubmissionStatusLabel item={item} />
              </Badge>
              <DialogTitle size="lg">{item.title}</DialogTitle>
              <DialogDescription>
                {item.owner}/{item.repo} · {item.ref}
                {item.path ? ` · ${item.path}` : ""} · sent{" "}
                {formatDay(item.createdAt)}
              </DialogDescription>
            </div>
            <SubmissionProgress item={item} />
            <section
              aria-labelledby="check-title"
              className="flex flex-col gap-3"
            >
              <SectionLabel id="check-title">Security checks</SectionLabel>
              <ul className="flex flex-col gap-3">
                <CheckRow name="T3 Code frontend" ok>
                  {sourceLabels[check.source]}, {check.files.length}{" "}
                  {check.files.length === 1 ? "file" : "files"} changed at
                  commit {check.commit.slice(0, 10)}.
                </CheckRow>
                <CheckRow name="Server and desktop untouched" ok>
                  Nothing under apps/server or apps/desktop changes.
                </CheckRow>
                <CheckRow
                  name="Only apps/web"
                  ok={check.outsideWeb.length === 0}
                >
                  {check.outsideWeb.length === 0
                    ? "Every change sits under apps/web."
                    : `Also changes ${listFiles(check.outsideWeb)}.`}
                </CheckRow>
              </ul>
            </section>
            <Button
              variant="secondary"
              size="xl"
              shape="pill"
              render={
                <a
                  href={item.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Open on GitHub"
                />
              }
            >
              <HugeiconsIcon
                icon={GithubIcon}
                strokeWidth={2}
                data-icon="inline-start"
              />
              Open on GitHub
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export const Route = createFileRoute("/_auth/submissions/$id")({
  loader: async ({ context, params }) => {
    try {
      await context.queryClient.ensureQueryData(
        context.trpc.submission.byId.queryOptions({ id: params.id })
      );
    } catch (error) {
      if (
        error instanceof TRPCClientError &&
        error.data?.code === "NOT_FOUND"
      ) {
        // The not-found page replaces the whole list, not just the dialog.
        throw notFound({ routeId: rootRouteId });
      }
      throw error;
    }
  },
  component: SubmissionOverlay,
});
