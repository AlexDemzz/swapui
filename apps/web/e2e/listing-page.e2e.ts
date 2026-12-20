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
  await expect(screen.getByText("npx swapui add quiet")).toBeVisible();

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
    .getByRole("link", "Usage rings in the sidebar")
    .tap();
  await expect(browser).toHaveURL("/f/usage-rings");
  await expect(
    screen.getByRole("heading", "Usage rings in the sidebar", { level: 1 })
  ).toBeVisible();
  await expect(screen.getByText("npx swapui add usage-rings")).toBeVisible();
});
