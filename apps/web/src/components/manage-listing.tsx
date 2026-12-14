import { GithubIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { listingFields } from "@swapui/api/listing-input";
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
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";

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

export const LinkGithub = ({ callbackError }: { callbackError?: string }) => {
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
      callbackURL: "/submissions",
      errorCallbackURL: "/submissions",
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
    <section
      aria-labelledby="link-github"
      className="bg-card flex flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex flex-col gap-1">
        <h2 id="link-github" className="text-sm font-medium">
          Link your GitHub account
        </h2>
        <p className="text-muted-foreground text-xs/relaxed text-pretty">
          A listing belongs to the GitHub account that owns its repository. Link
          it to edit or remove your listings here.
        </p>
        {message ? <FieldError>{message}</FieldError> : null}
      </div>
      <Button
        shape="pill"
        size="xl"
        variant="secondary"
        className="shrink-0"
        disabled={pending}
        onClick={link}
      >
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
    </section>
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

export const ManageListingDialog = ({
  item,
  open,
  onOpenChange,
}: {
  item: Listing;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="sm:max-w-lg">
      <DialogHeader>
        <DialogTitle>{item.title}</DialogTitle>
        <DialogDescription>
          {item.removedAt === null
            ? `Listed ${timeAgo(item.addedAt)} as ${item.slug}.`
            : `You removed it ${timeAgo(item.removedAt)}. It's out of the catalog and can't be installed.`}
        </DialogDescription>
      </DialogHeader>
      <div className="overflow-hidden rounded-lg">
        <CoverFrame
          state={item.coverState}
          src={item.coverUrl}
          alt={`Preview of ${item.title}`}
        />
      </div>
      {item.removedAt === null ? (
        <>
          <Button
            shape="pill"
            variant="secondary"
            size="xl"
            className="self-start"
            render={<Link to="/f/$slug" params={{ slug: item.slug }} />}
          >
            View listing
          </Button>
          <ListingForm item={item} />
        </>
      ) : null}
    </DialogContent>
  </Dialog>
);
