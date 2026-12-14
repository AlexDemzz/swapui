import { FieldError } from "@swapui/ui/components/field";
import { Link, createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { SocialSignIn } from "@/components/social-sign-in";
import { SITE_NAME } from "@/lib/frontends";

const loginErrors: Record<string, string> = {
  access_denied: "Log in cancelled. Pick an account to try again.",
  account_not_linked:
    "That account isn't linked to your swapUI account. Log in with the account you already use, then link this one from Account.",
};

const LoginPage = () => {
  const { redirect = "/", error } = Route.useSearch();

  return (
    <main className="flex flex-1 justify-center px-4 pt-10 pb-16 sm:items-center">
      <div className="flex w-full max-w-sm flex-col gap-8">
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-medium tracking-tight">
            Log in to {SITE_NAME}
          </h1>
          <p className="text-muted-foreground text-sm/relaxed">
            You only need an account to submit a frontend or manage your
            listings. Browsing and installing work without one.
          </p>
        </div>
        <div className="flex flex-col gap-3">
          {error ? (
            <FieldError>
              {loginErrors[error] ??
                "Unable to log in with that account. Try again."}
            </FieldError>
          ) : null}
          <SocialSignIn redirect={redirect} />
        </div>
        <p className="text-muted-foreground text-xs/relaxed text-pretty">
          By logging in, you agree to the{" "}
          <Link className="underline underline-offset-4" to="/terms">
            terms of service
          </Link>{" "}
          and{" "}
          <Link className="underline underline-offset-4" to="/privacy">
            privacy policy
          </Link>
          .
        </p>
      </div>
    </main>
  );
};

export const Route = createFileRoute("/login")({
  validateSearch: z.object({
    redirect: z
      .string()
      .regex(/^\/(?!\/)/u)
      .optional()
      .catch(undefined),
    error: z.string().optional().catch(undefined),
  }),
  head: () => ({ meta: [{ title: `Log in · ${SITE_NAME}` }] }),
  component: LoginPage,
});
