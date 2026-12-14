import {
  Logout01Icon,
  Moon02Icon,
  SentIcon,
  Sun03Icon,
  UserCircleIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { SITE_REPO_URL } from "@swapui/api/site-repo";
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
import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { useTheme } from "next-themes";
import { useEffect, useRef } from "react";

import { BrandLogo, BrandMark } from "@/components/brand-logo";
import { GithubLogo } from "@/components/github-logo";
import { getRepoStars } from "@/functions/get-repo-stars";
import { accountsQueryKey, authClient } from "@/lib/auth-client";
import { SITE_NAME } from "@/lib/frontends";
import { useTRPC } from "@/utils/trpc";

const IN_REVIEW_REFRESH_MS = 30_000;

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
  // Keeps the in-review count current on every page while a capture runs.
  const submissions = useQuery(
    trpc.submission.mine.queryOptions(undefined, {
      refetchInterval: (query) =>
        query.state.data?.some((item) => item.status === "in-review")
          ? IN_REVIEW_REFRESH_MS
          : false,
    })
  );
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
      <DropdownMenuContent align="end" className="w-64">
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

const STARS_STALE_MS = 10 * 60 * 1000;
// GitHub's own style: 1k, 12.3k.
const compactCount = new Intl.NumberFormat("en", {
  notation: "compact",
  maximumFractionDigits: 1,
});
const formatStars = (stars: number) => compactCount.format(stars).toLowerCase();

interface CountFits {
  short: string;
  long: string;
}

const SHORT_COUNT_LENGTH = 3;

const StarCount = ({ text, fits }: { text: string; fits: CountFits }) => (
  <span
    className={`tabular-nums ${text.length <= SHORT_COUNT_LENGTH ? fits.short : fits.long}`}
  >
    {text}
  </span>
);

// The root loader awaits it, so the count is in the server render and never shifts the header.
export const repoStarsQueryOptions = queryOptions({
  queryKey: ["repo-stars"],
  queryFn: () => getRepoStars(),
  staleTime: STARS_STALE_MS,
});

const GithubStars = ({ countFits }: { countFits: CountFits }) => {
  const { data: stars } = useQuery(repoStarsQueryOptions);
  const hasCount = typeof stars === "number";
  const label = hasCount
    ? `${SITE_NAME} on GitHub, ${stars} ${stars === 1 ? "star" : "stars"}`
    : `${SITE_NAME} on GitHub`;

  return (
    <Button
      shape="pill"
      size="header"
      variant="nav"
      render={
        <a
          href={SITE_REPO_URL}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={label}
        />
      }
    >
      <GithubLogo />
      {hasCount ? (
        <StarCount text={formatStars(stars)} fits={countFits} />
      ) : null}
    </Button>
  );
};

interface HeaderAccount {
  name: string;
  email: string;
  image?: string | null;
}

// Header widths, in px, below which each part stops fitting beside the other actions. The wordmark
// goes first, then the count, then the GitHub link. A short count ("999", "12k") needs 21px less
// than the widest one ("999.9k"), which every other width is measured with.
const WORDMARK_FITS = "@max-[456px]:hidden";
const MARK_ONLY = "@min-[456px]:hidden";
const githubFits = {
  signedIn: {
    link: "@max-[323px]:hidden",
    count: { short: "@max-[356px]:hidden", long: "@max-[377px]:hidden" },
  },
  signedOut: {
    link: "@max-[275px]:hidden",
    count: { short: "@max-[308px]:hidden", long: "@max-[329px]:hidden" },
  },
};

const SiteHeaderBar = ({
  account,
  showSubmit,
}: {
  account: HeaderAccount | null;
  showSubmit: boolean;
}) => {
  const fits = account ? githubFits.signedIn : githubFits.signedOut;
  return (
    <header
      data-site-header
      className="header-glass pt-safe-0 @container sticky top-0 z-30"
    >
      <div className="max-w-page mx-auto flex h-16 w-full items-center justify-between gap-4 px-4 @min-[40rem]:px-5">
        {/* An even 22px box centers on a whole pixel in the 64px bar, keeping the 21px logo sharp. */}
        <Link
          to="/"
          className="text-foreground flex h-[22px] shrink-0 items-start"
          aria-label={`${SITE_NAME} home`}
        >
          <BrandLogo className={`h-[21px] w-auto ${WORDMARK_FITS}`} />
          <BrandMark className={`size-4 self-center ${MARK_ONLY}`} />
        </Link>
        <div className="flex items-center gap-2">
          <div className={`flex items-center gap-2 ${fits.link}`}>
            <GithubStars countFits={fits.count} />
            {/* Matches the menu dividers: the theme's --border, which Separator uses, is transparent. */}
            <span aria-hidden="true" className="bg-foreground/10 h-5 w-px" />
          </div>
          <Button
            shape="pill"
            size="header"
            variant="nav"
            render={<Link to="/build" />}
          >
            Build
          </Button>
          {showSubmit ? (
            <Button
              shape="pill"
              size="header"
              variant="secondary"
              render={<Link to="/submit" />}
            >
              Submit
            </Button>
          ) : null}
          {account ? (
            <AccountMenu
              name={account.name}
              email={account.email}
              image={account.image}
            />
          ) : null}
        </div>
      </div>
    </header>
  );
};

// Accounts only exist for submitting a frontend, so signing in goes through Submit.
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
    <SiteHeaderBar
      account={
        session
          ? {
              name: session.user.name || session.user.email,
              email: session.user.email,
              image: session.user.image,
            }
          : null
      }
      showSubmit={!HIDE_SUBMIT_ON.has(pathname)}
    />
  );
};
