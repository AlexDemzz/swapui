import { expect } from "e2e";

import { test } from "./support/fixtures";

test("the login page offers GitHub and X only", async ({
  app,
  screen,
  browser,
}) => {
  await app.open("/login");
  await expect(browser).toHaveTitle("Log in · swapUI");
  await expect(
    screen.getByRole("heading", "Log in to swapUI", { level: 1 })
  ).toBeVisible();

  const main = screen.getByRole("main");
  await expect(main.getByRole("button", "Continue with GitHub")).toBeEnabled();
  await expect(main.getByRole("button", "Continue with X")).toBeEnabled();
  await expect(main.getByRole("button", /^/u)).toHaveCount(2);
  await expect(main.getByRole("textbox")).toHaveCount(0);
  await expect(main.getByLabel(/email|password/iu)).toHaveCount(0);
});

for (const path of [
  "/account",
  "/listings",
  "/submissions",
  "/submissions/some-id",
]) {
  test(`${path} sends a signed-out visitor to log in`, async ({
    app,
    screen,
    browser,
  }) => {
    await app.open(path);
    await expect(browser).toHaveURL(
      `/login?redirect=${encodeURIComponent(path)}`
    );
    await expect(
      screen.getByRole("button", "Continue with GitHub")
    ).toBeVisible();
  });
}

test("a signed-in visitor reaches a protected page", async ({
  app,
  screen,
  browser,
  githubUser,
}) => {
  expect(githubUser.githubId).not.toBeNull();
  await app.open("/submissions");
  await expect(browser).toHaveURL("/submissions");
  await expect(
    screen.getByRole("heading", "Submissions", { level: 1 })
  ).toBeVisible();
  await expect(screen.getByRole("button", "Account")).toBeVisible();
});
