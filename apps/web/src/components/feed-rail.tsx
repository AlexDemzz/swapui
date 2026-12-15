import type { FrontendArea } from "@swapui/db/catalog-values";
import { cn } from "@swapui/ui/lib/utils";
import { Link } from "@tanstack/react-router";

import { labelFor } from "@/lib/frontends";
import type { FeedKind } from "@/lib/frontends";

export interface FeedRailCounts {
  all: number;
  theme: number;
  component: number;
  areas: { area: FrontendArea; count: number }[];
}

interface Selection {
  kind?: FeedKind;
  area?: FrontendArea;
}

const RailLink = ({
  label,
  count,
  to,
  current,
  nested = false,
}: {
  label: string;
  count: number;
  to: Selection;
  current: boolean;
  nested?: boolean;
}) => (
  <Link
    to="/"
    search={(prev) => ({ ...prev, kind: to.kind, area: to.area })}
    // The router's own match is partial on search, so "All" would light up on every view.
    activeOptions={{ exact: true }}
    aria-current={current ? "page" : undefined}
    data-empty={count === 0 || undefined}
    className={cn(
      "text-muted-foreground hover:text-foreground focus-visible:ring-ring aria-[current=page]:bg-muted aria-[current=page]:text-foreground data-empty:not-aria-[current=page]:not-hover:text-muted-foreground/55 flex h-8 items-center gap-3 rounded-full pe-3 text-sm transition-colors duration-150 ease-out outline-none focus-visible:ring-2 focus-visible:ring-inset",
      nested ? "ps-6" : "ps-3"
    )}
  >
    <span className="min-w-0 flex-1 truncate">{label}</span>
    <span className="text-xs tabular-nums opacity-70">{count}</span>
  </Link>
);

// The whole catalog as one list: the kinds, with the component areas under Components.
// It sits above the filter bar's glass fade (z-30) so its first row stays sharp once stuck.
export const FeedRail = ({
  counts,
  kind,
  area,
  className,
}: {
  counts: FeedRailCounts;
  kind?: FeedKind;
  area?: FrontendArea;
  className?: string;
}) => (
  <nav
    aria-label="Browse the catalog"
    className={cn(
      // The negative margin puts the labels, not their highlight, on the page gutter.
      "scroll-fade-y sticky top-(--sticky-chrome) z-30 -ms-3 max-h-[calc(100dvh-var(--sticky-chrome))] self-start overflow-y-auto overscroll-contain pb-6",
      className
    )}
  >
    <ul className="flex flex-col gap-0.5">
      <li>
        <RailLink
          label="All"
          count={counts.all}
          to={{}}
          current={!kind && !area}
        />
      </li>
      <li>
        <RailLink
          label="Themes"
          count={counts.theme}
          to={{ kind: "theme" }}
          current={kind === "theme"}
        />
      </li>
      <li>
        <RailLink
          label="Components"
          count={counts.component}
          to={{ kind: "component" }}
          current={kind === "component" && !area}
        />
        <ul
          aria-label="Component areas"
          className="mt-0.5 flex flex-col gap-0.5"
        >
          {counts.areas.map((entry) => (
            <li key={entry.area}>
              <RailLink
                label={labelFor(entry.area)}
                count={entry.count}
                to={{ kind: "component", area: entry.area }}
                current={area === entry.area}
                nested
              />
            </li>
          ))}
        </ul>
      </li>
    </ul>
  </nav>
);
