import { Button } from "@swapui/ui/components/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@swapui/ui/components/field";
import { Input } from "@swapui/ui/components/input";
import { Spinner } from "@swapui/ui/components/spinner";
import { toast } from "@swapui/ui/components/toast";
import { useForm } from "@tanstack/react-form";
import { useState } from "react";
import { z } from "zod";

import { authClient } from "@/lib/auth-client";

const emailStep = z.object({
  email: z.email("Enter a valid email address."),
});

const codeStep = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/u, "Enter the 6-digit code from the email."),
});

const sendCode = async (email: string) => {
  const result = await authClient.emailOtp.sendVerificationOtp({
    email,
    type: "sign-in",
  });
  if (result.error) {
    toast.error(
      result.error.message ?? "We couldn't send the code. Try again."
    );
    return false;
  }
  return true;
};

const EmailStep = ({ onSent }: { onSent: (email: string) => void }) => {
  const form = useForm({
    defaultValues: { email: "" },
    validators: { onSubmit: emailStep },
    onSubmit: async ({ value }) => {
      if (await sendCode(value.email)) {
        onSent(value.email);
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
      className="flex flex-col gap-4"
    >
      <form.Field name="email">
        {(field) => {
          const invalid =
            field.state.meta.isTouched && field.state.meta.errors.length > 0;
          return (
            <Field data-invalid={invalid || undefined}>
              <FieldLabel htmlFor={field.name}>Email</FieldLabel>
              <Input
                id={field.name}
                name={field.name}
                type="email"
                autoComplete="email"
                className="h-9"
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(event) => field.handleChange(event.target.value)}
                aria-invalid={invalid || undefined}
              />
              {invalid ? <FieldError errors={field.state.meta.errors} /> : null}
            </Field>
          );
        }}
      </form.Field>
      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(isSubmitting) => (
          <Button shape="pill" type="submit" size="xl" disabled={isSubmitting}>
            {isSubmitting ? <Spinner data-icon="inline-start" /> : null}
            Email me a code
          </Button>
        )}
      </form.Subscribe>
    </form>
  );
};

const CodeStep = ({
  email,
  onBack,
  onDone,
}: {
  email: string;
  onBack: () => void;
  onDone: () => void;
}) => {
  const [resending, setResending] = useState(false);
  const form = useForm({
    defaultValues: { code: "" },
    validators: { onSubmit: codeStep },
    onSubmit: async ({ value }) => {
      const result = await authClient.signIn.emailOtp({
        email,
        otp: value.code.trim(),
      });
      if (result.error) {
        toast.error(
          result.error.message ?? "That code didn't work. Try again."
        );
        return;
      }
      onDone();
    },
  });

  const resend = async () => {
    setResending(true);
    if (await sendCode(email)) {
      toast.success("We sent a new code.");
    }
    setResending(false);
  };

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        form.handleSubmit();
      }}
      className="flex flex-col gap-4"
    >
      <form.Field name="code">
        {(field) => {
          const invalid =
            field.state.meta.isTouched && field.state.meta.errors.length > 0;
          return (
            <Field data-invalid={invalid || undefined}>
              <FieldLabel htmlFor={field.name}>Code</FieldLabel>
              <Input
                id={field.name}
                name={field.name}
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                autoFocus
                className="h-9"
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(event) => field.handleChange(event.target.value)}
                aria-invalid={invalid || undefined}
              />
              <FieldDescription>
                We sent a 6-digit code to {email}.
              </FieldDescription>
              {invalid ? <FieldError errors={field.state.meta.errors} /> : null}
            </Field>
          );
        }}
      </form.Field>
      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(isSubmitting) => (
          <Button shape="pill" type="submit" size="xl" disabled={isSubmitting}>
            {isSubmitting ? <Spinner data-icon="inline-start" /> : null}
            Sign in
          </Button>
        )}
      </form.Subscribe>
      <div className="flex items-center justify-between">
        <Button type="button" variant="link" size="lg" onClick={onBack}>
          Use another email
        </Button>
        <Button
          type="button"
          variant="link"
          size="lg"
          disabled={resending}
          onClick={resend}
        >
          Resend code
        </Button>
      </div>
    </form>
  );
};

export const AuthForm = ({ onDone }: { onDone: () => void }) => {
  const [email, setEmail] = useState<string | null>(null);
  return email === null ? (
    <EmailStep onSent={setEmail} />
  ) : (
    <CodeStep email={email} onBack={() => setEmail(null)} onDone={onDone} />
  );
};
