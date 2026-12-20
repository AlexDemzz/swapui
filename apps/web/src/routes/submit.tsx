import { GithubIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { MAX_IN_REVIEW_PER_USER } from "@swapui/api/capture-limits";
import {
  DESCRIPTION_MAX,
  SLUG_MAX,
  TITLE_MAX,
  slugify,
} from "@swapui/api/listing-input";
import {
  SLUG_TAKEN,
  linkInput,
  submitInput,
} from "@swapui/api/submission-input";
import type { FrontendKind, ReplaceableArea } from "@swapui/db/catalog-values";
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
  InputGroupText,
} from "@swapui/ui/components/input-group";
import {
  Onboarding,
  OnboardingContent,
  OnboardingDescription,
  OnboardingFooter,
  OnboardingHeader,
  OnboardingNav,
  OnboardingStep,
  OnboardingTitle,
  useOnboarding,
} from "@swapui/ui/components/onboarding";
import { Spinner } from "@swapui/ui/components/spinner";
import { Textarea } from "@swapui/ui/components/textarea";
import { toast } from "@swapui/ui/components/toast";
import { useForm } from "@tanstack/react-form";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { TRPCClientError } from "@trpc/client";
import { useState } from "react";

import { FrontendCover } from "@/components/frontend-card";
import { KindField, ReplacesField } from "@/components/kind-fields";
import { readyIn } from "@/components/submission-status";
import { getUser } from "@/functions/get-user";
import { authClient } from "@/lib/auth-client";
import { CLI, SITE_NAME } from "@/lib/frontends";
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
            <div key={item.slug} className="card-panel mb-3">
              <FrontendCover item={item} />
            </div>
          ))}
        </div>
        <div className="from-background via-background/40 absolute inset-0 bg-linear-to-r to-transparent" />
      </div>
    </div>
  );
};

interface QueueInfo {
  inReview: number;
  nextPosition: number;
}

const atCeiling = (queue: QueueInfo | undefined) =>
  queue !== undefined && queue.inReview >= MAX_IN_REVIEW_PER_USER;

const queueText = (queue: QueueInfo) => {
  if (atCeiling(queue)) {
    return `You have ${MAX_IN_REVIEW_PER_USER} frontends waiting or in progress. Send another once one of them is ready.`;
  }
  if (queue.nextPosition === 0) {
    return `Send it now and it starts right away, ${readyIn(0)}.`;
  }
  return `Send it now and it's ${readyIn(queue.nextPosition)}. People are served in turn.`;
};

const QueueNote = ({ queue }: { queue: QueueInfo | undefined }) =>
  queue ? (
    <p className="text-muted-foreground text-xs/relaxed tabular-nums">
      {queueText(queue)}
    </p>
  ) : null;

type SubmitField = "url" | "title" | "slug" | "description";

const focusField = (name: SubmitField) =>
  document.querySelector<HTMLElement>(`#${name}`)?.focus();

const isTooMany = (error: unknown) =>
  error instanceof TRPCClientError && error.data?.code === "TOO_MANY_REQUESTS";

const errorMessage = (error: unknown) =>
  error instanceof Error
    ? error.message
    : "We couldn't reach GitHub. Check the link and try again.";

// The site's onboarding transition: a step slides out the way the flow moves and the next one in.
const STEP_MOTION =
  "flex flex-col gap-6 px-1 transition duration-300 group-data-ending-style:opacity-0 group-data-starting-style:opacity-0 motion-safe:group-data-[direction=next]:group-data-ending-style:-translate-x-full motion-safe:group-data-[direction=next]:group-data-starting-style:translate-x-full motion-safe:group-data-[direction=previous]:group-data-ending-style:translate-x-full motion-safe:group-data-[direction=previous]:group-data-starting-style:-translate-x-full";

// The link GitHub was read for, and whether its frontend.json filled in the details.
interface Checked {
  url: string;
  filled: boolean;
}

const SubmitFlow = ({ signedIn }: { signedIn: boolean }) => {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { currentStep, setStep } = useOnboarding();
  const queue = useQuery({
    ...trpc.submission.queue.queryOptions(),
    enabled: signedIn,
  });
  const blocked = atCeiling(queue.data);
  const inspect = useMutation(trpc.submission.inspect.mutationOptions());
  const create = useMutation(trpc.submission.create.mutationOptions());
  const [checked, setChecked] = useState<Checked | null>(null);
  // The slug follows the title until the author edits it or frontend.json names one.
  const [slugFollowsTitle, setSlugFollowsTitle] = useState(true);
  const onDetails = currentStep === 2;

  const goTo = (step: 1 | 2, field: SubmitField) => {
    setStep(step);
    // The step's fields mount with this render.
    requestAnimationFrame(() => focusField(field));
  };

  const form = useForm({
    defaultValues: {
      url: "",
      title: "",
      slug: "",
      description: "",
      kind: null as FrontendKind | null,
      replaces: [] as ReplaceableArea[],
    },
    validators: { onChange: submitInput, onSubmit: submitInput },
    // The details mount after the link was checked, so a send must validate them, not stop early.
    canSubmitWhenInvalid: true,
    onSubmitInvalid: ({ formApi }) => {
      const firstInvalid = (["title", "slug", "description"] as const).find(
        (name) => (formApi.getFieldMeta(name)?.errors.length ?? 0) > 0
      );
      focusField(firstInvalid ?? "title");
    },
    onSubmit: async ({ value }) => {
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
        const message = errorMessage(error);
        if (message === SLUG_TAKEN) {
          form.setFieldMeta("slug", (meta) => ({
            ...meta,
            isTouched: true,
            errorMap: { onSubmit: { message } },
          }));
          focusField("slug");
        } else if (isTooMany(error)) {
          // About pace or the ceiling, not the link: the details stay as typed.
          toast.error(message);
        } else {
          showLinkError(message);
        }
        await queryClient.invalidateQueries({
          queryKey: trpc.submission.queue.queryKey(),
        });
      }
    },
  });

  const showLinkError = (message: string) => {
    form.setFieldMeta("url", (meta) => ({
      ...meta,
      isTouched: true,
      errorMap: { onSubmit: { message } },
    }));
    goTo(1, "url");
  };

  const checkLink = async () => {
    const url = form.getFieldValue("url");
    // Back on the link with it unchanged, the details keep what was typed.
    if (checked?.url === url) {
      goTo(2, "title");
      return;
    }
    const parsed = linkInput.safeParse({ url });
    if (!parsed.success) {
      showLinkError(parsed.error.issues[0]?.message ?? "Check the link.");
      return;
    }
    try {
      const found = await inspect.mutateAsync(parsed.data);
      // A new link starts its details over, errors from the last one included.
      for (const name of [
        "title",
        "slug",
        "description",
        "kind",
        "replaces",
      ] as const) {
        form.resetField(name);
      }
      // Untouched, so an empty field only says so once the author sends.
      form.setFieldValue("title", found.title, { dontUpdateMeta: true });
      form.setFieldValue("slug", found.slug || slugify(found.title), {
        dontUpdateMeta: true,
      });
      setSlugFollowsTitle(found.slug === "");
      form.setFieldValue("description", found.description, {
        dontUpdateMeta: true,
      });
      form.setFieldValue("kind", found.kind, { dontUpdateMeta: true });
      form.setFieldValue("replaces", found.replaces, { dontUpdateMeta: true });
      setChecked({
        url,
        filled:
          found.title !== "" || found.description !== "" || found.kind !== null,
      });
      goTo(2, "title");
    } catch (error) {
      showLinkError(errorMessage(error));
      await queryClient.invalidateQueries({
        queryKey: trpc.submission.queue.queryKey(),
      });
    }
  };

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (onDetails) {
          form.handleSubmit();
          return;
        }
        checkLink();
      }}
      className="flex flex-col gap-6"
    >
      {/* Clips the slide sideways only, with room for the fields' focus rings. */}
      <OnboardingContent className="-mx-1 grid overflow-x-clip">
        <OnboardingStep className="group col-start-1 row-start-1" value={1}>
          <div className={STEP_MOTION}>
            <FieldGroup>
              <form.Field name="url">
                {(field) => {
                  const invalid =
                    field.state.meta.isTouched &&
                    field.state.meta.errors.length > 0;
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
                          onChange={(event) =>
                            field.handleChange(event.target.value)
                          }
                          aria-invalid={invalid || undefined}
                          aria-describedby={
                            invalid
                              ? `${descriptionId} ${errorId}`
                              : descriptionId
                          }
                        />
                      </InputGroup>
                      <FieldDescription id={descriptionId}>
                        A branch of your pingdotgg/t3code fork, or .patch or
                        .diff files that change apps/web, or a folder holding
                        them.
                      </FieldDescription>
                      {invalid ? (
                        <FieldError
                          id={errorId}
                          errors={field.state.meta.errors}
                        />
                      ) : null}
                    </Field>
                  );
                }}
              </form.Field>
            </FieldGroup>
          </div>
        </OnboardingStep>
        <OnboardingStep className="group col-start-1 row-start-1" value={2}>
          <div className={STEP_MOTION}>
            <OnboardingHeader>
              <OnboardingTitle>Listing details</OnboardingTitle>
              <OnboardingDescription>
                {checked?.filled
                  ? "Filled in from the frontend.json in your link. You can change them until it's listed."
                  : "Your link has no frontend.json, so name your frontend here. You can change these until it's listed."}
              </OnboardingDescription>
            </OnboardingHeader>
            <FieldGroup>
              <form.Field name="title">
                {(field) => {
                  const invalid =
                    field.state.meta.isTouched &&
                    field.state.meta.errors.length > 0;
                  const errorId = `${field.name}-error`;
                  return (
                    <Field data-invalid={invalid || undefined}>
                      <FieldLabel htmlFor={field.name}>Title</FieldLabel>
                      <Input
                        id={field.name}
                        name={field.name}
                        autoComplete="off"
                        maxLength={TITLE_MAX}
                        value={field.state.value}
                        onBlur={field.handleBlur}
                        onChange={(event) => {
                          field.handleChange(event.target.value);
                          if (slugFollowsTitle) {
                            form.setFieldValue(
                              "slug",
                              slugify(event.target.value),
                              { dontUpdateMeta: true }
                            );
                          }
                        }}
                        aria-invalid={invalid || undefined}
                        aria-describedby={invalid ? errorId : undefined}
                      />
                      {invalid ? (
                        <FieldError
                          id={errorId}
                          errors={field.state.meta.errors}
                        />
                      ) : null}
                    </Field>
                  );
                }}
              </form.Field>
              <form.Field name="slug">
                {(field) => {
                  const invalid =
                    field.state.meta.isTouched &&
                    field.state.meta.errors.length > 0;
                  const descriptionId = `${field.name}-description`;
                  const errorId = `${field.name}-error`;
                  return (
                    <Field data-invalid={invalid || undefined}>
                      <FieldLabel htmlFor={field.name}>Slug</FieldLabel>
                      <InputGroup>
                        <InputGroupAddon>
                          <InputGroupText>{CLI} add</InputGroupText>
                        </InputGroupAddon>
                        <InputGroupInput
                          id={field.name}
                          name={field.name}
                          autoComplete="off"
                          autoCapitalize="none"
                          spellCheck={false}
                          maxLength={SLUG_MAX}
                          value={field.state.value}
                          onBlur={field.handleBlur}
                          onChange={(event) => {
                            field.handleChange(event.target.value);
                            setSlugFollowsTitle(false);
                          }}
                          aria-invalid={invalid || undefined}
                          aria-describedby={
                            invalid
                              ? `${descriptionId} ${errorId}`
                              : descriptionId
                          }
                        />
                      </InputGroup>
                      <FieldDescription id={descriptionId}>
                        The name people install it by and its address on{" "}
                        {SITE_NAME}. It can&apos;t change once it&apos;s listed.
                      </FieldDescription>
                      {invalid ? (
                        <FieldError
                          id={errorId}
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
                        onChange={(event) =>
                          field.handleChange(event.target.value)
                        }
                        aria-invalid={invalid || undefined}
                        aria-describedby={invalid ? errorId : undefined}
                      />
                      {invalid ? (
                        <FieldError
                          id={errorId}
                          errors={field.state.meta.errors}
                        />
                      ) : null}
                    </Field>
                  );
                }}
              </form.Field>
              <form.Field name="kind">
                {(field) => (
                  <>
                    <KindField
                      id={field.name}
                      value={field.state.value}
                      onChange={field.handleChange}
                      optional
                    />
                    {field.state.value === "layout" ? (
                      <form.Field name="replaces">
                        {(replaces) => (
                          <ReplacesField
                            id={replaces.name}
                            value={replaces.state.value}
                            onChange={replaces.handleChange}
                          />
                        )}
                      </form.Field>
                    ) : null}
                  </>
                )}
              </form.Field>
            </FieldGroup>
          </div>
        </OnboardingStep>
      </OnboardingContent>
      <OnboardingFooter>
        {signedIn ? <QueueNote queue={queue.data} /> : null}
        <OnboardingNav>
          {onDetails ? (
            <Button
              shape="pill"
              type="button"
              variant="secondary"
              onClick={() => goTo(1, "url")}
            >
              Back
            </Button>
          ) : (
            <Button
              shape="pill"
              type="button"
              variant="secondary"
              render={<Link to="/" />}
            >
              Cancel
            </Button>
          )}
          {signedIn ? (
            <form.Subscribe selector={(state) => state.isSubmitting}>
              {(isSubmitting) => {
                const pending = isSubmitting || inspect.isPending;
                const idleLabel = onDetails ? "Send" : "Check link";
                return (
                  <Button
                    shape="pill"
                    type="submit"
                    disabled={pending || blocked}
                  >
                    {pending ? <Spinner data-icon="inline-start" /> : null}
                    {pending ? "Checking on GitHub" : idleLabel}
                  </Button>
                );
              }}
            </form.Subscribe>
          ) : (
            <Button
              shape="pill"
              render={<Link to="/login" search={{ redirect: "/submit" }} />}
            >
              Log in to continue
            </Button>
          )}
        </OnboardingNav>
      </OnboardingFooter>
    </form>
  );
};

const SubmitForm = ({ signedIn }: { signedIn: boolean }) => (
  <Onboarding totalSteps={2}>
    <SubmitFlow signedIn={signedIn} />
  </Onboarding>
);

const SubmitPage = () => {
  const { session: serverSession } = Route.useRouteContext();
  const { data: session, isPending } = authClient.useSession();
  // The server already knows the session, so the form renders on the first paint.
  const signedIn = isPending ? Boolean(serverSession) : Boolean(session);

  return (
    <main className="max-w-page mx-auto grid w-full flex-1 lg:grid-cols-[minmax(0,34rem)_1fr]">
      <div className="flex flex-col gap-8 px-4 pt-10 pb-16 sm:px-5 lg:justify-center lg:pe-16">
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-medium tracking-tight">
            Submit your frontend
          </h1>
          <p className="text-muted-foreground max-w-[46ch] text-sm/relaxed text-pretty">
            Paste a GitHub link. We build it on the latest T3 Code, capture the
            preview for you and list your frontend as soon as it&apos;s ready.
          </p>
        </div>
        <SubmitForm signedIn={signedIn} />
      </div>
      <FeedBackdrop />
    </main>
  );
};

export const Route = createFileRoute("/submit")({
  beforeLoad: async () => ({ session: await getUser() }),
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(
      context.trpc.frontend.list.queryOptions()
    ),
  head: () => ({ meta: [{ title: `Submit your frontend · ${SITE_NAME}` }] }),
  component: SubmitPage,
});
