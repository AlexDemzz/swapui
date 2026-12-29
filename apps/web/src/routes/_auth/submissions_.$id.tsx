import { Delete02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { SubmissionSource } from "@swapui/db/catalog-values";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@swapui/ui/components/breadcrumb";
import { Button } from "@swapui/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@swapui/ui/components/dialog";
import { FieldError } from "@swapui/ui/components/field";
import { Spinner } from "@swapui/ui/components/spinner";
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
  redirect,
  rootRouteId,
  useNavigate,
} from "@tanstack/react-router";
import { TRPCClientError } from "@trpc/client";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";

import { CoverFrame } from "@/components/cover-frame";
import {
  DetailPage,
  DetailPageBody,
  DetailPageMedia,
} from "@/components/detail-page";
import { EditDetails } from "@/components/edit-details";
import { QuietIcon } from "@/components/frontend-detail";
import { GithubLogo } from "@/components/github-logo";
import { RefreshButton } from "@/components/manage-listing";
import { CheckBadge, SectionLabel } from "@/components/security-checks";
import {
  SubmissionPreview,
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
      details={{
        title: item.title,
        description: item.description ?? "",
        kind: item.kind,
        replaces: item.replaces ?? [],
      }}
      slug={{ kind: "editable", slug: item.slug }}
      idPrefix={item.id}
      save={async (value) => {
        await update.mutateAsync({
          id: item.id,
          title: value.title,
          description: value.description,
          kind: value.kind,
          replaces: value.replaces,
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

const DeleteSubmission = ({ item }: { item: Submission }) => {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const remove = useMutation(
    trpc.submission.remove.mutationOptions({
      onSuccess: async () => {
        setOpen(false);
        toast.success(`${item.title} is deleted`);
        await navigate({ to: "/submissions" });
        queryClient.removeQueries({
          queryKey: trpc.submission.byId.queryKey({ id: item.id }),
        });
        await queryClient.invalidateQueries({
          queryKey: trpc.submission.mine.queryKey(),
        });
      },
    })
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          remove.reset();
        }
      }}
    >
      <DialogTrigger
        render={
          <Button shape="pill" size="sm" type="button" variant="secondary" />
        }
      >
        <HugeiconsIcon
          icon={Delete02Icon}
          strokeWidth={2}
          data-icon="inline-start"
        />
        Delete
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete {item.title}?</DialogTitle>
          <DialogDescription>
            It leaves your submissions. You can&apos;t undo this.
          </DialogDescription>
        </DialogHeader>
        {remove.error ? <FieldError>{remove.error.message}</FieldError> : null}
        <DialogFooter>
          <DialogClose
            render={<Button shape="pill" type="button" variant="secondary" />}
          >
            Cancel
          </DialogClose>
          <Button
            shape="pill"
            type="button"
            variant="destructive"
            disabled={remove.isPending}
            onClick={() => remove.mutate({ id: item.id })}
          >
            {remove.isPending ? <Spinner data-icon="inline-start" /> : null}
            Delete submission
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

const FailedActions = ({ item }: { item: Submission }) => {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const refresh = useMutation(
    trpc.submission.refresh.mutationOptions({
      onSuccess: () =>
        queryClient.invalidateQueries({ queryKey: trpc.submission.pathKey() }),
    })
  );
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <RefreshButton
          pending={refresh.isPending}
          onClick={() => refresh.mutate({ id: item.id })}
        />
        <DeleteSubmission item={item} />
      </div>
      {refresh.error ? <FieldError>{refresh.error.message}</FieldError> : null}
    </div>
  );
};

const SubmissionAction = ({ item }: { item: Submission }) => {
  if (item.frontendSlug !== null) {
    return null;
  }
  if (item.status === "in-review") {
    return <EditSubmission item={item} />;
  }
  if (item.status === "not-selected") {
    return <FailedActions item={item} />;
  }
  return null;
};

const SubmissionPage = () => {
  const { id } = Route.useParams();
  const trpc = useTRPC();
  const { data: item } = useSuspenseQuery(
    trpc.submission.byId.queryOptions(
      { id },
      {
        // Until it's listed or fails, so the page can hand over to the listing.
        refetchInterval: (query) => {
          const { data } = query.state;
          return data?.status === "in-review" &&
            data.frontendSlug === null &&
            data.coverState !== "failed"
            ? PENDING_REFRESH_MS
            : false;
        },
      }
    )
  );
  const { check } = item;
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  useEffect(() => {
    if (item.frontendSlug) {
      queryClient.removeQueries({ queryKey: trpc.frontend.list.queryKey() });
      navigate({
        to: "/f/$slug",
        params: { slug: item.frontendSlug },
        replace: true,
      });
    }
  }, [item.frontendSlug, navigate, queryClient, trpc]);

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
        <div className="card-panel [--panel-radius:var(--radius-2xl)]">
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
          <div className="flex items-center justify-between gap-3">
            <SubmissionAction item={item} />
            <div className="ms-auto -me-3">
              <QuietIcon label="Open on GitHub" href={item.sourceUrl}>
                <GithubLogo />
              </QuietIcon>
            </div>
          </div>
        </div>
        <SubmissionPreview item={item} />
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
      // A submission page only lasts until it's listed; the listing page takes over.
      if (item.frontendSlug) {
        // The cached catalog predates the new listing.
        context.queryClient.removeQueries({
          queryKey: context.trpc.frontend.list.queryKey(),
        });
        throw redirect({
          to: "/f/$slug",
          params: { slug: item.frontendSlug },
          replace: true,
        });
      }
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
