import { ArrowDown01Icon } from "@hugeicons/core-free-icons";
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
import { useEffect, useState } from "react";

import { FeedSearch } from "@/components/feed-search";
import { FrontendCard } from "@/components/frontend-card";
import {
  SITE_TAGLINE,
  componentAreas,
  feedKindOf,
  feedSearchSchema,
  feedSorts,
  filterFrontends,
  labelFor,
  sortFrontends,
} from "@/lib/frontends";
import type { FeedKind, FeedSort } from "@/lib/frontends";
import { useTRPC } from "@/utils/trpc";

const ALL = "all";
const ANY_AREA = "any";
const kindOptions: { value: FeedKind | typeof ALL; label: string }[] = [
  { value: ALL, label: "All" },
  { value: "theme", label: "Themes" },
  { value: "component", label: "Components" },
];

const sortLabels: Record<FeedSort, string> = {
  popular: "Popular",
  newest: "Newest",
};

const SortMenu = ({
  sort,
  onSortChange,
}: {
  sort: FeedSort;
  onSortChange: (sort: FeedSort) => void;
}) => (
  <DropdownMenu>
    <DropdownMenuTrigger
      render={<Button variant="outline" shape="pill" size="lg" />}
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

  const visible = sortFrontends(filterFrontends(items, search), search.sort);
  const counts = {
    all: items.length,
    theme: items.filter((item) => feedKindOf(item) === "theme").length,
    component: items.filter((item) => feedKindOf(item) === "component").length,
  };
  const components = items.filter((item) => feedKindOf(item) === "component");
  const areas = componentAreas.map((area) => ({
    area,
    count: components.filter((item) => item.area === area).length,
  }));
  // An area nobody has built for yet, rather than a search that matched nothing.
  const emptyArea =
    search.area &&
    !search.q &&
    areas.find((entry) => entry.area === search.area)?.count === 0
      ? search.area
      : undefined;
  const emptyAreaState = emptyArea ? (
    <Empty className="min-h-[50vh]">
      <EmptyHeader>
        <EmptyTitle>Nothing in {labelFor(emptyArea)} yet</EmptyTitle>
        <EmptyDescription>Build one and it shows up here.</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button size="lg" render={<Link to="/submit" />}>
          Submit a frontend
        </Button>
      </EmptyContent>
    </Empty>
  ) : null;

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
        className="header-glass sticky top-(--header-height) z-20 -mx-4 flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 sm:-mx-5 sm:px-5"
      >
        <h1 className="sr-only">{SITE_TAGLINE}</h1>
        {/* On a phone the tabs get their own row; past its width they scroll instead of clipping. */}
        <div className="scrollbar-none max-sm:-mx-4 max-sm:-my-1 max-sm:max-w-[calc(100%+2rem)] max-sm:overflow-x-auto max-sm:px-4 max-sm:py-1">
          <Tabs
            value={search.kind ?? ALL}
            onValueChange={(next) => {
              showKind(
                next === ALL || next === null ? undefined : (next as FeedKind)
              );
            }}
          >
            <TabsList aria-label="Show" size="lg">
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
        <div className="flex w-full items-center gap-2 sm:ms-auto sm:w-auto">
          <FeedSearch
            query={query}
            onQueryChange={setQuery}
            className="min-w-0 flex-1 sm:w-64 sm:flex-none"
          />
          <SortMenu
            sort={search.sort ?? "popular"}
            onSortChange={(sort) => {
              navigate({
                search: (prev) => ({
                  ...prev,
                  sort: sort === "popular" ? undefined : sort,
                }),
                resetScroll: false,
              });
            }}
          />
        </div>
      </div>
      <div className="flex flex-col gap-3 pt-3 pb-6">
        {/* Areas only describe components, so they sit as a second tier under "Components". */}
        {(search.kind === "component" || search.area) && areas.length > 0 ? (
          <div className="-mx-4 -my-1 scrollbar-none overflow-x-auto px-4 py-1 sm:-mx-5 sm:px-5">
            <ToggleGroup
              aria-label="Component area"
              variant="chip"
              size="lg"
              spacing={1.5}
              deselectable={false}
              value={[search.area ?? ANY_AREA]}
              onValueChange={(value) => {
                const [next] = value;
                navigate({
                  search: (prev) => ({
                    ...prev,
                    area:
                      next === ANY_AREA ? undefined : (next as FrontendArea),
                  }),
                  resetScroll: false,
                });
              }}
            >
              <ToggleGroupItem value={ANY_AREA}>Any area</ToggleGroupItem>
              {areas.map((entry) => (
                <ToggleGroupItem key={entry.area} value={entry.area}>
                  {labelFor(entry.area)}
                  <span className="tabular-nums opacity-60">{entry.count}</span>
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
        ) : null}
      </div>
      {visible.length > 0 ? (
        <section
          aria-labelledby="catalog-heading"
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4"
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
              <EmptyTitle className="wrap-anywhere">
                {search.q ? `No results for “${search.q}”` : "Nothing matches"}
              </EmptyTitle>
              <EmptyDescription>
                Try a shorter search, or show everything.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button
                size="lg"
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
