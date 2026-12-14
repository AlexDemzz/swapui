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
import { avatarUrl } from "@/lib/frontends";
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
}: {
  item: Frontend;
  size?: "sm" | "default" | "lg";
}) => (
  <Avatar size={size}>
    <AvatarImage src={avatarUrl(item)} alt="" referrerPolicy="no-referrer" />
    <AvatarFallback>
      {item.authorHandle.slice(0, 1).toUpperCase()}
    </AvatarFallback>
  </Avatar>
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
    <article className="group/card card-shell has-[a:focus-visible]:ring-ring ease-out-strong relative transition duration-150 has-[a:focus-visible]:ring-2 motion-safe:active:scale-[0.99]">
      <div
        data-vt-cover={named ? "" : undefined}
        style={{ "--vt-name": `cover-${item.slug}` } as CSSProperties}
        className="card-panel relative"
      >
        <FrontendCover item={item} eager={eager} />
      </div>
      <div className="flex items-start gap-2.5 px-2 py-2.5">
        <AuthorAvatar item={item} size="sm" />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h3 className="truncate text-sm font-normal">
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
          <p className="text-muted-foreground line-clamp-1 text-xs/relaxed">
            {item.description}
          </p>
        </div>
      </div>
    </article>
  );
};
