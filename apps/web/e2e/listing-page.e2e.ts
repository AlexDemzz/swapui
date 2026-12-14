import { expect } from "e2e";

import { test } from "./support/fixtures";

test("a listing page shows the title, cover, install command and security link", async ({
  app,
  screen,
  browser,
}) => {
  await app.open("/f/quiet");
  await expect(browser).toHaveTitle("Quiet by @HiteshRohira · swapUI");
  await expect(
    screen.getByRole("heading", "Quiet", { level: 1 })
  ).toBeVisible();
  await expect(screen.getByRole("link", "@HiteshRohira")).toHaveAttribute(
    "href",
    "https://github.com/HiteshRohira"
  );
  await expect(screen.getByRole("img", "Preview of Quiet")).toHaveAttribute(
    "src",
    "/generated/quiet.png"
  );
  await expect(screen.getByText("npx swapui use quiet")).toBeVisible();

  const security = screen.getByRole("link", /^Security/u);
  await expect(security).toHaveAttribute("href", "/security/quiet");
  await security.tap();
  await expect(browser).toHaveURL("/security/quiet");
  await expect(
    screen.getByRole("heading", "Quiet", { level: 1 })
  ).toBeVisible();
});

test("the feed card opens its listing page", async ({
  app,
  screen,
  browser,
}) => {
  await app.open("/");
  await screen
    .getByRole("region", "Themes and components")
    .getByRole("link", "Recent models in the picker")
    .tap();
  await expect(browser).toHaveURL("/f/recent-models");
  await expect(
    screen.getByRole("heading", "Recent models in the picker", { level: 1 })
  ).toBeVisible();
  await expect(screen.getByText("npx swapui use recent-models")).toBeVisible();
});
