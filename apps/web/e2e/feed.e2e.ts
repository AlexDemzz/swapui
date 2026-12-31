import { expect } from "e2e";

import {
  catalogListings,
  createListing,
  deleteListing,
  recordInstalls,
  uniqueId,
} from "./support/db";
import { test } from "./support/fixtures";

const MIN_LISTINGS = 4;

test("the feed shows the catalog with generated covers", async ({
  app,
  screen,
  browser,
}) => {
  await app.open("/");
  const feed = screen.getByRole("region", "Themes and components");
  await expect(feed).toBeVisible();

  const listings = catalogListings();
  expect(listings.length).toBeGreaterThanOrEqual(MIN_LISTINGS);
  await Promise.all(
    listings.flatMap((listing) => [
      expect(feed.getByRole("link", listing.title)).toBeVisible(),
      expect(
        feed.getByRole("img", `Preview of ${listing.title}`)
      ).toHaveAttribute("src", /^\/generated\/.+\.png$/u),
    ])
  );

  // Every cover in the feed is a real image the server serves, not a placeholder.
  await expect
    .poll(() =>
      browser.evaluate(() => {
        const covers = [
          ...document.querySelectorAll<HTMLImageElement>(
            'section[aria-labelledby="catalog-heading"] img[alt^="Preview of"]'
          ),
        ];
        return covers
          .filter((img) => !(img.complete && img.naturalWidth > 0))
          .map((img) => img.src);
      })
    )
    .toEqual([]);
  expect(await feed.getByRole("img", /^Preview of /u).count()).toBe(
    await feed.getByRole("article").count()
  );
});

const PHONE = { width: 390, height: 844 };

test("the rail filters the feed by kind and drives ?kind=", async ({
  app,
  screen,
  browser,
}) => {
  await app.open("/");
  const feed = screen.getByRole("region", "Themes and components");
  const rail = screen.getByRole("navigation", "Browse the catalog");
  await expect(feed.getByRole("link", "Quiet")).toBeVisible();
  await expect(rail.getByRole("link", /^All/u)).toHaveAttribute(
    "aria-current",
    "page"
  );

  await rail.getByRole("link", /^Themes/u).click();
  await expect(browser).toHaveURL("/?kind=theme");
  await expect(rail.getByRole("link", /^Themes/u)).toHaveAttribute(
    "aria-current",
    "page"
  );
  await expect(feed.getByRole("link", "Quiet")).toBeVisible();
  await expect(
    feed.getByRole("link", "Usage rings in the sidebar")
  ).toBeHidden();

  await rail.getByRole("link", /^Layouts/u).click();
  await expect(browser).toHaveURL("/?kind=layout");
  await expect(
    feed.getByRole("link", "Summit workspace with five layouts")
  ).toBeVisible();
  await expect(feed.getByRole("link", "Quiet")).toBeHidden();

  await rail.getByRole("link", /^Components/u).click();
  await expect(browser).toHaveURL("/?kind=component");
  await expect(feed.getByRole("link", "Quiet")).toBeHidden();
  await expect(
    feed.getByRole("link", "Usage rings in the sidebar")
  ).toBeVisible();
  // A Layout sits in no component area, even the one it replaces.
  await expect(
    feed.getByRole("link", "Summit workspace with five layouts")
  ).toBeHidden();

  await rail.getByRole("link", /^All/u).click();
  await expect(browser).toHaveURL("/");
  await expect(feed.getByRole("link", "Quiet")).toBeVisible();
  await expect(
    feed.getByRole("link", "Usage rings in the sidebar")
  ).toBeVisible();
});

test("the rail's component areas narrow the feed", async ({
  app,
  screen,
  browser,
}) => {
  const elsewhere = createListing({ githubId: uniqueId("e2e-gh") });
  try {
    await app.open("/");
    const feed = screen.getByRole("region", "Themes and components");
    const rail = screen.getByRole("navigation", "Browse the catalog");

    await rail.getByRole("link", /^Sidebar/u).click();
    await expect(browser).toHaveURL("/?kind=component&area=sidebar");
    await expect(rail.getByRole("link", /^Sidebar/u)).toHaveAttribute(
      "aria-current",
      "page"
    );
    await expect(
      feed.getByRole("link", "Usage rings in the sidebar")
    ).toBeVisible();
    await expect(feed.getByRole("link", elsewhere.title)).toBeHidden();

    await rail.getByRole("link", /^Components/u).click();
    await expect(browser).toHaveURL("/?kind=component");
    await expect(feed.getByRole("link", elsewhere.title)).toBeVisible();

    // Areas only describe components: choosing Themes drops the area too.
    await rail.getByRole("link", /^Home and boards/u).click();
    await expect(browser).toHaveURL("/?kind=component&area=home");
    await rail.getByRole("link", /^Themes/u).click();
    await expect(browser).toHaveURL("/?kind=theme");
  } finally {
    deleteListing(elsewhere.slug);
  }
});

test("on a phone, the kind tabs and area chips filter the feed", async ({
  app,
  screen,
  browser,
}) => {
  const elsewhere = createListing({ githubId: uniqueId("e2e-gh") });
  try {
    await browser.setViewport(PHONE);
    await app.open("/");
    const areas = screen.getByRole("group", "Component area");
    await expect(areas).toBeHidden();

    await screen.getByRole("tab", /^Components/u).tap();
    await expect(browser).toHaveURL("/?kind=component");
    await expect(screen.getByRole("tab", /^Components/u)).toBeSelected();
    await expect(areas).toBeVisible();
    await expect(areas.getByRole("button", /^Any area/u)).toHaveAttribute(
      "aria-pressed",
      "true"
    );

    await areas.getByRole("button", /^Sidebar/u).tap();
    await expect(browser).toHaveURL("/?kind=component&area=sidebar");
    const feed = screen.getByRole("region", "Themes and components");
    await expect(
      feed.getByRole("link", "Usage rings in the sidebar")
    ).toBeVisible();
    await expect(feed.getByRole("link", elsewhere.title)).toBeHidden();

    await areas.getByRole("button", /^Any area/u).tap();
    await expect(browser).toHaveURL("/?kind=component");
    await expect(feed.getByRole("link", elsewhere.title)).toBeVisible();

    // Areas only describe components: leaving the tab drops the area too.
    await areas.getByRole("button", /^Home and boards/u).tap();
    await expect(browser).toHaveURL("/?kind=component&area=home");
    await screen.getByRole("tab", /^Themes/u).tap();
    await expect(browser).toHaveURL("/?kind=theme");
    await expect(areas).toBeHidden();
  } finally {
    deleteListing(elsewhere.slug);
  }
});

// Later than any release the local database knows, so no catalog listing is filed under them.
const listOnFutureVersions = () => {
  const githubId = uniqueId("e2e-gh");
  const onRelease = createListing({
    githubId,
    builtFor: "98.0.0",
    brokenOn: "99.0.0",
    coverIsCurrent: true,
  });
  const onNightly = createListing({
    githubId,
    builtFor: "99.1.0-nightly.20261231.1",
    coverIsCurrent: true,
  });
  // Its cover shows an older commit, so nothing says the one that installs works on 98.0.0.
  const unknown = createListing({ githubId, builtFor: "98.0.0" });
  return {
    onRelease,
    onNightly,
    unknown,
    remove: () => {
      for (const { slug } of [onRelease, onNightly, unknown]) {
        deleteListing(slug);
      }
    },
  };
};

test("the rail's versions keep the listings that work on one, within the chosen kind", async ({
  app,
  screen,
  browser,
}) => {
  const { onRelease, onNightly, unknown, remove } = listOnFutureVersions();
  try {
    await app.open("/?kind=component");
    const feed = screen.getByRole("region", "Themes and components");
    const rail = screen.getByRole("navigation", "Browse the catalog");
    await expect(feed.getByRole("link", unknown.title)).toBeVisible();

    await rail.getByRole("link", /^98\.0\.0/u).click();
    await expect(browser).toHaveURL("/?kind=component&version=98.0.0");
    await expect(rail.getByRole("link", /^98\.0\.0/u)).toHaveAttribute(
      "aria-current",
      "page"
    );
    await expect(feed.getByRole("link", onRelease.title)).toBeVisible();
    await expect(feed.getByRole("article")).toHaveCount(1);

    await rail.getByRole("link", /^99\.1\.0 nightly/u).click();
    await expect(browser).toHaveURL("/?kind=component&version=99.1.0-nightly");
    await expect(feed.getByRole("link", onNightly.title)).toBeVisible();
    await expect(feed.getByRole("article")).toHaveCount(1);

    // The kinds count what they return on that version.
    await rail.getByRole("link", /^Themes\s*0$/u).click();
    await expect(browser).toHaveURL("/?kind=theme&version=99.1.0-nightly");
    await expect(screen.getByText("Nothing matches")).toBeVisible();

    await rail.getByRole("link", /^Any version/u).click();
    await expect(browser).toHaveURL("/?kind=theme");
    await expect(feed.getByRole("link", "Quiet")).toBeVisible();
  } finally {
    remove();
  }
});

test("on a phone, the version menu filters the feed, and Any version clears it", async ({
  app,
  screen,
  browser,
}) => {
  const { onRelease, remove } = listOnFutureVersions();
  try {
    await browser.setViewport(PHONE);
    await app.open("/");
    await screen.getByRole("button", "Version").tap();
    await screen.getByRole("menuitemradio", /^98\.0\.0/u).tap();
    await expect(browser).toHaveURL("/?version=98.0.0");
    const feed = screen.getByRole("region", "Themes and components");
    await expect(feed.getByRole("link", onRelease.title)).toBeVisible();
    await expect(feed.getByRole("article")).toHaveCount(1);

    await screen.getByRole("button", "Works on T3 Code 98.0.0").tap();
    await screen.getByRole("menuitemradio", /^Any version/u).tap();
    await expect(browser).toHaveURL("/");
    await expect(feed.getByRole("link", "Quiet")).toBeVisible();
  } finally {
    remove();
  }
});

test("search filters the feed and drives ?q=", async ({
  app,
  screen,
  browser,
}) => {
  await app.open("/");
  const search = screen.getByRole("searchbox", "Search themes and components");
  const feed = screen.getByRole("region", "Themes and components");
  await expect(feed.getByRole("link", "Quiet")).toBeVisible();

  await search.fill("usage rings");
  await expect(browser).toHaveURL("/?q=usage+rings");
  await expect(
    feed.getByRole("link", "Usage rings in the sidebar")
  ).toBeVisible();
  await expect(feed.getByRole("link", /^/u)).toHaveCount(1);

  // The author's handle is searchable too.
  await search.fill("HiteshRohira");
  await expect(browser).toHaveURL("/?q=HiteshRohira");
  await expect(feed.getByRole("link", "Quiet")).toBeVisible();
  await expect(
    feed.getByRole("link", "Usage rings in the sidebar")
  ).toBeHidden();
});

test("a shared ?q= link fills the search field", async ({ app, screen }) => {
  await app.open("/?q=juliobsz");
  await expect(
    screen.getByRole("searchbox", "Search themes and components")
  ).toHaveValue("juliobsz");
  const feed = screen.getByRole("region", "Themes and components");
  await expect(
    feed.getByRole("link", "Usage rings in the sidebar")
  ).toBeVisible();
  await expect(feed.getByRole("link", "Quiet")).toBeHidden();
});

test("the / hotkey focuses the search field", async ({
  app,
  screen,
  browser,
}) => {
  await app.open("/");
  const search = screen.getByRole("searchbox", "Search themes and components");
  await expect(search).toBeVisible();
  await expect(search).not.toBeFocused();

  // Retried: the key only works once the page has hydrated.
  await expect(async () => {
    await browser.evaluate(() => {
      (document.activeElement as HTMLElement | null)?.blur();
      return null;
    });
    await browser.keyboard.press("/");
    await expect(search).toBeFocused({ timeout: 1000 });
  }).toPass({ timeout: 15_000 });
  // The slash opens the field; it isn't typed into it.
  await expect(search).toHaveValue("");
});

test("a search with no match shows the empty state, and Show everything resets it", async ({
  app,
  screen,
  browser,
}) => {
  await app.open("/?kind=theme");
  const search = screen.getByRole("searchbox", "Search themes and components");
  await search.fill("zzz-no-such-frontend");
  const empty = screen.getByText("No results for “zzz-no-such-frontend”");
  await expect(empty).toBeVisible();
  await expect(
    screen.getByRole("region", "Themes and components")
  ).toBeHidden();

  await screen.getByRole("button", "Show everything").tap();
  await expect(browser).toHaveURL("/");
  await expect(search).toHaveValue("");
  await expect(empty).toBeHidden();
  const feed = screen.getByRole("region", "Themes and components");
  await expect(feed.getByRole("link", "Quiet")).toBeVisible();
  await expect(
    feed.getByRole("link", "Usage rings in the sidebar")
  ).toBeVisible();
});

const cardTitles = (browser: { evaluate: <T>(run: () => T) => Promise<T> }) =>
  browser.evaluate(() =>
    [
      ...document.querySelectorAll(
        'section[aria-labelledby="catalog-heading"] article h3'
      ),
    ].map((title) => title.textContent)
  );

const firstCardTitle = async (browser: Parameters<typeof cardTitles>[0]) => {
  const [first] = await cardTitles(browser);
  return first;
};

test("Newest leads by date, and Popular ranks by installs over the last 30 days", async ({
  app,
  screen,
  browser,
}) => {
  const trending = createListing({ githubId: uniqueId("e2e-gh") });
  const faded = createListing({ githubId: uniqueId("e2e-gh") });
  try {
    recordInstalls(trending.slug, { daysAgo: 0, installs: 500 });
    recordInstalls(trending.slug, { daysAgo: 29, installs: 400 });
    recordInstalls(faded.slug, { daysAgo: 30, installs: 5000 });

    await app.open("/");
    const sort = screen.getByRole("tablist", "Sort by");
    await expect(sort.getByRole("tab", "Newest")).toHaveAttribute(
      "aria-selected",
      "true"
    );
    await expect.poll(() => firstCardTitle(browser)).not.toBe(trending.title);

    await sort.getByRole("tab", "Popular").click();
    await expect(browser).toHaveURL("/?sort=popular");
    await expect.poll(() => firstCardTitle(browser)).toBe(trending.title);
    const popular = await cardTitles(browser);
    // Installs older than 30 days don't count, so it falls behind every catalog listing.
    expect(popular.indexOf(faded.title)).toBeGreaterThanOrEqual(
      catalogListings().length
    );

    await sort.getByRole("tab", "Newest").click();
    await expect(browser).toHaveURL("/");
    await expect.poll(() => firstCardTitle(browser)).not.toBe(trending.title);
  } finally {
    deleteListing(trending.slug);
    deleteListing(faded.slug);
  }
});
