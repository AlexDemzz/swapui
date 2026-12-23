import {
  ArrowRight01Icon,
  FilterHorizontalIcon,
  SentIcon,
} from "@hugeicons/core-free-icons";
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
  ItemMedia,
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
import { z } from "zod";

import { CoverFrame } from "@/components/cover-frame";
import { EmptyIcon } from "@/components/empty-icon";
import { LinkGithub } from "@/components/manage-listing";
import { ReleaseBadge } from "@/components/security-checks";
import {
  SubmissionStatusLabel,
  capturePhase,
  statusIcons,
  statusLabels,
} from "@/components/submission-status";
import { SITE_NAME, timeAgo } from "@/lib/frontends";
import type { Listing, Submission } from "@/lib/frontends";
import { useTRPC } from "@/utils/trpc";

const tabs = ["all", ...submissionStatuses] as const;
type Tab = (typeof tabs)[number];
type State = Exclude<Tab, "all">;

const emptyTitles: Record<State, string> = {
  "in-review": "Nothing in progress",
  selected: "Nothing listed yet",
  "not-selected": "Nothing failed",
};

type Entry =
  | { kind: "submission"; state: State; at: Date; item: Submission }
  | { kind: "listing"; state: State; at: Date; item: Listing };

const isVisible = (item: Listing) =>
  (visibleCoverStates as readonly string[]).includes(item.coverState);

const listingState = (item: Listing): State =>
  isVisible(item) ? "selected" : "in-review";

// While anything is still being captured, the list polls so a finished capture shows without a reload.
const PENDING_REFRESH_MS = 10_000;

const isSubmissionPending = (item: Submission) =>
  item.status === "in-review" &&
  item.frontendSlug === null &&
  item.coverState !== "failed";

const isListingPending = (item: Listing) =>
  item.removedAt === null && !isVisible(item);

// A listed submission shows as its listing when the user owns it, so it links to that page.
// Removed listings leave the list, and so do their submissions.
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
    ...listings
      .filter((item) => item.removedAt === null)
      .map((item) => ({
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
      <Empty variant="outline">
        <EmptyHeader>
          <EmptyIcon icon={FilterHorizontalIcon} />
          <EmptyTitle>{emptyTitles[status]}</EmptyTitle>
        </EmptyHeader>
        <EmptyContent>
          <Button
            shape="pill"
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
    <Empty variant="outline">
      <EmptyHeader>
        <EmptyIcon icon={SentIcon} />
        <EmptyTitle>No submissions yet</EmptyTitle>
        <EmptyDescription>
          Submit a frontend and follow its preview here until it&apos;s listed.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button shape="pill" render={<Link to="/submit" />}>
          Submit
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

const RowMeta = ({ at, children }: { at: Date; children: ReactNode }) => (
  <ItemDescription>
    <span className="flex flex-wrap items-center gap-x-1.5">
      {children}
      <span className="whitespace-nowrap">· {timeAgo(at)}</span>
    </span>
  </ItemDescription>
);

const RowCover = ({ children }: { children: ReactNode }) => (
  <ItemMedia variant="cover">{children}</ItemMedia>
);

const SubmissionRow = ({ item }: { item: Submission }) => (
  <Item
    variant="card"
    size="media"
    render={
      item.frontendSlug ? (
        <Link to="/f/$slug" params={{ slug: item.frontendSlug }} />
      ) : (
        <Link
          to="/submissions/$id"
          params={{ id: item.id }}
          search={(prev) => prev}
        />
      )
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
      <RowMeta at={item.createdAt}>
        <SubmissionStatusLabel item={item} />
      </RowMeta>
    </ItemContent>
    <RowArrow />
  </Item>
);

const ListingRow = ({ item, state }: { item: Listing; state: State }) => {
  // A listed listing that doesn't work on the newest release yet says so; one that works doesn't.
  const releaseToShow =
    state === "selected" && item.release?.state !== "works"
      ? item.release
      : null;
  const content = (
    <>
      <RowCover>
        <CoverFrame state={item.coverState} src={item.coverUrl} />
      </RowCover>
      <ItemContent className="min-w-0">
        <ItemTitle>{item.title}</ItemTitle>
        <RowMeta at={item.addedAt}>
          <span className="inline-flex items-center gap-1.5">
            <HugeiconsIcon
              icon={statusIcons[state]}
              strokeWidth={2}
              className="size-3.5"
            />
            {state === "in-review" ? "Not listed yet" : statusLabels[state]}
          </span>
          {releaseToShow ? <ReleaseBadge status={releaseToShow} /> : null}
        </RowMeta>
        {item.sourceError ? (
          <ItemDescription>
            Your last push isn&apos;t installed yet. {item.sourceError}
          </ItemDescription>
        ) : null}
        {item.release?.state === "broken" && item.brokenReason ? (
          <ItemDescription>{item.brokenReason}</ItemDescription>
        ) : null}
      </ItemContent>
    </>
  );
  // A listing without a visible cover has no public page yet.
  return state === "selected" ? (
    <Item
      variant="card"
      size="media"
      render={<Link to="/f/$slug" params={{ slug: item.slug }} />}
    >
      {content}
      <RowArrow />
    </Item>
  ) : (
    <Item variant="card" size="media">
      {content}
    </Item>
  );
};

const SubmissionsPage = () => {
  const trpc = useTRPC();
  const { data: submissions } = useSuspenseQuery(
    trpc.submission.mine.queryOptions(undefined, {
      refetchInterval: (query) =>
        query.state.data?.some(isSubmissionPending)
          ? PENDING_REFRESH_MS
          : false,
    })
  );
  // A submission that finishes becomes a listing, so listings poll while submissions do.
  const submissionsPending = submissions.some(isSubmissionPending);
  const {
    data: { githubLinked, listings },
  } = useSuspenseQuery(
    trpc.listing.mine.queryOptions(undefined, {
      refetchInterval: (query) =>
        submissionsPending || query.state.data?.listings.some(isListingPending)
          ? PENDING_REFRESH_MS
          : false,
    })
  );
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
        <h1 className="text-2xl font-medium tracking-tight">Submissions</h1>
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
                {option === "all" ? "All" : statusLabels[option]}
              </TabsTrigger>
            ))}
          </TabsList>
          <TabsContent value={tab} className="mt-4">
            {visible.length > 0 ? (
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
            ) : (
              <EmptySubmissions status={status} />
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
