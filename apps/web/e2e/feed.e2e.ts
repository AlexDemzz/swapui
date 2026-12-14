import { expect } from "e2e";

import { catalogListings } from "./support/db";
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
            'section[aria-label="Themes and components"] img[alt^="Preview of"]'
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

test("the kind tabs filter the feed and drive ?kind=", async ({
  app,
  screen,
  browser,
}) => {
  await app.open("/");
  const feed = screen.getByRole("region", "Themes and components");
  await expect(feed.getByRole("link", "Quiet")).toBeVisible();

  await screen.getByRole("tab", /^Themes/u).tap();
  await expect(browser).toHaveURL("/?kind=theme");
  await expect(screen.getByRole("tab", /^Themes/u)).toBeSelected();
  await expect(feed.getByRole("link", "Quiet")).toBeVisible();
  await expect(
    feed.getByRole("link", "Recent models in the picker")
  ).toBeHidden();
  await expect(feed.getByText("Component", { exact: true })).toHaveCount(0);

  await screen.getByRole("tab", /^Components/u).tap();
  await expect(browser).toHaveURL("/?kind=component");
  await expect(feed.getByRole("link", "Quiet")).toBeHidden();
  await expect(
    feed.getByRole("link", "Recent models in the picker")
  ).toBeVisible();
  await expect(feed.getByText("Theme", { exact: true })).toHaveCount(0);

  await screen.getByRole("tab", /^All/u).tap();
  await expect(browser).toHaveURL("/");
  await expect(feed.getByRole("link", "Quiet")).toBeVisible();
  await expect(
    feed.getByRole("link", "Recent models in the picker")
  ).toBeVisible();
});

test("the area chips under Components narrow the feed", async ({
  app,
  screen,
  browser,
}) => {
  await app.open("/");
  const areas = screen.getByRole("group", "Component area");
  await expect(areas).toBeHidden();

  await screen.getByRole("tab", /^Components/u).tap();
  await expect(areas).toBeVisible();
  await expect(areas.getByRole("button", "Any area")).toHaveAttribute(
    "aria-pressed",
    "true"
  );

  await areas.getByRole("button", /^Model picker/u).tap();
  await expect(browser).toHaveURL("/?kind=component&area=model-picker");
  const feed = screen.getByRole("region", "Themes and components");
  await expect(
    feed.getByRole("link", "Recent models in the picker")
  ).toBeVisible();
  await expect(
    feed.getByRole("link", "Speed and cache rate per thread")
  ).toBeHidden();

  await areas.getByRole("button", "Any area").tap();
  await expect(browser).toHaveURL("/?kind=component");
  await expect(
    feed.getByRole("link", "Speed and cache rate per thread")
  ).toBeVisible();

  // Areas only describe components: leaving the tab drops the area too.
  await areas.getByRole("button", /^Thread details/u).tap();
  await expect(browser).toHaveURL("/?kind=component&area=thread-details");
  await screen.getByRole("tab", /^Themes/u).tap();
  await expect(browser).toHaveURL("/?kind=theme");
  await expect(areas).toBeHidden();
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

  await search.fill("speed and cache");
  await expect(browser).toHaveURL("/?q=speed+and+cache");
  await expect(
    feed.getByRole("link", "Speed and cache rate per thread")
  ).toBeVisible();
  await expect(feed.getByRole("link", /^/u)).toHaveCount(1);

  // The author's handle is searchable too.
  await search.fill("HiteshRohira");
  await expect(browser).toHaveURL("/?q=HiteshRohira");
  await expect(feed.getByRole("link", "Quiet")).toBeVisible();
  await expect(
    feed.getByRole("link", "Recent models in the picker")
  ).toBeHidden();
});

test("a shared ?q= link fills the search field", async ({ app, screen }) => {
  await app.open("/?q=recent");
  await expect(
    screen.getByRole("searchbox", "Search themes and components")
  ).toHaveValue("recent");
  const feed = screen.getByRole("region", "Themes and components");
  await expect(
    feed.getByRole("link", "Recent models in the picker")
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
    feed.getByRole("link", "Recent models in the picker")
  ).toBeVisible();
});
