import { GithubIcon, NewTwitterIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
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
import { FieldError } from "@swapui/ui/components/field";
import { Spinner } from "@swapui/ui/components/spinner";
import { toast } from "@swapui/ui/components/toast";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { z } from "zod";

import { accountsQueryKey, authClient } from "@/lib/auth-client";
import { SITE_NAME } from "@/lib/frontends";
import { useTRPC } from "@/utils/trpc";

const providers = [
  {
    id: "github",
    label: "GitHub",
    icon: GithubIcon,
    purpose: "Log in and manage the listings of repositories it owns.",
  },
  {
    id: "twitter",
    label: "X",
    icon: NewTwitterIcon,
    purpose: "Log in.",
  },
] as const;

type Provider = (typeof providers)[number];

const linkErrors: Record<string, string> = {
  account_already_linked_to_different_user: `That account is already linked to another ${SITE_NAME} account. Log in with it to use that one.`,
};

// Better Auth asks for a session under a day old before unlinking (SESSION_NOT_FRESH)
// or deleting without a password (SESSION_EXPIRED).
const FRESH_LOGIN_CODES = new Set(["SESSION_EXPIRED", "SESSION_NOT_FRESH"]);

class AuthActionError extends Error {
  readonly code?: string;

  constructor(error: { code?: string; message?: string }, fallback: string) {
    super(error.message ?? fallback);
    this.name = "AuthActionError";
    this.code = error.code;
  }
}

const needsFreshLogin = (error: Error | null) =>
  error instanceof AuthActionError && FRESH_LOGIN_CODES.has(error.code ?? "");

const useAccounts = () =>
  useQuery({
    queryKey: accountsQueryKey,
    queryFn: async () => {
      const result = await authClient.listAccounts();
      if (result.error) {
        throw new AuthActionError(
          result.error,
          "We couldn't load your logins."
        );
      }
      return result.data;
    },
  });

type LinkedAccount = NonNullable<
  ReturnType<typeof useAccounts>["data"]
>[number];

// Link and log-in calls leave the page for GitHub or X, so the button stays busy until then.
const useRedirect = (start: () => Promise<string | undefined>) => {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async () => {
    setPending(true);
    setError(null);
    const failure = await start();
    if (failure) {
      setPending(false);
      setError(failure);
    }
  };
  return { pending, error, run };
};

const socialFailure = async (
  call: Promise<{ error: { message?: string } | null }>,
  fallback: string
) => {
  const result = await call;
  return result.error ? (result.error.message ?? fallback) : undefined;
};

const FreshLogin = ({
  provider,
  then,
}: {
  provider: Provider;
  then: string;
}) => {
  const login = useRedirect(() =>
    socialFailure(
      authClient.signIn.social({
        provider: provider.id,
        callbackURL: "/account",
        errorCallbackURL: `/login?redirect=${encodeURIComponent("/account")}`,
      }),
      `We couldn't reach ${provider.label}. Try again in a moment.`
    )
  );

  return (
    <div className="flex flex-col items-start gap-3">
      <FieldError>
        {login.error ??
          `You logged in more than a day ago. Log in again with ${provider.label}, then ${then}.`}
      </FieldError>
      <Button
        shape="pill"
        type="button"
        size="xl"
        disabled={login.pending}
        onClick={() => login.run()}
      >
        {login.pending ? <Spinner data-icon="inline-start" /> : null}
        Log in again with {provider.label}
      </Button>
    </div>
  );
};

const LoginRow = ({
  provider,
  account,
  onlyLogin,
  freshLoginWith,
}: {
  provider: Provider;
  account: LinkedAccount | undefined;
  onlyLogin: boolean;
  freshLoginWith: Provider;
}) => {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const link = useRedirect(() =>
    socialFailure(
      authClient.linkSocial({
        provider: provider.id,
        callbackURL: "/account",
        errorCallbackURL: "/account",
      }),
      `We couldn't reach ${provider.label}. Try again in a moment.`
    )
  );
  const unlink = useMutation({
    mutationFn: async (accountId: string) => {
      const result = await authClient.unlinkAccount({ accountId });
      if (result.error) {
        throw new AuthActionError(
          result.error,
          `We couldn't unlink ${provider.label}. Try again.`
        );
      }
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: accountsQueryKey }),
        // Listings follow the linked GitHub account.
        queryClient.invalidateQueries({
          queryKey: trpc.listing.mine.queryKey(),
        }),
      ]);
      toast.success(`${provider.label} unlinked`);
    },
  });

  const action = () => {
    if (!account) {
      return (
        <Button
          shape="pill"
          size="xl"
          variant="secondary"
          disabled={link.pending}
          onClick={() => link.run()}
        >
          {link.pending ? <Spinner data-icon="inline-start" /> : null}
          Link {provider.label}
        </Button>
      );
    }
    if (onlyLogin) {
      return (
        <span className="text-muted-foreground text-xs">Your only login</span>
      );
    }
    return (
      <Button
        shape="pill"
        size="xl"
        variant="secondary"
        disabled={unlink.isPending}
        onClick={() => unlink.mutate(account.id)}
      >
        {unlink.isPending ? <Spinner data-icon="inline-start" /> : null}
        Unlink {provider.label}
      </Button>
    );
  };

  const problem = () => {
    if (needsFreshLogin(unlink.error)) {
      return (
        <FreshLogin
          provider={freshLoginWith}
          then={`unlink ${provider.label}`}
        />
      );
    }
    const message = link.error ?? unlink.error?.message;
    return message ? <FieldError>{message}</FieldError> : null;
  };

  return (
    <li
      aria-labelledby={`login-${provider.id}`}
      className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0"
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <HugeiconsIcon
          icon={provider.icon}
          strokeWidth={2}
          className="size-5 shrink-0"
        />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h3 id={`login-${provider.id}`} className="text-sm font-medium">
            {provider.label}
            {account ? (
              <span className="text-muted-foreground font-normal">
                {" "}
                · Linked
              </span>
            ) : null}
          </h3>
          <p className="text-muted-foreground text-xs/relaxed">
            {provider.purpose}
          </p>
        </div>
        {action()}
      </div>
      {problem()}
    </li>
  );
};

const Logins = ({
  linked,
  freshLoginWith,
}: {
  linked: LinkedAccount[];
  freshLoginWith: Provider;
}) => {
  const { error: callbackError } = Route.useSearch();

  return (
    <div className="flex flex-col gap-4">
      {callbackError ? (
        <FieldError>
          {linkErrors[callbackError] ??
            "We couldn't link that account. Try again."}
        </FieldError>
      ) : null}
      <ul className="divide-border flex flex-col divide-y">
        {providers.map((provider) => (
          <LoginRow
            key={provider.id}
            provider={provider}
            account={linked.find(
              (account) => account.providerId === provider.id
            )}
            onlyLogin={linked.length === 1}
            freshLoginWith={
              // Unlinking a login asks for a fresh login with the one that stays.
              providers.find(
                (other) =>
                  other.id !== provider.id &&
                  linked.some((account) => account.providerId === other.id)
              ) ?? freshLoginWith
            }
          />
        ))}
      </ul>
    </div>
  );
};

const DeleteAccount = ({ freshLoginWith }: { freshLoginWith: Provider }) => {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const remove = useMutation({
    mutationFn: async () => {
      const result = await authClient.deleteUser();
      if (result.error) {
        throw new AuthActionError(
          result.error,
          "We couldn't delete your account. Try again."
        );
      }
    },
    // The header drops this user's cached data once the session is gone.
    onSuccess: async () => {
      await navigate({ to: "/" });
      toast.success("Your account is deleted");
    },
  });
  const stale = needsFreshLogin(remove.error);

  const problem = () => {
    if (stale) {
      return (
        <FreshLogin provider={freshLoginWith} then="delete your account" />
      );
    }
    return remove.error ? (
      <FieldError>{remove.error.message}</FieldError>
    ) : null;
  };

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
        Delete account
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete your account?</DialogTitle>
          <DialogDescription>
            Your logins and submissions are deleted at once. You can&apos;t undo
            this.
          </DialogDescription>
        </DialogHeader>
        {problem()}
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
          {stale ? null : (
            <Button
              shape="pill"
              type="button"
              variant="destructive"
              size="xl"
              disabled={remove.isPending}
              onClick={() => remove.mutate()}
            >
              {remove.isPending ? <Spinner data-icon="inline-start" /> : null}
              Delete account
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

const AccountSections = () => {
  const accounts = useAccounts();

  if (accounts.isPending) {
    return (
      <div className="flex justify-center py-10">
        <Spinner />
      </div>
    );
  }
  if (accounts.isError) {
    return <FieldError>{accounts.error.message}</FieldError>;
  }
  const linked = accounts.data;
  // A fresh login goes through GitHub when it's linked, X otherwise.
  const freshLoginWith =
    providers.find((provider) =>
      linked.some((account) => account.providerId === provider.id)
    ) ?? providers[0];

  return (
    <>
      <section
        aria-labelledby="logins"
        className="bg-card flex flex-col gap-4 rounded-2xl p-5"
      >
        <div className="flex flex-col gap-1">
          <h2 id="logins" className="text-base font-medium">
            Logins
          </h2>
          <p className="text-muted-foreground text-sm/relaxed text-pretty">
            Log in with any account you link here.
          </p>
        </div>
        <Logins linked={linked} freshLoginWith={freshLoginWith} />
      </section>
      <section
        aria-labelledby="delete-account"
        className="bg-card flex flex-col items-start gap-4 rounded-2xl p-5"
      >
        <div className="flex flex-col gap-1">
          <h2 id="delete-account" className="text-base font-medium">
            Delete account
          </h2>
          <p className="text-muted-foreground text-sm/relaxed text-pretty">
            Deletes your logins and submissions. Frontends already listed stay
            in the catalog, since they belong to the GitHub account that owns
            each repository. To take them down too, remove them from{" "}
            <Link className="underline underline-offset-4" to="/submissions">
              Submissions
            </Link>{" "}
            first.
          </p>
        </div>
        <DeleteAccount freshLoginWith={freshLoginWith} />
      </section>
    </>
  );
};

const AccountPage = () => (
  <main className="max-w-page mx-auto flex w-full flex-1 flex-col gap-6 px-4 pt-10 pb-20 *:mx-auto *:w-full *:max-w-3xl sm:px-5">
    <h1 className="text-2xl font-medium tracking-tight">Account</h1>
    <AccountSections />
  </main>
);

export const Route = createFileRoute("/_auth/account")({
  validateSearch: z.object({
    error: z.string().optional().catch(undefined),
  }),
  head: () => ({ meta: [{ title: `Account · ${SITE_NAME}` }] }),
  component: AccountPage,
});
