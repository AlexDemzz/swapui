import { GithubIcon, NewTwitterIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Button } from "@swapui/ui/components/button";
import { Spinner } from "@swapui/ui/components/spinner";
import { toast } from "@swapui/ui/components/toast";
import { useState } from "react";

import { authClient } from "@/lib/auth-client";

const providers = [
  { id: "github", label: "GitHub", icon: GithubIcon },
  { id: "twitter", label: "X", icon: NewTwitterIcon },
] as const;

type ProviderId = (typeof providers)[number]["id"];

export const SocialSignIn = ({ redirect }: { redirect: string }) => {
  const [pending, setPending] = useState<ProviderId | null>(null);

  const signIn = async (id: ProviderId, label: string) => {
    setPending(id);
    const result = await authClient.signIn.social({
      provider: id,
      callbackURL: redirect,
      errorCallbackURL: `/login?redirect=${encodeURIComponent(redirect)}`,
    });
    if (result.error) {
      setPending(null);
      toast.error(
        result.error.status === 404
          ? `${label} sign-in isn't set up on this server yet.`
          : (result.error.message ??
              `We couldn't reach ${label}. Try signing in again in a moment.`)
      );
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {providers.map((provider) => (
        <Button
          key={provider.id}
          shape="pill"
          size="xl"
          variant="outline"
          disabled={pending !== null}
          onClick={() => signIn(provider.id, provider.label)}
        >
          {pending === provider.id ? (
            <Spinner data-icon="inline-start" />
          ) : (
            <HugeiconsIcon
              icon={provider.icon}
              strokeWidth={2}
              data-icon="inline-start"
            />
          )}
          Continue with {provider.label}
        </Button>
      ))}
    </div>
  );
};
