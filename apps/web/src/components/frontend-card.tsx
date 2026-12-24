import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@swapui/ui/components/avatar";
import { Link, useParams } from "@tanstack/react-router";
import type { CSSProperties } from "react";

import {
  markCoverTransition,
  useCoverTransitionSlug,
} from "@/lib/cover-transition";
import { avatarUrl, formatCommitDate } from "@/lib/frontends";
import type { Frontend } from "@/lib/frontends";

import { CoverFrame } from "./cover-frame";

export const FrontendCover = ({
  item,
  eager = false,
}: {
  item: Frontend;
  eager?: boolean;
}) => (
  <CoverFrame
    state={item.coverState}
    src={item.coverUrl}
    alt={`Preview of ${item.title}`}
    eager={eager}
  />
);

export const AuthorAvatar = ({
  item,
  size = "default",
  className,
}: {
  item: Frontend;
  size?: "sm" | "default" | "lg";
  className?: string;
}) => (
  <Avatar size={size} className={className}>
    <AvatarImage src={avatarUrl(item)} alt="" referrerPolicy="no-referrer" />
    <AvatarFallback>
      {item.authorHandle.slice(0, 1).toUpperCase()}
    </AvatarFallback>
  </Avatar>
);

export const CommitDate = ({ date }: { date: Date }) => (
  <time dateTime={date.toISOString()}>{formatCommitDate(date)}</time>
);

// The card's byline: the author as the detail page names them, at caption size, and when their
// source last changed.
export const CardByline = ({ item }: { item: Frontend }) => (
  <span className="text-muted-foreground mt-1.5 flex min-w-0 items-center gap-1.5 text-xs">
    <AuthorAvatar item={item} size="sm" className="data-[size=sm]:size-4" />
    <span className="truncate">@{item.authorHandle}</span>
    {item.sourceCommittedAt ? (
      <span className="ms-auto shrink-0 ps-2 tabular-nums">
        Last update <CommitDate date={item.sourceCommittedAt} />
      </span>
    ) : null}
  </span>
);

export const FrontendCard = ({
  item,
  eager,
}: {
  item: Frontend;
  eager?: boolean;
}) => {
  const { slug: openSlug } = useParams({ strict: false });
  const transitionSlug = useCoverTransitionSlug();
  const named = transitionSlug === item.slug && openSlug !== item.slug;

  return (
    <article className="group/card card-shell ease-out-strong relative transition duration-150 motion-safe:active:scale-[0.99]">
      <div
        data-vt-cover={named ? "" : undefined}
        style={{ "--vt-name": `cover-${item.slug}` } as CSSProperties}
        className="card-panel ring-ring ring-offset-background ring-offset-2 group-has-[a:focus-visible]/card:ring-2"
      >
        <FrontendCover item={item} eager={eager} />
      </div>
      <div className="flex min-w-0 flex-col gap-0.5 pt-3">
        <h3 className="truncate text-sm font-medium">
          <Link
            to="/f/$slug"
            params={{ slug: item.slug }}
            viewTransition
            onClick={() => markCoverTransition(item.slug)}
            className="outline-none after:absolute after:inset-0"
          >
            {item.title}
          </Link>
        </h3>
        <p className="text-muted-foreground truncate text-sm">
          {item.description}
        </p>
        <CardByline item={item} />
      </div>
    </article>
  );
};
