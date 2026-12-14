import { GithubIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  DESCRIPTION_MAX,
  TITLE_MAX,
  listingFields,
} from "@swapui/api/listing-input";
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
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@swapui/ui/components/field";
import { Input } from "@swapui/ui/components/input";
import { Spinner } from "@swapui/ui/components/spinner";
import { Textarea } from "@swapui/ui/components/textarea";
import { toast } from "@swapui/ui/components/toast";
import { useForm } from "@tanstack/react-form";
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

// Until the submission is listed; its listing is edited from the Submissions list after that.
const EditDetails = ({ item }: { item: Submission }) => {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const update = useMutation(trpc.submission.update.mutationOptions());

  const form = useForm({
    defaultValues: { title: item.title, description: item.description ?? "" },
    validators: { onChange: listingFields, onSubmit: listingFields },
    onSubmit: async ({ value, formApi }) => {
      const saved = await update
        .mutateAsync({ id: item.id, ...value })
        .catch(() => null);
      if (!saved) {
        return;
      }
      formApi.reset({
        title: saved.title,
        description: saved.description ?? "",
      });
      await queryClient.invalidateQueries({
        queryKey: trpc.submission.pathKey(),
      });
      toast.success("Details saved");
    },
  });

  return (
    <section aria-labelledby="details-title" className="flex flex-col gap-3">
      <SectionLabel id="details-title">Listing details</SectionLabel>
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          form.handleSubmit();
        }}
        className="flex flex-col gap-3"
      >
        <FieldGroup>
          <form.Field name="title">
            {(field) => {
              const invalid =
                field.state.meta.isTouched &&
                field.state.meta.errors.length > 0;
              const id = `${item.id}-title`;
              return (
                <Field data-invalid={invalid || undefined}>
                  <FieldLabel htmlFor={id}>Title</FieldLabel>
                  <Input
                    id={id}
                    name={field.name}
                    autoComplete="off"
                    maxLength={TITLE_MAX}
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(event) => field.handleChange(event.target.value)}
                    aria-invalid={invalid || undefined}
                    aria-describedby={invalid ? `${id}-error` : undefined}
                  />
                  {invalid ? (
                    <FieldError
                      id={`${id}-error`}
                      errors={field.state.meta.errors}
                    />
                  ) : null}
                </Field>
              );
            }}
          </form.Field>
          <form.Field name="description">
            {(field) => {
              const invalid =
                field.state.meta.isTouched &&
                field.state.meta.errors.length > 0;
              const id = `${item.id}-description`;
              return (
                <Field data-invalid={invalid || undefined}>
                  <FieldLabel htmlFor={id}>Description</FieldLabel>
                  <Textarea
                    id={id}
                    name={field.name}
                    maxLength={DESCRIPTION_MAX}
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(event) => field.handleChange(event.target.value)}
                    aria-invalid={invalid || undefined}
                    aria-describedby={invalid ? `${id}-error` : undefined}
                  />
                  {invalid ? (
                    <FieldError
                      id={`${id}-error`}
                      errors={field.state.meta.errors}
                    />
                  ) : null}
                </Field>
              );
            }}
          </form.Field>
        </FieldGroup>
        {update.error ? <FieldError>{update.error.message}</FieldError> : null}
        <form.Subscribe
          selector={(state) => [state.isSubmitting, state.isDefaultValue]}
        >
          {([isSubmitting, isDefaultValue]) => (
            <Button
              shape="pill"
              type="submit"
              size="xl"
              className="self-start"
              disabled={isSubmitting || isDefaultValue}
            >
              {isSubmitting ? <Spinner data-icon="inline-start" /> : null}
              Save details
            </Button>
          )}
        </form.Subscribe>
      </form>
    </section>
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
        </div>
        <SubmissionProgress item={item} />
        {item.frontendSlug === null ? <EditDetails item={item} /> : null}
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
