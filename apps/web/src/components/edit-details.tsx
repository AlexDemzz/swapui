import { PencilEdit02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  DESCRIPTION_MAX,
  SLUG_MAX,
  SLUG_REQUIRED,
  TITLE_MAX,
  kindField,
  listingFields,
  replacesField,
  slugField,
} from "@swapui/api/listing-input";
import type { FrontendKind, ReplaceableArea } from "@swapui/db/catalog-values";
import { Button } from "@swapui/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@swapui/ui/components/dialog";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@swapui/ui/components/field";
import { Input } from "@swapui/ui/components/input";
import { Spinner } from "@swapui/ui/components/spinner";
import { Textarea } from "@swapui/ui/components/textarea";
import { useForm } from "@tanstack/react-form";
import type { ReactNode } from "react";
import { useState } from "react";
import { z } from "zod";

import { KindField, ReplacesField } from "@/components/kind-fields";
import { CLI } from "@/lib/frontends";

interface Details {
  title: string;
  description: string;
  slug: string;
  kind: FrontendKind | null;
  replaces: ReplaceableArea[];
}

// A listed slug only shows; a submission's slug can change until it's listed.
type SlugMode =
  | { kind: "listed"; slug: string }
  | { kind: "editable"; slug: string | null };

const fieldNames = [
  "title",
  "slug",
  "description",
  "kind",
  "replaces",
] as const;

// Only a submission sent before slugs may leave it empty, and a listed slug isn't checked again.
const detailsFields = (mode: SlugMode) =>
  listingFields.extend({
    kind: kindField.nullable(),
    replaces: replacesField,
    slug: z.string().superRefine((value, context) => {
      if (mode.kind === "listed") {
        return;
      }
      if (value === "") {
        if (mode.slug !== null) {
          context.addIssue({ code: "custom", message: SLUG_REQUIRED });
        }
        return;
      }
      for (const issue of slugField.safeParse(value).error?.issues ?? []) {
        context.addIssue({ code: "custom", message: issue.message });
      }
    }),
  });

// The details of a listing or a submission, edited in a dialog from its page. A listing always
// has a kind; a submission may leave it to the preview.
export const EditDetails = ({
  details,
  slug,
  idPrefix,
  save,
  footerStart,
  className,
}: {
  details: Omit<Details, "slug">;
  slug: SlugMode;
  idPrefix: string;
  save: (value: Details) => Promise<unknown>;
  footerStart?: ReactNode;
  className?: string;
}) => {
  const values = { ...details, slug: slug.slug ?? "" };
  const fields = detailsFields(slug);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fieldId = (name: (typeof fieldNames)[number]) => `${idPrefix}-${name}`;

  const form = useForm({
    defaultValues: values,
    validators: { onChange: fields, onSubmit: fields },
    onSubmitInvalid: ({ formApi }) => {
      const firstInvalid = fieldNames.find(
        (name) => (formApi.getFieldMeta(name)?.errors.length ?? 0) > 0
      );
      if (firstInvalid) {
        document
          .querySelector<HTMLElement>(`#${CSS.escape(fieldId(firstInvalid))}`)
          ?.focus();
      }
    },
    onSubmit: async ({ value }) => {
      setError(null);
      try {
        await save(value);
        setOpen(false);
      } catch (error_) {
        setError(
          error_ instanceof Error
            ? error_.message
            : "We couldn't save your changes. Try again."
        );
      }
    },
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) {
          form.reset(values);
          setError(null);
        }
        setOpen(next);
      }}
    >
      <DialogTrigger
        render={
          <Button
            variant="secondary"
            size="sm"
            shape="pill"
            className={className}
          />
        }
      >
        <HugeiconsIcon
          icon={PencilEdit02Icon}
          strokeWidth={2}
          data-icon="inline-start"
        />
        Edit
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Edit details</DialogTitle>
        </DialogHeader>
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            form.handleSubmit();
          }}
          className="flex flex-col gap-6"
        >
          <FieldGroup>
            <form.Field name="title">
              {(field) => {
                const invalid =
                  field.state.meta.isTouched &&
                  field.state.meta.errors.length > 0;
                const id = fieldId("title");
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
                      onChange={(event) =>
                        field.handleChange(event.target.value)
                      }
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
            {slug.kind === "listed" ? (
              <Field>
                <FieldLabel htmlFor={fieldId("slug")}>Slug</FieldLabel>
                <Input
                  id={fieldId("slug")}
                  readOnly
                  value={slug.slug}
                  aria-describedby={`${fieldId("slug")}-description`}
                />
                <FieldDescription id={`${fieldId("slug")}-description`}>
                  People install it with{" "}
                  <code className="whitespace-nowrap">
                    {CLI} add {slug.slug}
                  </code>
                  . It can&apos;t change once it&apos;s listed.
                </FieldDescription>
              </Field>
            ) : (
              <form.Field name="slug">
                {(field) => {
                  const invalid =
                    field.state.meta.isTouched &&
                    field.state.meta.errors.length > 0;
                  const id = fieldId("slug");
                  return (
                    <Field data-invalid={invalid || undefined}>
                      <FieldLabel htmlFor={id}>Slug</FieldLabel>
                      <Input
                        id={id}
                        name={field.name}
                        autoComplete="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        maxLength={SLUG_MAX}
                        value={field.state.value}
                        onBlur={field.handleBlur}
                        onChange={(event) =>
                          field.handleChange(event.target.value)
                        }
                        aria-invalid={invalid || undefined}
                        aria-describedby={`${id}-description${invalid ? ` ${id}-error` : ""}`}
                      />
                      <FieldDescription id={`${id}-description`}>
                        {slug.slug === null
                          ? "Leave it empty to take one from the title when it's listed. It can't change after that."
                          : "It can't change once it's listed."}
                      </FieldDescription>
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
            )}
            <form.Field name="description">
              {(field) => {
                const invalid =
                  field.state.meta.isTouched &&
                  field.state.meta.errors.length > 0;
                const id = fieldId("description");
                return (
                  <Field data-invalid={invalid || undefined}>
                    <FieldLabel htmlFor={id}>Description</FieldLabel>
                    <Textarea
                      id={id}
                      name={field.name}
                      maxLength={DESCRIPTION_MAX}
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(event) =>
                        field.handleChange(event.target.value)
                      }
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
            <form.Field name="kind">
              {(field) => (
                <>
                  <KindField
                    id={fieldId("kind")}
                    value={field.state.value}
                    onChange={field.handleChange}
                    optional={slug.kind === "editable"}
                  />
                  {field.state.value === "layout" ? (
                    <form.Field name="replaces">
                      {(replaces) => (
                        <ReplacesField
                          id={fieldId("replaces")}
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
          {error ? <FieldError>{error}</FieldError> : null}
          <DialogFooter>
            {footerStart}
            <form.Subscribe
              selector={(state) => [state.isSubmitting, state.isDefaultValue]}
            >
              {([isSubmitting, isDefaultValue]) => (
                <Button
                  shape="pill"
                  type="submit"
                  className="sm:ms-auto"
                  disabled={isSubmitting || isDefaultValue}
                >
                  {isSubmitting ? <Spinner data-icon="inline-start" /> : null}
                  Save changes
                </Button>
              )}
            </form.Subscribe>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
