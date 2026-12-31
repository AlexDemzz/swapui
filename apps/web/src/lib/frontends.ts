import type { AppRouter } from "@swapui/api/routers/index";
import { frontendAreas } from "@swapui/db/catalog-values";
import type { inferRouterOutputs } from "@trpc/server";
import { z } from "zod";

type RouterOutputs = inferRouterOutputs<AppRouter>;
export type Frontend = RouterOutputs["frontend"]["list"][number];
export type Submission = RouterOutputs["submission"]["mine"][number];
export type Listing = RouterOutputs["listing"]["mine"]["listings"][number];

export const CLI = "npx swapui";
export const SITE_NAME = "swapUI";
export const SITE_URL = "https://swapui.com";
export const SITE_TAGLINE = "Custom frontends for T3 Code";

export type ReleaseStatus = NonNullable<Frontend["release"]>;

// The newest release it last worked on, when that isn't the newest release itself.
const lastWorkedBefore = (status: ReleaseStatus) =>
  status.state === "broken" &&
  status.lastWorked &&
  status.lastWorked !== status.release
    ? status.lastWorked
    : null;

// Whether the commit that installs works on the newest T3 Code release, in one clause.
export const releaseVerdict = (status: ReleaseStatus) => {
  if (status.state === "works") {
    return `Works on ${status.release}`;
  }
  if (status.state === "unverified") {
    return `Not yet verified on ${status.release}`;
  }
  if (status.state === "nightly") {
    return `Works on the ${status.needs} nightly, not ${status.release}`;
  }
  return `Doesn't work on ${status.release} yet`;
};

const builtFor = (build: { nightly: string; needs: string }) =>
  `built for a ${build.needs} test version (${build.nightly})`;

// Whether the commit that installs works on the newest T3 Code release, as facts about the listing.
export const releaseLabel = (status: ReleaseStatus) => {
  if (status.state === "nightly") {
    return `Works on ${status.nightly}, not ${status.release}`;
  }
  if (status.state === "broken" && status.builtOn) {
    return `${releaseVerdict(status)}, ${builtFor(status.builtOn)}`;
  }
  if (status.state === "unverified" && status.builtOn) {
    return `${releaseVerdict(status)}, last ${builtFor(status.builtOn)}`;
  }
  const lastWorked = lastWorkedBefore(status);
  return lastWorked
    ? `${releaseVerdict(status)}, last worked on ${lastWorked}`
    : releaseVerdict(status);
};

const testVersion = (release: string) => `a ${release} test version (nightly)`;

// The listing page leads with the version to have, in the foreground, and keeps the rest muted. One
// marked as failing only says what it was built for: it may not install on that nightly either.
export const releaseSummary = (
  status: ReleaseStatus
): { fact: string | null; rest: string | null } => {
  if (status.state === "nightly") {
    return {
      fact: `Needs ${testVersion(status.needs)}`,
      rest: `doesn't work on ${status.release} yet`,
    };
  }
  if (status.state === "broken" && status.builtOn) {
    return {
      fact: `Built for ${testVersion(status.builtOn.needs)}`,
      rest: `doesn't work on ${status.release} yet`,
    };
  }
  if (status.state === "unverified" && status.builtOn) {
    return {
      fact: `Last built for ${testVersion(status.builtOn.needs)}`,
      rest: `not yet verified on ${status.release}`,
    };
  }
  const lastWorked = lastWorkedBefore(status);
  if (lastWorked) {
    return {
      fact: `Works on ${lastWorked}`,
      rest: `not ${status.release} yet`,
    };
  }
  return status.state === "works"
    ? { fact: releaseVerdict(status), rest: null }
    : { fact: null, rest: releaseVerdict(status) };
};

const NIGHTLY_SUFFIX = "-nightly";

// The T3 Code version the feed files a listing under: the newest one the commit that installs is
// known to work on. Null when none is.
export const worksOnVersion = ({
  release: status,
}: Pick<Frontend, "release">) => {
  if (!status) {
    return null;
  }
  if (status.state === "works") {
    return status.release;
  }
  if (status.state === "nightly") {
    return `${status.needs}${NIGHTLY_SUFFIX}`;
  }
  return status.lastWorked === status.release ? null : status.lastWorked;
};

export const versionLabel = (version: string) =>
  version.replace(NIGHTLY_SUFFIX, " nightly");

const versionOrder = new Intl.Collator("en", { numeric: true });

// Newest first. The newest release is always there, even before a listing is verified on it.
export const versionsOf = (items: Frontend[]) =>
  [
    ...new Set(
      items.flatMap((item) => [item.release?.release, worksOnVersion(item)])
    ),
  ]
    .filter((version) => typeof version === "string")
    .toSorted((a, b) => versionOrder.compare(b, a));

export const feedKinds = ["theme", "layout", "component"] as const;
export type FeedKind = (typeof feedKinds)[number];

export const feedSorts = ["newest", "popular"] as const;
export type FeedSort = (typeof feedSorts)[number];
// The first one, so it stays out of the URL.
export const [DEFAULT_SORT] = feedSorts;

export const feedSearchSchema = z.object({
  q: z.string().optional().catch(undefined),
  sort: z.enum(feedSorts).optional().catch(undefined),
  kind: z.enum(feedKinds).optional().catch(undefined),
  area: z.enum(frontendAreas).optional().catch(undefined),
  version: z.string().optional().catch(undefined),
});

export type FeedSearch = z.infer<typeof feedSearchSchema>;

export const valueLabels: Record<string, string> = {
  "whole-ui": "Theme",
  layout: "Layout",
  component: "Component",
  sidebar: "Sidebar",
  composer: "Composer",
  "model-picker": "Model picker",
  thread: "Thread view",
  "thread-details": "Thread details",
  "right-panel": "Diff and side panel",
  "command-palette": "Command palette",
  home: "Home and boards",
  reskin: "Reskin",
  usage: "Usage page",
  settings: "Settings",
  "web-only": "Only apps/web",
  "web-and-repo": "apps/web and repo files",
};

export const labelFor = (value: string) => valueLabels[value] ?? value;

const feedKindOfKind: Record<Frontend["kind"], FeedKind> = {
  "whole-ui": "theme",
  layout: "layout",
  component: "component",
};

export const feedKindOf = (item: Pick<Frontend, "kind">): FeedKind =>
  feedKindOfKind[item.kind];

const matchesQuery = (item: Frontend, query: string | undefined) => {
  if (!query) {
    return true;
  }
  const needle = query.trim().toLowerCase();
  return [
    item.title,
    item.description,
    item.authorHandle,
    labelFor(item.area),
    labelFor(item.kind),
  ].some((text) => text.toLowerCase().includes(needle));
};

export const filterFrontends = (items: Frontend[], search: FeedSearch) =>
  items.filter(
    (item) =>
      matchesQuery(item, search.q) &&
      (!search.kind || feedKindOf(item) === search.kind) &&
      (!search.version || worksOnVersion(item) === search.version) &&
      // Areas describe components: a Theme or a Layout sits in none of them.
      (!search.area || (item.kind === "component" && item.area === search.area))
  );

// Popular counts installs over the last 30 days. The list arrives newest first, and a
// stable sort keeps that order between equal counts.
export const sortFrontends = (items: Frontend[], sort: FeedSort | undefined) =>
  sort === "popular"
    ? items.toSorted((a, b) => b.recentInstalls - a.recentInstalls)
    : items;

// Every area a component can live in, shown even before anything is listed there.
export const componentAreas = frontendAreas.filter((area) => area !== "reskin");

export const authorUrl = (item: Pick<Frontend, "authorHandle">) =>
  `https://github.com/${item.authorHandle}`;

export const avatarUrl = (item: Pick<Frontend, "authorHandle">) =>
  `https://github.com/${item.authorHandle}.png?size=80`;

export const installCommand = (slug: string) => `${CLI} add ${slug}`;

const relativeTime = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
const dateFormat = new Intl.DateTimeFormat("en", {
  month: "short",
  day: "numeric",
});

export const formatDay = (date: Date) => dateFormat.format(date);

// In UTC with its year: the server and every browser render the same day, and an old commit
// can't pass for a recent one.
const commitDateFormat = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeZone: "UTC",
});

export const formatCommitDate = (date: Date) => commitDateFormat.format(date);

export const timeAgo = (date: Date, now = Date.now()) => {
  const seconds = Math.round((date.getTime() - now) / 1000);
  const steps: [Intl.RelativeTimeFormatUnit, number][] = [
    ["day", 86_400],
    ["hour", 3600],
    ["minute", 60],
  ];
  for (const [unit, size] of steps) {
    if (Math.abs(seconds) >= size) {
      return relativeTime.format(Math.round(seconds / size), unit);
    }
  }
  return "just now";
};

export const numberFormat = new Intl.NumberFormat("en", {
  notation: "compact",
});
