import {
  Layers01Icon,
  Logout01Icon,
  Moon02Icon,
  SentIcon,
  Sun03Icon,
  UserCircleIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@swapui/ui/components/avatar";
import { Button } from "@swapui/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@swapui/ui/components/dropdown-menu";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { useTheme } from "next-themes";
import { useEffect, useRef } from "react";

import { BrandLogo } from "@/components/brand-logo";
import { accountsQueryKey, authClient } from "@/lib/auth-client";
import { SITE_NAME } from "@/lib/frontends";
import { useTRPC } from "@/utils/trpc";

const AccountMenu = ({
  name,
  email,
  image,
}: {
  name: string;
  email: string;
  image?: string | null;
}) => {
  const trpc = useTRPC();
  const navigate = useNavigate();
  const { resolvedTheme, setTheme } = useTheme();
  const submissions = useQuery(trpc.submission.mine.queryOptions());
  const inReview =
    submissions.data?.filter((item) => item.status === "in-review").length ?? 0;
  const nextTheme = resolvedTheme === "light" ? "dark" : "light";

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            shape="pill"
            variant="ghost"
            size="icon-lg"
            className="relative after:absolute after:-inset-1"
          />
        }
        aria-label="Account"
      >
        <Avatar>
          {image ? <AvatarImage src={image} alt="" /> : null}
          <AvatarFallback>{name.slice(0, 1).toUpperCase()}</AvatarFallback>
        </Avatar>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuGroup>
          <DropdownMenuLabel>
            <span className="text-foreground block truncate">{name}</span>
            <span className="block truncate">{email}</span>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem render={<Link to="/submissions" />}>
            <HugeiconsIcon icon={SentIcon} strokeWidth={2} />
            Submissions
            {inReview > 0 ? (
              <DropdownMenuShortcut>
                {inReview} in progress
              </DropdownMenuShortcut>
            ) : null}
          </DropdownMenuItem>
          <DropdownMenuItem render={<Link to="/listings" />}>
            <HugeiconsIcon icon={Layers01Icon} strokeWidth={2} />
            Your listings
          </DropdownMenuItem>
          <DropdownMenuItem render={<Link to="/account" />}>
            <HugeiconsIcon icon={UserCircleIcon} strokeWidth={2} />
            Account
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setTheme(nextTheme)}>
            <HugeiconsIcon
              icon={nextTheme === "light" ? Sun03Icon : Moon02Icon}
              strokeWidth={2}
            />
            {nextTheme === "light"
              ? "Switch to light theme"
              : "Switch to dark theme"}
          </DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem
            onClick={() =>
              authClient.signOut({
                fetchOptions: {
                  onSuccess: () => {
                    navigate({ to: "/" });
                  },
                },
              })
            }
          >
            <HugeiconsIcon icon={Logout01Icon} strokeWidth={2} />
            Log out
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

// Accounts only exist for sharing a frontend, so signing in goes through Submit.
const HIDE_SUBMIT_ON = new Set(["/submit", "/login"]);

export const SiteHeader = () => {
  const { data: session, isPending, error } = authClient.useSession();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const signedIn = Boolean(session);
  const signedOut = !isPending && !error && !session;
  const wasSignedIn = useRef(false);

  // When a session ends (log out, or the account deleted), nothing of that user stays cached.
  // A failed session check is not a log-out, so it leaves the cache alone.
  useEffect(() => {
    if (signedIn) {
      wasSignedIn.current = true;
      return;
    }
    if (signedOut && wasSignedIn.current) {
      wasSignedIn.current = false;
      for (const queryKey of [
        trpc.submission.pathKey(),
        trpc.listing.pathKey(),
        accountsQueryKey,
      ]) {
        queryClient.removeQueries({ queryKey });
      }
    }
  }, [signedIn, signedOut, queryClient, trpc]);
  const pathname = useLocation({ select: (location) => location.pathname });

  return (
    <header
      data-site-header
      className="header-glass pt-safe-0 sticky top-0 z-30"
    >
      <div className="max-w-page mx-auto flex h-16 w-full items-center justify-between gap-4 px-4 sm:px-5">
        {/* An even 22px box centers on a whole pixel in the 64px bar, keeping the 21px logo sharp. */}
        <Link
          to="/"
          className="text-foreground flex h-[22px] shrink-0 items-start"
          aria-label={`${SITE_NAME} home`}
        >
          <BrandLogo className="h-[21px] w-auto" />
        </Link>
        <div className="flex items-center gap-2">
          <Button
            shape="pill"
            size="header"
            variant="nav"
            render={<Link to="/build" />}
          >
            Build
          </Button>
          {HIDE_SUBMIT_ON.has(pathname) ? null : (
            <Button
              shape="pill"
              size="header"
              variant="secondary"
              render={<Link to="/submit" />}
            >
              Submit
            </Button>
          )}
          {session ? (
            <AccountMenu
              name={session.user.name || session.user.email}
              email={session.user.email}
              image={session.user.image}
            />
          ) : null}
        </div>
      </div>
    </header>
  );
};
