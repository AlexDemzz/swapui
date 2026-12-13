import type { FrontendArea } from "@swapui/db/catalog-values";
import { Button } from "@swapui/ui/components/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@swapui/ui/components/empty";
import {
  Tabs,
  TabsIndicator,
  TabsList,
  TabsTrigger,
} from "@swapui/ui/components/tabs";
import {
  ToggleGroup,
  ToggleGroupItem,
} from "@swapui/ui/components/toggle-group";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Outlet, createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { FeedSearch } from "@/components/feed-search";
import { FrontendCard } from "@/components/frontend-card";
import {
  areasIn,
  feedKindOf,
  feedSearchSchema,
  filterFrontends,
  labelFor,
} from "@/lib/frontends";
import type { FeedKind } from "@/lib/frontends";
import { useTRPC } from "@/utils/trpc";

const ALL = "all";
const ANY_AREA = "any";
const kindOptions: { value: FeedKind | typeof ALL; label: string }[] = [
  { value: ALL, label: "All" },
  { value: "theme", label: "Themes" },
  { value: "component", label: "Components" },
];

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

  const visible = filterFrontends(items, search);
  const counts = {
    all: items.length,
    theme: items.filter((item) => feedKindOf(item) === "theme").length,
    component: items.filter((item) => feedKindOf(item) === "component").length,
  };
  const components = items.filter((item) => feedKindOf(item) === "component");
  const areas = areasIn(components).map((area) => ({
    area,
    count: components.filter((item) => item.area === area).length,
  }));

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
        <h1 className="sr-only">Explore</h1>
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
            <TabsList aria-label="Show" variant="ghost">
              {kindOptions.map((option) => (
                <TabsTrigger key={option.value} value={option.value}>
                  {option.label}
                  <span className="text-muted-foreground tabular-nums">
                    {counts[option.value]}
                  </span>
                </TabsTrigger>
              ))}
              <TabsIndicator variant="field" />
            </TabsList>
          </Tabs>
        </div>
        <FeedSearch
          query={query}
          onQueryChange={setQuery}
          className="w-full sm:ms-auto sm:w-64"
        />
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
          aria-label="Themes and components"
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4"
        >
          {visible.map((item, index) => (
            <FrontendCard key={item.slug} item={item} eager={index < 6} />
          ))}
        </section>
      ) : (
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
