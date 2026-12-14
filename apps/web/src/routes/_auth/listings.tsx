import { GithubIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { listingFields } from "@swapui/api/listing-input";
import { visibleCoverStates } from "@swapui/db/catalog-values";
import { Badge } from "@swapui/ui/components/badge";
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
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@swapui/ui/components/empty";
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
import { Link, createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { z } from "zod";

import { CoverFrame } from "@/components/cover-frame";
import { authClient } from "@/lib/auth-client";
import { CLI, SITE_NAME, timeAgo } from "@/lib/frontends";
import type { Listing } from "@/lib/frontends";
import { useTRPC } from "@/utils/trpc";

const linkErrors: Record<string, string> = {
  account_already_linked_to_different_user: `That GitHub account is already linked to another ${SITE_NAME} account. Log in with GitHub to manage its listings.`,
};

const useRefreshListings = () => {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({
        queryKey: trpc.listing.mine.queryKey(),
      }),
      queryClient.invalidateQueries({ queryKey: trpc.frontend.pathKey() }),
    ]);
};

const LinkGithub = () => {
  const { error: callbackError } = Route.useSearch();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const callbackMessage = callbackError
    ? (linkErrors[callbackError] ??
      "We couldn't link that GitHub account. Try again.")
    : null;
  const message = error ?? callbackMessage;

  const link = async () => {
    setPending(true);
    setError(null);
    const result = await authClient.linkSocial({
      provider: "github",
      callbackURL: "/listings",
      errorCallbackURL: "/listings",
    });
    if (result.error) {
      setPending(false);
      setError(
        result.error.message ??
          "We couldn't reach GitHub. Try linking your account again in a moment."
      );
    }
  };

  return (
    <Empty>
      <EmptyHeader>
        <EmptyTitle>Link your GitHub account</EmptyTitle>
        <EmptyDescription>
          A listing belongs to the GitHub account that owns its repository. Link
          that account to edit or remove your listings.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button shape="pill" size="xl" disabled={pending} onClick={link}>
          {pending ? (
            <Spinner data-icon="inline-start" />
          ) : (
            <HugeiconsIcon
              icon={GithubIcon}
              strokeWidth={2}
              data-icon="inline-start"
            />
          )}
          Link GitHub
        </Button>
        {message ? <FieldError>{message}</FieldError> : null}
      </EmptyContent>
    </Empty>
  );
};

const RemoveListing = ({ item }: { item: Listing }) => {
  const trpc = useTRPC();
  const refresh = useRefreshListings();
  const [open, setOpen] = useState(false);
  const remove = useMutation(
    trpc.listing.remove.mutationOptions({
      onSuccess: async () => {
        setOpen(false);
        await refresh();
        toast.success(`${item.title} is no longer listed`);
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
          <Button shape="pill" type="button" variant="destructive" size="xl" />
        }
      >
        Remove listing
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Remove {item.title}?</DialogTitle>
          <DialogDescription>
            It leaves the catalog at once and{" "}
            <code className="whitespace-nowrap">
              {CLI} use {item.slug}
            </code>{" "}
            stops working. You can&apos;t undo this.
          </DialogDescription>
        </DialogHeader>
        {remove.error ? <FieldError>{remove.error.message}</FieldError> : null}
        <DialogFooter>
          <DialogClose
            render={
              <Button
                shape="pill"
                type="button"
                variant="secondary"
                size="xl"
              />
            }
          >
            Cancel
          </DialogClose>
          <Button
            shape="pill"
            type="button"
            variant="destructive"
            size="xl"
            disabled={remove.isPending}
            onClick={() => remove.mutate({ slug: item.slug })}
          >
            {remove.isPending ? <Spinner data-icon="inline-start" /> : null}
            Remove listing
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

const listingFieldNames = ["title", "description"] as const;

const fieldId = (item: Listing, name: (typeof listingFieldNames)[number]) =>
  `${item.slug}-${name}`;

const ListingForm = ({ item }: { item: Listing }) => {
  const trpc = useTRPC();
  const refresh = useRefreshListings();
  const update = useMutation(trpc.listing.update.mutationOptions());

  const form = useForm({
    defaultValues: { title: item.title, description: item.description },
    validators: { onChange: listingFields, onSubmit: listingFields },
    onSubmitInvalid: ({ formApi }) => {
      const firstInvalid = listingFieldNames.find(
        (name) => (formApi.getFieldMeta(name)?.errors.length ?? 0) > 0
      );
      if (firstInvalid) {
        document
          .querySelector<HTMLElement>(
            `#${CSS.escape(fieldId(item, firstInvalid))}`
          )
          ?.focus();
      }
    },
    onSubmit: async ({ value, formApi }) => {
      const saved = await update
        .mutateAsync({ slug: item.slug, ...value })
        .catch(() => null);
      if (!saved) {
        return;
      }
      formApi.reset({ title: saved.title, description: saved.description });
      await refresh();
      toast.success("Listing updated");
    },
  });

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        form.handleSubmit();
      }}
      className="flex flex-col gap-4"
    >
      <FieldGroup>
        <form.Field name="title">
          {(field) => {
            const invalid =
              field.state.meta.isTouched && field.state.meta.errors.length > 0;
            const id = fieldId(item, "title");
            const errorId = `${id}-error`;
            return (
              <Field data-invalid={invalid || undefined}>
                <FieldLabel htmlFor={id}>Title</FieldLabel>
                <Input
                  id={id}
                  name={field.name}
                  autoComplete="off"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(event) => field.handleChange(event.target.value)}
                  aria-invalid={invalid || undefined}
                  aria-describedby={invalid ? errorId : undefined}
                />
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
            const id = fieldId(item, "description");
            const errorId = `${id}-error`;
            return (
              <Field data-invalid={invalid || undefined}>
                <FieldLabel htmlFor={id}>Description</FieldLabel>
                <Textarea
                  id={id}
                  name={field.name}
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(event) => field.handleChange(event.target.value)}
                  aria-invalid={invalid || undefined}
                  aria-describedby={invalid ? errorId : undefined}
                />
                {invalid ? (
                  <FieldError id={errorId} errors={field.state.meta.errors} />
                ) : null}
              </Field>
            );
          }}
        </form.Field>
      </FieldGroup>
      {update.error ? <FieldError>{update.error.message}</FieldError> : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <RemoveListing item={item} />
        <form.Subscribe
          selector={(state) => [state.isSubmitting, state.isDefaultValue]}
        >
          {([isSubmitting, isDefaultValue]) => (
            <Button
              shape="pill"
              type="submit"
              size="xl"
              disabled={isSubmitting || isDefaultValue}
            >
              {isSubmitting ? <Spinner data-icon="inline-start" /> : null}
              Save changes
            </Button>
          )}
        </form.Subscribe>
      </div>
    </form>
  );
};

const isVisible = (item: Listing) =>
  (visibleCoverStates as readonly string[]).includes(item.coverState);

const ListingAvailability = ({ item }: { item: Listing }) => {
  if (item.removedAt !== null) {
    return null;
  }
  if (isVisible(item)) {
    return (
      <Button
        shape="pill"
        variant="secondary"
        size="xl"
        render={<Link to="/f/$slug" params={{ slug: item.slug }} />}
      >
        View listing
      </Button>
    );
  }
  return (
    <div className="flex flex-col items-start gap-1.5">
      <Badge variant="neutral">Not listed yet</Badge>
      <p className="text-muted-foreground text-xs/relaxed">
        It appears in the catalog once its preview is ready.
      </p>
    </div>
  );
};

const ListingRow = ({ item }: { item: Listing }) => (
  <article className="bg-card grid gap-5 rounded-2xl p-4 sm:grid-cols-[12rem_minmax(0,1fr)]">
    <div className="flex flex-col gap-3">
      <div className="overflow-hidden rounded-lg">
        <CoverFrame
          state={item.coverState}
          src={item.coverUrl}
          alt={`Preview of ${item.title}`}
        />
      </div>
      <div className="text-muted-foreground flex flex-wrap items-center gap-x-2 text-xs">
        <span>{item.slug}</span>
        <span aria-hidden="true">·</span>
        <span>Added {timeAgo(item.addedAt)}</span>
      </div>
      <ListingAvailability item={item} />
    </div>
    {item.removedAt === null ? (
      <ListingForm item={item} />
    ) : (
      <div className="flex flex-col items-start gap-2">
        <Badge variant="neutral">Removed</Badge>
        <h2 className="text-sm font-medium">{item.title}</h2>
        <p className="text-muted-foreground text-xs/relaxed">
          You removed it {timeAgo(item.removedAt)}. It&apos;s out of the catalog
          and can&apos;t be installed.
        </p>
      </div>
    )}
  </article>
);

const ListingsPage = () => {
  const trpc = useTRPC();
  const {
    data: { githubLinked, listings },
  } = useSuspenseQuery(trpc.listing.mine.queryOptions());

  const content = () => {
    if (!githubLinked) {
      return (
        <div className="bg-card rounded-2xl">
          <LinkGithub />
        </div>
      );
    }
    if (listings.length === 0) {
      return (
        <div className="bg-card rounded-2xl">
          <Empty>
            <EmptyHeader>
              <EmptyTitle>No listings yet</EmptyTitle>
              <EmptyDescription>
                Frontends from repositories your GitHub account owns show up
                here once they&apos;re listed.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button shape="pill" size="xl" render={<Link to="/submit" />}>
                Share your frontend
              </Button>
            </EmptyContent>
          </Empty>
        </div>
      );
    }
    return listings.map((item) => <ListingRow key={item.slug} item={item} />);
  };

  return (
    <main className="max-w-page mx-auto flex w-full flex-1 flex-col gap-6 px-4 pt-10 pb-20 *:mx-auto *:w-full *:max-w-3xl sm:px-5">
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <h1 className="text-2xl font-medium tracking-tight">Your listings</h1>
        {githubLinked && listings.length === 0 ? null : (
          <Button
            shape="pill"
            size="xl"
            variant="secondary"
            render={<Link to="/submit" />}
          >
            Share your frontend
          </Button>
        )}
      </div>
      {content()}
    </main>
  );
};

export const Route = createFileRoute("/_auth/listings")({
  validateSearch: z.object({
    error: z.string().optional().catch(undefined),
  }),
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(
      context.trpc.listing.mine.queryOptions()
    ),
  head: () => ({ meta: [{ title: `Your listings · ${SITE_NAME}` }] }),
  component: ListingsPage,
});
