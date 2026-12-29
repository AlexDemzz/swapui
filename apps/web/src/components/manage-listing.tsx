import { GithubIcon, Refresh01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { TYPICAL_CAPTURE_MINUTES } from "@swapui/api/capture-limits";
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
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { EditDetails } from "@/components/edit-details";
import { authClient, githubLinkError } from "@/lib/auth-client";
import { CLI } from "@/lib/frontends";
import type { Frontend, Listing } from "@/lib/frontends";
import { useTRPC } from "@/utils/trpc";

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
  const callbackMessage = callbackError ? githubLinkError(callbackError) : null;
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

type OwnedListing = Pick<
  Frontend,
  "slug" | "title" | "description" | "kind" | "replaces" | "coverUrl"
>;

const RemoveListing = ({ item }: { item: OwnedListing }) => {
  const trpc = useTRPC();
  const refresh = useRefreshListings();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const remove = useMutation(
    trpc.listing.remove.mutationOptions({
      onSuccess: async () => {
        setOpen(false);
        toast.success(`${item.title} is no longer listed`);
        // Its page leaves the catalog with it.
        await navigate({ to: "/submissions" });
        await refresh();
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
        render={<Button shape="pill" type="button" variant="destructive" />}
      >
        Remove listing
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Remove {item.title}?</DialogTitle>
          <DialogDescription>
            It leaves the catalog at once and{" "}
            <code className="whitespace-nowrap">
              {CLI} add {item.slug}
            </code>{" "}
            stops working. You can&apos;t undo this.
          </DialogDescription>
        </DialogHeader>
        {remove.error ? <FieldError>{remove.error.message}</FieldError> : null}
        <DialogFooter>
          <DialogClose
            render={<Button shape="pill" type="button" variant="secondary" />}
          >
            Cancel
          </DialogClose>
          <Button
            shape="pill"
            type="button"
            variant="destructive"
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

const EditListing = ({ item }: { item: OwnedListing }) => {
  const trpc = useTRPC();
  const refresh = useRefreshListings();
  const update = useMutation(trpc.listing.update.mutationOptions());
  return (
    <EditDetails
      details={{
        title: item.title,
        description: item.description,
        kind: item.kind,
        replaces: item.replaces ?? [],
      }}
      slug={{ kind: "listed", slug: item.slug }}
      idPrefix={item.slug}
      save={async (value) => {
        await update.mutateAsync({
          slug: item.slug,
          title: value.title,
          description: value.description,
          kind: value.kind ?? item.kind,
          replaces: value.replaces,
        });
        await refresh();
        toast.success("Listing updated");
      }}
      footerStart={<RemoveListing item={item} />}
    />
  );
};

// Checks the source again from its newest commit, as a new submission would. Shared with a failed
// submission's page.
export const RefreshButton = ({
  pending,
  onClick,
}: {
  pending: boolean;
  onClick: () => void;
}) => (
  <Button
    shape="pill"
    size="sm"
    type="button"
    variant="secondary"
    disabled={pending}
    onClick={onClick}
  >
    {pending ? (
      <Spinner data-icon="inline-start" aria-hidden="true" />
    ) : (
      <HugeiconsIcon
        icon={Refresh01Icon}
        strokeWidth={2}
        data-icon="inline-start"
      />
    )}
    Refresh
  </Button>
);

const PENDING_REFRESH_MS = 10_000;

const isUpdating = (listing: Listing | undefined) =>
  listing?.recapture?.state === "queued" ||
  listing?.recapture?.state === "running";

const OwnerActions = ({
  item,
  owned,
}: {
  item: OwnedListing;
  owned: Listing;
}) => {
  const trpc = useTRPC();
  const reload = useRefreshListings();
  const refresh = useMutation(
    trpc.listing.refresh.mutationOptions({ onSuccess: reload })
  );
  const updating = isUpdating(owned);
  const failure =
    owned.recapture?.state === "failed"
      ? `The last update failed: ${owned.recapture.reason ?? "we couldn't build it or capture it."}`
      : null;
  const error = refresh.error?.message ?? failure;
  return (
    <div className="flex flex-col gap-2 pt-1">
      <div className="flex items-center gap-2">
        <EditListing item={item} />
        <RefreshButton
          pending={refresh.isPending || updating}
          onClick={() => refresh.mutate({ slug: item.slug })}
        />
      </div>
      <output className="text-muted-foreground text-xs empty:hidden">
        {updating
          ? `Updating from the latest commit, usually about ${TYPICAL_CAPTURE_MINUTES} minutes.`
          : null}
      </output>
      {error && !updating ? <FieldError>{error}</FieldError> : null}
    </div>
  );
};

// Only the GitHub account that owns the listing's repository may edit it.
export const OwnerEdit = ({ item }: { item: OwnedListing }) => {
  const trpc = useTRPC();
  const { data: session } = authClient.useSession();
  const { data } = useQuery(
    trpc.listing.mine.queryOptions(undefined, {
      enabled: Boolean(session),
      refetchInterval: (query) =>
        isUpdating(
          query.state.data?.listings.find(({ slug }) => slug === item.slug)
        )
          ? PENDING_REFRESH_MS
          : false,
    })
  );
  const owned = data?.listings.find(
    (listing) => listing.slug === item.slug && listing.removedAt === null
  );
  const queryClient = useQueryClient();
  const newCover = owned?.coverUrl;

  // The page shows the cached catalog, which predates the cover an update just finished.
  useEffect(() => {
    if (newCover && newCover !== item.coverUrl) {
      queryClient.invalidateQueries({ queryKey: trpc.frontend.pathKey() });
    }
  }, [newCover, item.coverUrl, queryClient, trpc]);

  return session && owned ? <OwnerActions item={item} owned={owned} /> : null;
};
