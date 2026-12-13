import { expect } from "e2e";

import { test } from "./support/fixtures";

for (const path of ["/no-such-page", "/f/no-such-frontend", "/f/exact"]) {
  test(`${path} shows the not-found page`, async ({ app, screen, browser }) => {
    await app.open(path);
    await expect(screen.getByText("This page doesn't exist")).toBeVisible();
    await expect(
      screen.getByText("The link may be old, or the frontend was removed.")
    ).toBeVisible();

    await screen.getByRole("link", "Back to Explore").tap();
    await expect(browser).toHaveURL("/");
    await expect(
      screen.getByRole("region", "Themes and components")
    ).toBeVisible();
  });
}
