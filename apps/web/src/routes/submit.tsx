import { GithubIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { CAPTURES_PER_USER_PER_DAY } from "@swapui/api/capture-limits";
import { DESCRIPTION_MAX, TITLE_MAX } from "@swapui/api/listing-input";
import {
  MAX_IN_REVIEW,
  NEEDS_DESCRIPTION,
  NEEDS_TITLE,
  submitInput,
} from "@swapui/api/submission-input";
import { Button } from "@swapui/ui/components/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@swapui/ui/components/field";
import { Input } from "@swapui/ui/components/input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@swapui/ui/components/input-group";
import { Spinner } from "@swapui/ui/components/spinner";
import { Textarea } from "@swapui/ui/components/textarea";
import { toast } from "@swapui/ui/components/toast";
import { useForm } from "@tanstack/react-form";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";

import { FrontendCover } from "@/components/frontend-card";
import { authClient } from "@/lib/auth-client";
import { SITE_NAME } from "@/lib/frontends";
import { submitAllowance } from "@/lib/submit-rules";
import type { SubmitAllowance } from "@/lib/submit-rules";
import { useTRPC } from "@/utils/trpc";

const FeedBackdrop = () => {
  const trpc = useTRPC();
  const { data } = useQuery(trpc.frontend.list.queryOptions());
  const covers = (data ?? []).filter((item) => item.coverUrl).slice(0, 9);

  return (
    <div
      aria-hidden="true"
      className="relative hidden overflow-hidden lg:block"
    >
      <div className="absolute inset-y-10 -right-24 left-0 overflow-hidden rounded-l-3xl">
        <div className="columns-3 gap-3 p-3 opacity-60 blur-xs saturate-50">
          {covers.map((item) => (
            <div
              key={item.slug}
              className="bg-card mb-3 overflow-hidden rounded-2xl"
            >
              <FrontendCover item={item} />
            </div>
          ))}
        </div>
        <div className="from-background via-background/40 absolute inset-0 bg-linear-to-r to-transparent" />
      </div>
    </div>
  );
};

const allowanceText = (allowance: SubmitAllowance) => {
  if (allowance.kind === "daily-limit") {
    return `You've reached today's limit of ${CAPTURES_PER_USER_PER_DAY} frontends. Send the next one tomorrow (UTC).`;
  }
  if (allowance.kind === "in-progress-limit") {
    return `You have ${MAX_IN_REVIEW} previews in progress. Send another once one of them is ready.`;
  }
  return allowance.sentToday > 0
    ? `You can send ${allowance.leftToday} more today.`
    : null;
};

const AllowanceNote = ({ allowance }: { allowance: SubmitAllowance }) => {
  const text = allowanceText(allowance);
  return text ? (
    <p className="text-muted-foreground text-xs/relaxed">{text}</p>
  ) : null;
};

type SubmitField = "url" | "title" | "description";

// The server names a missing title or description; anything else is about the link.
const fieldFor = (message: string): SubmitField => {
  if (message === NEEDS_TITLE) {
    return "title";
  }
  if (message === NEEDS_DESCRIPTION) {
    return "description";
  }
  return "url";
};

const focusField = (name: SubmitField) =>
  document.querySelector<HTMLElement>(`#${name}`)?.focus();

const SubmitForm = ({ signedIn }: { signedIn: boolean }) => {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const usage = useQuery({
    ...trpc.submission.allowance.queryOptions(),
    enabled: signedIn,
  });
  const allowance = submitAllowance(
    usage.data ?? { sentToday: 0, inProgress: 0 }
  );
  const blocked = allowance.kind !== "open";
  const create = useMutation(trpc.submission.create.mutationOptions());

  const form = useForm({
    defaultValues: { url: "", title: "", description: "" },
    validators: { onChange: submitInput, onSubmit: submitInput },
    onSubmitInvalid: ({ formApi }) => {
      const firstInvalid = (["url", "title", "description"] as const).find(
        (name) => (formApi.getFieldMeta(name)?.errors.length ?? 0) > 0
      );
      focusField(firstInvalid ?? "url");
    },
    onSubmit: async ({ value, formApi }) => {
      try {
        const created = await create.mutateAsync(value);
        await queryClient.invalidateQueries({
          queryKey: trpc.submission.pathKey(),
        });
        toast.success("Checks passed", {
          description: `We're building ${created.title} and generating its preview.`,
        });
        navigate({ to: "/submissions/$id", params: { id: created.id } });
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : "We couldn't reach GitHub. Check the link and try again.";
        const field = fieldFor(message);
        formApi.setFieldMeta(field, (meta) => ({
          ...meta,
          isTouched: true,
          errorMap: { onSubmit: { message } },
        }));
        focusField(field);
        await queryClient.invalidateQueries({
          queryKey: trpc.submission.allowance.queryKey(),
        });
      }
    },
  });

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        form.handleSubmit();
      }}
      className="flex flex-col gap-6"
    >
      <FieldGroup>
        <form.Field name="url">
          {(field) => {
            const invalid =
              field.state.meta.isTouched && field.state.meta.errors.length > 0;
            const descriptionId = `${field.name}-description`;
            const errorId = `${field.name}-error`;
            return (
              <Field data-invalid={invalid || undefined}>
                <FieldLabel htmlFor={field.name}>GitHub link</FieldLabel>
                <InputGroup size="lg">
                  <InputGroupAddon>
                    <HugeiconsIcon icon={GithubIcon} strokeWidth={2} />
                  </InputGroupAddon>
                  <InputGroupInput
                    id={field.name}
                    name={field.name}
                    type="url"
                    inputMode="url"
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="https://github.com/you/t3code/tree/my-frontend"
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(event) => field.handleChange(event.target.value)}
                    aria-invalid={invalid || undefined}
                    aria-describedby={
                      invalid ? `${descriptionId} ${errorId}` : descriptionId
                    }
                  />
                </InputGroup>
                <FieldDescription id={descriptionId}>
                  A branch of your pingdotgg/t3code fork, or .patch or .diff
                  files that change apps/web, or a folder holding them.
                </FieldDescription>
                {invalid ? (
                  <FieldError id={errorId} errors={field.state.meta.errors} />
                ) : null}
              </Field>
            );
          }}
        </form.Field>
        <form.Field name="title">
          {(field) => {
            const invalid =
              field.state.meta.isTouched && field.state.meta.errors.length > 0;
            const descriptionId = `${field.name}-description`;
            const errorId = `${field.name}-error`;
            return (
              <Field data-invalid={invalid || undefined}>
                <FieldLabel htmlFor={field.name}>Title</FieldLabel>
                <Input
                  id={field.name}
                  name={field.name}
                  autoComplete="off"
                  maxLength={TITLE_MAX}
                  placeholder="Recent models in the picker"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(event) => field.handleChange(event.target.value)}
                  aria-invalid={invalid || undefined}
                  aria-describedby={
                    invalid ? `${descriptionId} ${errorId}` : descriptionId
                  }
                />
                <FieldDescription id={descriptionId}>
                  Shown on your listing. Leave it empty to use the title in your
                  frontend.json.
                </FieldDescription>
                {invalid ? (
                  <FieldError id={errorId} errors={field.state.meta.errors} />
                ) : null}
              </Field>
            );
          }}
        </form.Field>
        <form.Field name="description">
          {(field) => {
            const invalid =
              field.state.meta.isTouched && field.state.meta.errors.length > 0;
            const descriptionId = `${field.name}-description`;
            const errorId = `${field.name}-error`;
            return (
              <Field data-invalid={invalid || undefined}>
                <FieldLabel htmlFor={field.name}>Description</FieldLabel>
                <Textarea
                  id={field.name}
                  name={field.name}
                  maxLength={DESCRIPTION_MAX}
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(event) => field.handleChange(event.target.value)}
                  aria-invalid={invalid || undefined}
                  aria-describedby={
                    invalid ? `${descriptionId} ${errorId}` : descriptionId
                  }
                />
                <FieldDescription id={descriptionId}>
                  What it changes, in a sentence or two. Leave it empty to use
                  your frontend.json. You can edit both later.
                </FieldDescription>
                {invalid ? (
                  <FieldError id={errorId} errors={field.state.meta.errors} />
                ) : null}
              </Field>
            );
          }}
        </form.Field>
      </FieldGroup>
      {signedIn ? <AllowanceNote allowance={allowance} /> : null}
      <div className="flex items-center justify-between gap-3">
        <Button
          shape="pill"
          type="button"
          variant="secondary"
          size="xl"
          render={<Link to="/" />}
        >
          Cancel
        </Button>
        {signedIn ? (
          <form.Subscribe selector={(state) => state.isSubmitting}>
            {(isSubmitting) => (
              <Button
                shape="pill"
                type="submit"
                size="xl"
                disabled={isSubmitting || blocked}
              >
                {isSubmitting ? <Spinner data-icon="inline-start" /> : null}
                {isSubmitting ? "Checking on GitHub" : "Share frontend"}
              </Button>
            )}
          </form.Subscribe>
        ) : (
          <Button
            shape="pill"
            size="xl"
            render={<Link to="/login" search={{ redirect: "/submit" }} />}
          >
            Log in to continue
          </Button>
        )}
      </div>
    </form>
  );
};

const SubmitPage = () => {
  const { data: session, isPending } = authClient.useSession();

  return (
    <main className="max-w-page mx-auto grid w-full flex-1 lg:grid-cols-[minmax(0,34rem)_1fr]">
      <div className="flex flex-col gap-8 px-4 pt-10 pb-16 sm:px-10 lg:justify-center lg:px-16">
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-medium tracking-tight">
            Share your frontend
          </h1>
          <p className="text-muted-foreground max-w-[46ch] text-sm/relaxed text-pretty">
            Paste a GitHub link. We build it on the latest T3 Code, capture the
            preview for you and list your frontend as soon as it&apos;s ready.
          </p>
        </div>
        {isPending ? <Spinner /> : <SubmitForm signedIn={Boolean(session)} />}
      </div>
      <FeedBackdrop />
    </main>
  );
};

export const Route = createFileRoute("/submit")({
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(
      context.trpc.frontend.list.queryOptions()
    ),
  head: () => ({ meta: [{ title: `Share your frontend · ${SITE_NAME}` }] }),
  component: SubmitPage,
});
