import {
  ArrowDown01Icon,
  Layers01Icon,
  SearchRemoveIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { FrontendArea } from "@swapui/db/catalog-values";
import { Button } from "@swapui/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@swapui/ui/components/dropdown-menu";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@swapui/ui/components/empty";
import { Tabs, TabsList, TabsTrigger } from "@swapui/ui/components/tabs";
import {
  ToggleGroup,
  ToggleGroupItem,
} from "@swapui/ui/components/toggle-group";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, Outlet, createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";

import { EmptyIcon } from "@/components/empty-icon";
import { FeedRail } from "@/components/feed-rail";
import { FeedSearch } from "@/components/feed-search";
import { FrontendCard } from "@/components/frontend-card";
import {
  SITE_TAGLINE,
  componentAreas,
  feedKindOf,
  feedSearchSchema,
  DEFAULT_SORT,
  feedSorts,
  filterFrontends,
  labelFor,
  sortFrontends,
} from "@/lib/frontends";
import type {
  FeedKind,
  FeedSearch as FeedSearchParams,
  FeedSort,
} from "@/lib/frontends";
import { useTRPC } from "@/utils/trpc";

const ALL = "all";
const ANY_AREA = "any";
const kindOptions: { value: FeedKind | typeof ALL; label: string }[] = [
  { value: ALL, label: "All" },
  { value: "theme", label: "Themes" },
  { value: "layout", label: "Layouts" },
  { value: "component", label: "Components" },
];

const resultRules = new Intl.PluralRules("en");
const resultCount = (count: number) =>
  resultRules.select(count) === "one" ? "1 result" : `${count} results`;

// A link or Back to an area far along the strip would otherwise leave its chip off screen. Only
// the strip scrolls: scrollIntoView would also move the page, and keeps no gutter past the chip.
const revealChip = (
  strip: HTMLDivElement | null,
  value: string,
  behavior: ScrollBehavior
) => {
  const chip = strip?.querySelector<HTMLElement>(`[data-area="${value}"]`);
  const group = strip?.firstElementChild;
  if (!strip || !chip || !group) {
    return;
  }
  const stripBox = strip.getBoundingClientRect();
  const chipBox = chip.getBoundingClientRect();
  const gutter =
    group.getBoundingClientRect().left - stripBox.left + strip.scrollLeft;
  const pastEnd = chipBox.right - stripBox.right + gutter;
  const pastStart = stripBox.left + gutter - chipBox.left;
  if (pastEnd > 0) {
    strip.scrollBy({ left: pastEnd, behavior });
  } else if (pastStart > 0) {
    strip.scrollBy({ left: -pastStart, behavior });
  }
};

const prefersReducedMotion = () =>
  matchMedia("(prefers-reduced-motion: reduce)").matches;

// Areas belong to components: a hand-edited area next to another kind, or a reskin area,
// filters nothing.
const componentAreaOf = ({ kind, area }: FeedSearchParams) =>
  kind && kind !== "component"
    ? undefined
    : componentAreas.find((entry) => entry === area);

const sortLabels: Record<FeedSort, string> = {
  newest: "Newest",
  popular: "Popular",
};

const SortMenu = ({
  sort,
  onSortChange,
}: {
  sort: FeedSort;
  onSortChange: (sort: FeedSort) => void;
}) => (
  <DropdownMenu>
    {/* From lg the rail's sort tabs take over. */}
    <DropdownMenuTrigger
      render={<Button variant="nav" shape="pill" className="lg:hidden" />}
    >
      <span className="sr-only">Sort by </span>
      {sortLabels[sort]}
      <HugeiconsIcon
        icon={ArrowDown01Icon}
        strokeWidth={2}
        data-icon="inline-end"
      />
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-40">
      <DropdownMenuRadioGroup
        value={sort}
        onValueChange={(next) => onSortChange(next as FeedSort)}
      >
        {feedSorts.map((option) => (
          <DropdownMenuRadioItem key={option} value={option} closeOnSelect>
            {sortLabels[option]}
          </DropdownMenuRadioItem>
        ))}
      </DropdownMenuRadioGroup>
    </DropdownMenuContent>
  </DropdownMenu>
);

const isFeedSort = (value: unknown): value is FeedSort =>
  feedSorts.some((option) => option === value);

const SortTabs = ({
  sort,
  onSortChange,
}: {
  sort: FeedSort;
  onSortChange: (sort: FeedSort) => void;
}) => (
  <Tabs
    value={sort}
    onValueChange={(next) => {
      if (isFeedSort(next)) {
        onSortChange(next);
      }
    }}
  >
    <TabsList aria-label="Sort by">
      {feedSorts.map((option) => (
        <TabsTrigger key={option} value={option}>
          {sortLabels[option]}
        </TabsTrigger>
      ))}
    </TabsList>
  </Tabs>
);

const FeedLayout = () => {
  const trpc = useTRPC();
  const { data: items } = useSuspenseQuery(trpc.frontend.list.queryOptions());
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const [query, setQuery] = useState(search.q ?? "");
  const [urlQuery, setUrlQuery] = useState(search.q);

  // A link or the back button changed ?q=: the field follows the URL, so the debounce below
  // doesn't write the old text back.
  if (search.q !== urlQuery) {
    setUrlQuery(search.q);
    if ((query.trim() || undefined) !== search.q) {
      setQuery(search.q ?? "");
    }
  }

  const area = componentAreaOf(search);
  const visible = sortFrontends(
    filterFrontends(items, { ...search, area }),
    search.sort
  );
  // Counts promise what a filter returns, so they follow the search.
  const matched = filterFrontends(items, { q: search.q });
  const countOf = (kind: FeedKind) =>
    matched.filter((item) => feedKindOf(item) === kind).length;
  const counts = {
    all: matched.length,
    theme: countOf("theme"),
    layout: countOf("layout"),
    component: countOf("component"),
  };
  const components = matched.filter((item) => feedKindOf(item) === "component");
  const areas = componentAreas.map((value) => ({
    area: value,
    count: components.filter((item) => item.area === value).length,
  }));
  // An area nobody has built for yet, rather than a search that matched nothing.
  const emptyArea =
    area && !search.q && areas.find((entry) => entry.area === area)?.count === 0
      ? area
      : undefined;
  const emptyAreaState = emptyArea ? (
    <Empty className="min-h-[50vh]">
      <EmptyHeader>
        <EmptyIcon icon={Layers01Icon} />
        <EmptyTitle>Nothing in {labelFor(emptyArea)} yet</EmptyTitle>
        <EmptyDescription>Build one and it shows up here.</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button shape="pill" render={<Link to="/submit" />}>
          Submit
        </Button>
      </EmptyContent>
    </Empty>
  ) : null;

  const showAreaChips = search.kind === "component" || Boolean(area);
  const chipStripRef = useRef<HTMLDivElement>(null);
  const chipStripShownRef = useRef(false);
  useEffect(() => {
    if (!showAreaChips) {
      chipStripShownRef.current = false;
      return;
    }
    // A frame later, so the router's scroll restoration doesn't put the strip back after us.
    // The strip lands in place when it appears and glides after a tap.
    const frame = requestAnimationFrame(() => {
      const glide = chipStripShownRef.current && !prefersReducedMotion();
      revealChip(
        chipStripRef.current,
        area ?? ANY_AREA,
        glide ? "smooth" : "instant"
      );
      chipStripShownRef.current = true;
    });
    return () => cancelAnimationFrame(frame);
  }, [showAreaChips, area, chipStripRef, chipStripShownRef]);

  useEffect(() => {
    const timer = setTimeout(() => {
      const next = query.trim() || undefined;
      if (next !== search.q) {
        navigate({
          search: (prev) => ({ ...prev, q: next }),
          replace: true,
          resetScroll: false,
        });
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [query, search.q, navigate]);

  const sort = search.sort ?? DEFAULT_SORT;
  const showSort = (next: FeedSort) => {
    navigate({
      search: (prev) => ({
        ...prev,
        sort: next === DEFAULT_SORT ? undefined : next,
      }),
      resetScroll: false,
    });
  };

  const showKind = (kind: FeedKind | undefined) => {
    navigate({
      search: (prev) => ({
        ...prev,
        kind,
        area: kind === "component" ? prev.area : undefined,
      }),
      resetScroll: false,
    });
  };

  return (
    <main className="max-w-page mx-auto w-full flex-1 px-4 pb-16 sm:px-5">
      <div
        data-sticky-filters
        className="header-glass sticky top-(--header-height) z-20 -mx-4 flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 sm:-mx-5 sm:px-5 lg:z-30 lg:w-fit"
      >
        <h1 className="sr-only">{SITE_TAGLINE}</h1>
        {/* On a phone the tabs get their own row; past its width they scroll instead of clipping. */}
        <div className="scrollbar-none max-sm:-mx-4 max-sm:-my-1 max-sm:max-w-[calc(100%+2rem)] max-sm:overflow-x-auto max-sm:px-4 max-sm:py-1 lg:hidden">
          <Tabs
            value={search.kind ?? (area ? "component" : ALL)}
            onValueChange={(next) => {
              showKind(
                next === ALL || next === null ? undefined : (next as FeedKind)
              );
            }}
          >
            <TabsList aria-label="Show">
              {kindOptions.map((option) => (
                <TabsTrigger key={option.value} value={option.value}>
                  {option.label}
                  <span className="text-muted-foreground tabular-nums">
                    {counts[option.value]}
                  </span>
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        </div>
        {/* On a phone the search leads, so the kinds sit right above their areas. */}
        <div className="flex w-full items-center gap-2 max-sm:order-first md:ms-auto md:w-auto lg:ms-0">
          <FeedSearch
            query={query}
            onQueryChange={setQuery}
            className="min-w-0 flex-1 md:w-64 md:flex-none lg:-ms-3 lg:w-[calc(13rem+0.75rem)]"
          />
          <SortMenu sort={sort} onSortChange={showSort} />
        </div>
        {/* On phones and tablets the rail's areas become a row of chips under the tabs, in the same sticky bar so the rows keep one gap. */}
        {showAreaChips ? (
          <div
            ref={chipStripRef}
            data-area-chips
            className="-mx-4 -my-1 w-[calc(100%+2rem)] scrollbar-none overflow-x-auto px-4 py-1 sm:-mx-5 sm:w-[calc(100%+2.5rem)] sm:px-5 lg:hidden"
          >
            <ToggleGroup
              aria-label="Component area"
              variant="chip"
              size="default"
              spacing={1.5}
              deselectable={false}
              value={[area ?? ANY_AREA]}
              onValueChange={(value) => {
                const [next] = value;
                navigate({
                  search: (prev) => ({
                    ...prev,
                    kind: "component",
                    area:
                      next === ANY_AREA ? undefined : (next as FrontendArea),
                  }),
                  resetScroll: false,
                });
              }}
            >
              <ToggleGroupItem value={ANY_AREA} data-area={ANY_AREA}>
                Any area
                <span className="tabular-nums">{counts.component}</span>
              </ToggleGroupItem>
              {areas.map((entry) => (
                <ToggleGroupItem
                  key={entry.area}
                  value={entry.area}
                  data-area={entry.area}
                >
                  {labelFor(entry.area)}
                  <span className="tabular-nums">{entry.count}</span>
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
        ) : null}
      </div>
      <div className="pt-3 pb-6 lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-8 lg:pt-1">
        <FeedRail
          counts={{ ...counts, areas }}
          kind={search.kind}
          area={area}
          className="max-lg:hidden"
        >
          <SortTabs sort={sort} onSortChange={showSort} />
        </FeedRail>
        <div className="min-w-0">
          {visible.length > 0 ? (
            <section
              aria-labelledby="catalog-heading"
              className="grid grid-cols-1 gap-x-5 gap-y-8 sm:grid-cols-2 xl:grid-cols-3"
            >
              <h2 id="catalog-heading" className="sr-only">
                Themes and components
              </h2>
              {visible.map((item, index) => (
                <FrontendCard key={item.slug} item={item} eager={index < 6} />
              ))}
            </section>
          ) : (
            (emptyAreaState ?? (
              <Empty className="min-h-[50vh]">
                <EmptyHeader>
                  <EmptyIcon icon={SearchRemoveIcon} />
                  <EmptyTitle className="wrap-anywhere">
                    {search.q
                      ? `No results for “${search.q}”`
                      : "Nothing matches"}
                  </EmptyTitle>
                  <EmptyDescription>
                    Try a shorter search, or show everything.
                  </EmptyDescription>
                </EmptyHeader>
                <EmptyContent>
                  <Button
                    shape="pill"
                    variant="secondary"
                    onClick={() => {
                      setQuery("");
                      navigate({ search: {}, resetScroll: false });
                    }}
                  >
                    Show everything
                  </Button>
                </EmptyContent>
              </Empty>
            ))
          )}
        </div>
      </div>
      <output className="sr-only">{resultCount(visible.length)}</output>
      <Outlet />
    </main>
  );
};

export const Route = createFileRoute("/_feed")({
  validateSearch: feedSearchSchema,
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(
      context.trpc.frontend.list.queryOptions()
    ),
  component: FeedLayout,
});
