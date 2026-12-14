import { ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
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
import { z } from "zod";

import { CoverFrame } from "@/components/cover-frame";
import {
  SubmissionStatusLabel,
  capturePhase,
  statusLabels,
} from "@/components/submission-status";
import { SITE_NAME, timeAgo } from "@/lib/frontends";
import { useTRPC } from "@/utils/trpc";

const tabs = ["all", ...submissionStatuses] as const;
type Tab = (typeof tabs)[number];

const emptyTitles: Record<Exclude<Tab, "all">, string> = {
  "in-review": "Nothing in progress",
  selected: "Nothing listed yet",
  "not-selected": "Nothing failed",
};

const EmptySubmissions = ({ status }: { status?: Exclude<Tab, "all"> }) => {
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

  const tab = status ?? "all";

  return (
    <main className="max-w-page mx-auto flex w-full flex-1 flex-col px-4 pt-10 pb-20 sm:px-5">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
        <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <h1 className="text-2xl font-medium tracking-tight">Submissions</h1>
          {submissions.length > 0 ? (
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
        <Tabs
          value={tab}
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
            {tabs.map((option) => (
              <TabsTrigger key={option} value={option}>
                {option === "all" ? "All" : statusLabels[option]}
              </TabsTrigger>
            ))}
          </TabsList>
          <TabsContent value={tab} className="mt-4">
            {visible.length > 0 ? (
              <div className="bg-card rounded-2xl p-2">
                <ItemGroup>
                  {visible.map((item) => (
                    <Item
                      key={item.id}
                      render={
                        <Link
                          to="/submissions/$id"
                          params={{ id: item.id }}
                          search={(prev) => prev}
                        />
                      }
                    >
                      <div className="w-20 shrink-0 overflow-hidden rounded-lg sm:w-28">
                        <CoverFrame
                          state={item.coverState}
                          src={item.coverUrl}
                          queued={capturePhase(item) === "queued"}
                        />
                      </div>
                      <ItemContent className="min-w-0">
                        <ItemTitle>{item.title}</ItemTitle>
                        <ItemDescription>
                          <SubmissionStatusLabel item={item} />
                        </ItemDescription>
                        <p className="text-muted-foreground text-xs/relaxed">
                          {item.owner}/<wbr />
                          {item.repo}
                          {"\u00A0· "}
                          <span className="inline-block">
                            Sent {timeAgo(item.createdAt)}
                          </span>
                        </p>
                      </ItemContent>
                      <ItemActions>
                        <HugeiconsIcon
                          icon={ArrowRight01Icon}
                          strokeWidth={2}
                          className="text-muted-foreground size-4"
                          aria-hidden="true"
                        />
                      </ItemActions>
                    </Item>
                  ))}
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
    status: z.enum(submissionStatuses).optional().catch(undefined),
  }),
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(
      context.trpc.submission.mine.queryOptions()
    ),
  head: () => ({ meta: [{ title: `Submissions · ${SITE_NAME}` }] }),
  component: SubmissionsPage,
});
