import { PencilEdit02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  DESCRIPTION_MAX,
  TITLE_MAX,
  listingFields,
} from "@swapui/api/listing-input";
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

interface Details {
  title: string;
  description: string;
}

const fieldNames = ["title", "description"] as const;

// The title and description of a listing or a submission, edited in a dialog from its page.
export const EditDetails = ({
  details,
  idPrefix,
  save,
  footerStart,
}: {
  details: Details;
  idPrefix: string;
  save: (value: Details) => Promise<unknown>;
  footerStart?: ReactNode;
}) => {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fieldId = (name: (typeof fieldNames)[number]) => `${idPrefix}-${name}`;

  const form = useForm({
    defaultValues: details,
    validators: { onChange: listingFields, onSubmit: listingFields },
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
          form.reset(details);
          setError(null);
        }
        setOpen(next);
      }}
    >
      <DialogTrigger
        render={
          <Button
            variant="ghost"
            size="sm"
            shape="pill"
            className="-ms-2 self-start"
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
