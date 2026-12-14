import { GithubIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { SubmissionSource } from "@swapui/db/catalog-values";
import { Badge } from "@swapui/ui/components/badge";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@swapui/ui/components/breadcrumb";
import { Button } from "@swapui/ui/components/button";
import { toast } from "@swapui/ui/components/toast";
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import {
  Link,
  createFileRoute,
  notFound,
  rootRouteId,
} from "@tanstack/react-router";
import { TRPCClientError } from "@trpc/client";
import type { ReactNode } from "react";

import { CoverFrame } from "@/components/cover-frame";
import {
  DetailPage,
  DetailPageBody,
  DetailPageMedia,
} from "@/components/detail-page";
import { EditDetails } from "@/components/edit-details";
import { CheckBadge, SectionLabel } from "@/components/security-checks";
import {
  SubmissionProgress,
  SubmissionStatusLabel,
  capturePhase,
} from "@/components/submission-status";
import { SITE_NAME, formatDay } from "@/lib/frontends";
import type { Submission } from "@/lib/frontends";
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

// Until the submission is listed; after that its listing page has the Edit button.
const EditSubmission = ({ item }: { item: Submission }) => {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const update = useMutation(trpc.submission.update.mutationOptions());
  return (
    <EditDetails
      details={{ title: item.title, description: item.description ?? "" }}
      slug={{ kind: "editable", slug: item.slug }}
      idPrefix={item.id}
      save={async (value) => {
        await update.mutateAsync({
          id: item.id,
          title: value.title,
          description: value.description,
          // Left empty, a submission sent before slugs gets one from its title when listed.
          ...(value.slug ? { slug: value.slug } : {}),
        });
        await queryClient.invalidateQueries({
          queryKey: trpc.submission.pathKey(),
        });
        toast.success("Details saved");
      }}
    />
  );
};

const SubmissionPage = () => {
  const { id } = Route.useParams();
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
    <DetailPage>
      <DetailPageMedia>
        <Breadcrumb>
          <BreadcrumbList>
            <BreadcrumbItem>
              <BreadcrumbLink render={<Link to="/submissions" />}>
                Submissions
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>{item.title}</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
        <div className="overflow-hidden rounded-3xl">
          <CoverFrame
            state={item.coverState}
            src={item.coverUrl}
            alt={`Preview of ${item.title}`}
            eager
            queued={capturePhase(item) === "queued"}
          />
        </div>
      </DetailPageMedia>
      <DetailPageBody>
        <div className="flex flex-col gap-2">
          <Badge variant="secondary" className="w-fit">
            <SubmissionStatusLabel item={item} />
          </Badge>
          <h1 className="text-2xl font-medium tracking-tight text-balance">
            {item.title}
          </h1>
          <p className="text-muted-foreground text-sm/relaxed break-words">
            {item.owner}/{item.repo} · {item.ref}
            {item.path ? ` · ${item.path}` : ""} · sent{" "}
            {formatDay(item.createdAt)}
          </p>
          {item.description ? (
            <p className="text-muted-foreground pt-1 text-sm/relaxed text-pretty">
              {item.description}
            </p>
          ) : null}
          {item.status === "in-review" && item.frontendSlug === null ? (
            <EditSubmission item={item} />
          ) : null}
        </div>
        <SubmissionProgress item={item} />
        <section aria-labelledby="check-title" className="flex flex-col gap-3">
          <SectionLabel id="check-title">Security checks</SectionLabel>
          <ul className="flex flex-col gap-3">
            <CheckRow name="T3 Code frontend" ok>
              {sourceLabels[check.source]}, {check.files.length}{" "}
              {check.files.length === 1 ? "file" : "files"} changed at commit{" "}
              {check.commit.slice(0, 10)}.
            </CheckRow>
            <CheckRow name="Server and desktop untouched" ok>
              Nothing under apps/server or apps/desktop changes.
            </CheckRow>
            <CheckRow name="Only apps/web" ok={check.outsideWeb.length === 0}>
              {check.outsideWeb.length === 0
                ? "Every change sits under apps/web."
                : `Also changes ${listFiles(check.outsideWeb)}.`}
            </CheckRow>
          </ul>
        </section>
        <Button
          variant="secondary"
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
      </DetailPageBody>
    </DetailPage>
  );
};

export const Route = createFileRoute("/_auth/submissions_/$id")({
  loader: async ({ context, params }) => {
    try {
      const item = await context.queryClient.ensureQueryData(
        context.trpc.submission.byId.queryOptions({ id: params.id })
      );
      return { title: item.title };
    } catch (error) {
      if (
        error instanceof TRPCClientError &&
        error.data?.code === "NOT_FOUND"
      ) {
        throw notFound({ routeId: rootRouteId });
      }
      throw error;
    }
  },
  head: ({ loaderData }) => ({
    meta: loaderData
      ? [{ title: `${loaderData.title} · Submissions · ${SITE_NAME}` }]
      : [],
  }),
  component: SubmissionPage,
});
