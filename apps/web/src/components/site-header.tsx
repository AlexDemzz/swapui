import {
  Layers01Icon,
  Logout01Icon,
  Moon02Icon,
  SentIcon,
  Sun03Icon,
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

import { authClient } from "@/lib/auth-client";
import { SITE_NAME } from "@/lib/frontends";
import { useTRPC } from "@/utils/trpc";

const BrandMark = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className="size-6">
    <rect x="3" y="3" width="12" height="12" rx="3.5" fill="currentColor" />
    <rect
      x="9"
      y="9"
      width="12"
      height="12"
      rx="3.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    />
  </svg>
);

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
  const queryClient = useQueryClient();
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
                    queryClient.removeQueries({
                      queryKey: trpc.submission.mine.queryKey(),
                    });
                    queryClient.removeQueries({
                      queryKey: trpc.listing.mine.queryKey(),
                    });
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
  const { data: session } = authClient.useSession();
  const pathname = useLocation({ select: (location) => location.pathname });

  return (
    <header
      data-site-header
      className="header-glass pt-safe-0 sticky top-0 z-30"
    >
      <div className="max-w-page mx-auto flex h-16 w-full items-center justify-between gap-4 px-4 sm:px-5">
        <Link
          to="/"
          className="text-foreground flex items-center gap-2"
          aria-label={`${SITE_NAME} home`}
        >
          <BrandMark />
          <span className="hidden text-sm font-medium tracking-tight sm:inline">
            {SITE_NAME}
          </span>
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
