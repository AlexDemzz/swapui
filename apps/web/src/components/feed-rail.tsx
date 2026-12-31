import type { FrontendArea } from "@swapui/db/catalog-values";
import { cn } from "@swapui/ui/lib/utils";
import { Link } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import type { ReactNode } from "react";

import { labelFor, versionLabel } from "@/lib/frontends";
import type { FeedKind, FeedSearch } from "@/lib/frontends";

export interface FeedRailCounts {
  all: number;
  theme: number;
  layout: number;
  component: number;
  areas: { area: FrontendArea; count: number }[];
}

export interface FeedVersions {
  any: number;
  versions: { version: string; count: number }[];
}

// Clears the fade at the edges of a list that scrolls.
const REVEAL_MARGIN = 32;

// Only the row's list scrolls: scrollIntoView would also move the page.
const revealRow = (row: HTMLElement | null) => {
  const list = row?.closest("[data-rail-list]");
  if (!row || !list) {
    return;
  }
  const rowBox = row.getBoundingClientRect();
  const listBox = list.getBoundingClientRect();
  const outOfSight =
    rowBox.top < listBox.top + REVEAL_MARGIN ||
    rowBox.bottom > listBox.bottom - REVEAL_MARGIN;
  if (outOfSight) {
    const centered = (listBox.height - rowBox.height) / 2;
    list.scrollBy({ top: rowBox.top - listBox.top - centered });
  }
};

const RailLink = ({
  label,
  count,
  to,
  current,
  nested = false,
}: {
  label: string;
  count: number;
  to: Pick<FeedSearch, "kind" | "area" | "version">;
  current: boolean;
  nested?: boolean;
}) => {
  const ref = useRef<HTMLAnchorElement>(null);
  // A link to an area or a version further down its list would open with that row out of sight. A
  // frame later, so the router's scroll restoration doesn't put the list back after us.
  useEffect(() => {
    if (!current) {
      return;
    }
    const frame = requestAnimationFrame(() => revealRow(ref.current));
    return () => cancelAnimationFrame(frame);
  }, [current]);

  return (
    <Link
      ref={ref}
      to="/"
      search={(prev) => ({ ...prev, ...to })}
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
};

// The kinds, with the component areas under Components, then the T3 Code versions listings work on.
// Only the kinds scroll: the sort above them and the versions below stay in view on a short screen.
// It sits above the filter bar's glass fade (z-30) so its first row stays sharp once stuck.
export const FeedRail = ({
  counts,
  versions: { any, versions },
  kind,
  area,
  version,
  className,
  children,
}: {
  counts: FeedRailCounts;
  versions: FeedVersions;
  kind?: FeedKind;
  area?: FrontendArea;
  version?: string;
  className?: string;
  children?: ReactNode;
}) => (
  <div
    className={cn(
      // The negative margin puts the labels, not their highlight, on the page gutter.
      "sticky top-(--sticky-chrome) z-30 -ms-3 flex max-h-[calc(100dvh-var(--sticky-chrome))] flex-col gap-4 self-start",
      className
    )}
  >
    {children}
    <nav
      aria-label="Browse the catalog"
      className="flex min-h-0 flex-col gap-4 pb-6"
    >
      <ul
        data-rail-list
        className="scroll-fade-y flex min-h-0 flex-col gap-0.5 overflow-y-auto overscroll-contain"
      >
        <li>
          <RailLink
            label="All"
            count={counts.all}
            to={{ kind: undefined, area: undefined }}
            current={!kind && !area}
          />
        </li>
        <li>
          <RailLink
            label="Themes"
            count={counts.theme}
            to={{ kind: "theme", area: undefined }}
            current={kind === "theme"}
          />
        </li>
        <li>
          <RailLink
            label="Layouts"
            count={counts.layout}
            to={{ kind: "layout", area: undefined }}
            current={kind === "layout"}
          />
        </li>
        <li>
          <RailLink
            label="Components"
            count={counts.component}
            to={{ kind: "component", area: undefined }}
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
      {versions.length > 0 ? (
        <div className="flex shrink-0 flex-col gap-1">
          <h2
            id="rail-versions"
            className="text-muted-foreground px-3 text-xs font-medium"
          >
            Works on T3 Code
          </h2>
          <ul
            data-rail-list
            aria-labelledby="rail-versions"
            className="scroll-fade-y flex max-h-52 flex-col gap-0.5 overflow-y-auto overscroll-contain"
          >
            <li>
              <RailLink
                label="Any version"
                count={any}
                to={{ version: undefined }}
                current={!version}
              />
            </li>
            {versions.map((entry) => (
              <li key={entry.version}>
                <RailLink
                  label={versionLabel(entry.version)}
                  count={entry.count}
                  to={{ version: entry.version }}
                  current={version === entry.version}
                />
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </nav>
  </div>
);
