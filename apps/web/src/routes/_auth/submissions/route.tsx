import { ArrowRight01Icon, Delete02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  submissionStatuses,
  visibleCoverStates,
} from "@swapui/db/catalog-values";
import { Button } from "@swapui/ui/components/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@swapui/ui/components/empty";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
} from "@swapui/ui/components/item";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@swapui/ui/components/tabs";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, Outlet, createFileRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useState } from "react";
import { z } from "zod";

import { CoverFrame } from "@/components/cover-frame";
import { LinkGithub, ManageListingDialog } from "@/components/manage-listing";
import {
  SubmissionStatusLabel,
  capturePhase,
  statusIcons,
  statusLabels,
} from "@/components/submission-status";
import { SITE_NAME, timeAgo } from "@/lib/frontends";
import type { Listing, Submission } from "@/lib/frontends";
import { useTRPC } from "@/utils/trpc";

const tabs = ["all", ...submissionStatuses, "removed"] as const;
type Tab = (typeof tabs)[number];
type State = Exclude<Tab, "all">;

const tabLabels: Record<State, string> = {
  ...statusLabels,
  removed: "Removed",
};

const emptyTitles: Record<State, string> = {
  "in-review": "Nothing in progress",
  selected: "Nothing listed yet",
  "not-selected": "Nothing failed",
  removed: "Nothing removed",
};

type Entry =
  | { kind: "submission"; state: State; at: Date; item: Submission }
  | { kind: "listing"; state: State; at: Date; item: Listing };

const isVisible = (item: Listing) =>
  (visibleCoverStates as readonly string[]).includes(item.coverState);

const listingState = (item: Listing): State => {
  if (item.removedAt !== null) {
    return "removed";
  }
  return isVisible(item) ? "selected" : "in-review";
};

// A listed submission shows as its listing when the user owns it, so it can be managed there.
const mergeEntries = (submissions: Submission[], listings: Listing[]) => {
  const owned = new Set(listings.map((item) => item.slug));
  const entries: Entry[] = [
    ...submissions
      .filter(
        (item) => !(item.frontendSlug !== null && owned.has(item.frontendSlug))
      )
      .map((item) => ({
        kind: "submission" as const,
        state: item.status,
        at: item.createdAt,
        item,
      })),
    ...listings.map((item) => ({
      kind: "listing" as const,
      state: listingState(item),
      at: item.addedAt,
      item,
    })),
  ];
  return entries.toSorted((a, b) => b.at.getTime() - a.at.getTime());
};

const EmptySubmissions = ({ status }: { status?: State }) => {
  if (status) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>{emptyTitles[status]}</EmptyTitle>
        </EmptyHeader>
        <EmptyContent>
          <Button
            shape="pill"
            size="xl"
            variant="secondary"
            render={<Link to="/submissions" search={{ status: undefined }} />}
          >
            Show all
          </Button>
        </EmptyContent>
      </Empty>
    );
  }
  return (
    <Empty>
      <EmptyHeader>
        <EmptyTitle>No submissions yet</EmptyTitle>
        <EmptyDescription>
          Share a frontend and follow its preview here until it&apos;s listed.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button shape="pill" size="xl" render={<Link to="/submit" />}>
          Share your frontend
        </Button>
      </EmptyContent>
    </Empty>
  );
};

const RowArrow = () => (
  <ItemActions>
    <HugeiconsIcon
      icon={ArrowRight01Icon}
      strokeWidth={2}
      className="text-muted-foreground size-4"
      aria-hidden="true"
    />
  </ItemActions>
);

const RowCover = ({ children }: { children: ReactNode }) => (
  <div className="w-20 shrink-0 overflow-hidden rounded-lg sm:w-28">
    {children}
  </div>
);

const SubmissionRow = ({ item }: { item: Submission }) => (
  <Item
    render={
      <Link
        to="/submissions/$id"
        params={{ id: item.id }}
        search={(prev) => prev}
      />
    }
  >
    <RowCover>
      <CoverFrame
        state={item.coverState}
        src={item.coverUrl}
        queued={capturePhase(item) === "queued"}
      />
    </RowCover>
    <ItemContent className="min-w-0">
      <ItemTitle>{item.title}</ItemTitle>
      <ItemDescription>
        <SubmissionStatusLabel item={item} />
      </ItemDescription>
      <p className="text-muted-foreground text-xs/relaxed">
        {item.owner}/<wbr />
        {item.repo}
        {"\u00A0· "}
        <span className="inline-block">Sent {timeAgo(item.createdAt)}</span>
      </p>
    </ItemContent>
    <RowArrow />
  </Item>
);

const ListingRow = ({ item, state }: { item: Listing; state: State }) => {
  const [open, setOpen] = useState(false);
  const icon =
    state === "removed"
      ? Delete02Icon
      : statusIcons[state === "in-review" ? "in-review" : "selected"];
  return (
    <>
      <Item
        render={
          <button
            type="button"
            aria-label={`Manage ${item.title}`}
            onClick={() => setOpen(true)}
          />
        }
      >
        <RowCover>
          <CoverFrame state={item.coverState} src={item.coverUrl} />
        </RowCover>
        <ItemContent className="min-w-0">
          <ItemTitle>{item.title}</ItemTitle>
          <ItemDescription>
            <span className="inline-flex items-center gap-1.5">
              <HugeiconsIcon icon={icon} strokeWidth={2} className="size-3.5" />
              {state === "in-review" ? "Not listed yet" : tabLabels[state]}
            </span>
          </ItemDescription>
          <p className="text-muted-foreground text-xs/relaxed">
            {item.slug}
            {"\u00A0· "}
            <span className="inline-block">Added {timeAgo(item.addedAt)}</span>
          </p>
        </ItemContent>
        <RowArrow />
      </Item>
      <ManageListingDialog item={item} open={open} onOpenChange={setOpen} />
    </>
  );
};

const SubmissionsPage = () => {
  const trpc = useTRPC();
  const { data: submissions } = useSuspenseQuery(
    trpc.submission.mine.queryOptions()
  );
  const {
    data: { githubLinked, listings },
  } = useSuspenseQuery(trpc.listing.mine.queryOptions());
  const { status, error } = Route.useSearch();
  const navigate = Route.useNavigate();
  const entries = mergeEntries(submissions, listings);
  const visible = status
    ? entries.filter((entry) => entry.state === status)
    : entries;

  const tab = status ?? "all";

  return (
    <main className="max-w-page mx-auto flex w-full flex-1 flex-col px-4 pt-10 pb-20 sm:px-5">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
        <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <h1 className="text-2xl font-medium tracking-tight">Submissions</h1>
          {entries.length > 0 ? (
            <Button
              shape="pill"
              size="xl"
              variant="secondary"
              render={<Link to="/submit" />}
            >
              Share your frontend
            </Button>
          ) : null}
        </div>
        {githubLinked ? null : <LinkGithub callbackError={error} />}
        <Tabs
          value={tab}
          onValueChange={(value) =>
            navigate({
              search: {
                status: value === "all" ? undefined : (value as State),
              },
            })
          }
        >
          <TabsList>
            {tabs.map((option) => (
              <TabsTrigger key={option} value={option}>
                {option === "all" ? "All" : tabLabels[option]}
              </TabsTrigger>
            ))}
          </TabsList>
          <TabsContent value={tab} className="mt-4">
            {visible.length > 0 ? (
              <div className="bg-card rounded-2xl p-2">
                <ItemGroup>
                  {visible.map((entry) =>
                    entry.kind === "submission" ? (
                      <SubmissionRow key={entry.item.id} item={entry.item} />
                    ) : (
                      <ListingRow
                        key={entry.item.slug}
                        item={entry.item}
                        state={entry.state}
                      />
                    )
                  )}
                </ItemGroup>
              </div>
            ) : (
              <div className="bg-card rounded-2xl">
                <EmptySubmissions status={status} />
              </div>
            )}
          </TabsContent>
        </Tabs>
      </div>
      <Outlet />
    </main>
  );
};

export const Route = createFileRoute("/_auth/submissions")({
  validateSearch: z.object({
    status: z
      .enum(tabs.slice(1) as [State, ...State[]])
      .optional()
      .catch(undefined),
    error: z.string().optional().catch(undefined),
  }),
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(
        context.trpc.submission.mine.queryOptions()
      ),
      context.queryClient.ensureQueryData(
        context.trpc.listing.mine.queryOptions()
      ),
    ]),
  head: () => ({ meta: [{ title: `Submissions · ${SITE_NAME}` }] }),
  component: SubmissionsPage,
});
