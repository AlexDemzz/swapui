import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { SocialSignIn } from "@/components/social-sign-in";
import { SITE_NAME } from "@/lib/frontends";

const LoginPage = () => {
  const { redirect = "/" } = Route.useSearch();

  return (
    <main className="flex flex-1 items-center justify-center px-4 py-12">
      <div className="flex w-full max-w-sm flex-col gap-8">
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-medium tracking-tight">
            Log in to {SITE_NAME}
          </h1>
          <p className="text-muted-foreground text-sm/relaxed">
            You only need an account to share or manage a frontend. Browsing and
            installing work without one.
          </p>
        </div>
        <SocialSignIn redirect={redirect} />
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
  }),
  head: () => ({ meta: [{ title: `Log in · ${SITE_NAME}` }] }),
  component: LoginPage,
});
