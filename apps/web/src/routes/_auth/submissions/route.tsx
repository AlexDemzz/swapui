import { submissionStatuses } from "@swapui/db/catalog-values";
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
  ItemSeparator,
  ItemTitle,
} from "@swapui/ui/components/item";
import {
  Tabs,
  TabsList,
  TabsTrigger,
} from "@swapui/ui/components/tabs";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, Outlet, createFileRoute } from "@tanstack/react-router";
import { Fragment } from "react";
import { z } from "zod";

import { CoverFrame } from "@/components/cover-frame";
import {
  SubmissionStatusLabel,
  statusLabels,
} from "@/components/submission-status";
import { SITE_NAME, timeAgo } from "@/lib/frontends";
import { useTRPC } from "@/utils/trpc";

const tabs = ["all", ...submissionStatuses] as const;
type Tab = (typeof tabs)[number];

const SubmissionsPage = () => {
  const trpc = useTRPC();
  const { data: submissions } = useSuspenseQuery(
    trpc.submission.mine.queryOptions()
  );
  const { status } = Route.useSearch();
  const navigate = Route.useNavigate();
  const visible = status
    ? submissions.filter((item) => item.status === status)
    : submissions;

  return (
    <main className="max-w-page mx-auto flex w-full flex-1 flex-col gap-6 px-4 pt-10 pb-20 *:max-w-3xl sm:px-5">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-medium tracking-tight">Submissions</h1>
        <Button
          shape="pill"
          size="xl"
          variant="secondary"
          render={<Link to="/submit" />}
        >
          Submit a frontend
        </Button>
      </div>
      <Tabs
        value={status ?? "all"}
        onValueChange={(value) =>
          navigate({
            search: {
              status:
                value === "all" ? undefined : (value as Exclude<Tab, "all">),
            },
          })
        }
      >
        <TabsList>
          {tabs.map((tab) => (
            <TabsTrigger key={tab} value={tab}>
              {tab === "all" ? "All" : statusLabels[tab]}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      {visible.length > 0 ? (
        <div className="bg-card rounded-2xl p-2">
          <ItemGroup>
            {visible.map((item, index) => (
              <Fragment key={item.id}>
                {index > 0 ? <ItemSeparator /> : null}
                <Item>
                  <div className="w-24 shrink-0 overflow-hidden rounded-lg">
                    <CoverFrame state={item.coverState} src={item.coverUrl} />
                  </div>
                  <ItemContent>
                    <ItemTitle>{item.title}</ItemTitle>
                    <ItemDescription>
                      <span className="flex flex-wrap items-center gap-x-2">
                        <SubmissionStatusLabel
                          status={item.status}
                          coverState={item.coverState}
                        />
                        <span aria-hidden="true">·</span>
                        <span>
                          {item.owner}/{item.repo}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>Sent {timeAgo(item.createdAt)}</span>
                      </span>
                    </ItemDescription>
                  </ItemContent>
                  <ItemActions>
                    <Button
                      shape="pill"
                      variant="secondary"
                      size="xl"
                      render={
                        <Link
                          to="/submissions/$id"
                          params={{ id: item.id }}
                          search={(prev) => prev}
                        />
                      }
                    >
                      View
                    </Button>
                  </ItemActions>
                </Item>
              </Fragment>
            ))}
          </ItemGroup>
        </div>
      ) : (
        <div className="bg-card rounded-2xl">
          <Empty>
            <EmptyHeader>
              <EmptyTitle>
                {status
                  ? `Nothing ${statusLabels[status].toLowerCase()}`
                  : "No submissions yet"}
              </EmptyTitle>
              <EmptyDescription>
                Share a branch of your T3 Code fork. We check it, then review it
                by hand.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button shape="pill" size="xl" render={<Link to="/submit" />}>
                Share your frontend
              </Button>
            </EmptyContent>
          </Empty>
        </div>
      )}
      <Outlet />
    </main>
  );
};

export const Route = createFileRoute("/_auth/submissions")({
  validateSearch: z.object({
    status: z.enum(submissionStatuses).optional().catch(undefined),
  }),
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(
      context.trpc.submission.mine.queryOptions()
    ),
  head: () => ({ meta: [{ title: `Submissions · ${SITE_NAME}` }] }),
  component: SubmissionsPage,
});
