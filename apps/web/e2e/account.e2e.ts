import { expect } from "e2e";

import { seedSubmissions, submissionCount } from "./support/db";
import { test } from "./support/fixtures";

test("a user with two logins unlinks one and keeps the other", async ({
  app,
  screen,
  githubAndXUser,
}) => {
  expect(githubAndXUser.githubId).not.toBeNull();
  await app.open("/account");
  await expect(
    screen.getByRole("heading", "Account", { level: 1 })
  ).toBeVisible();

  await screen.getByRole("button", "Unlink X").tap();
  await expect(screen.getByText("X unlinked")).toBeVisible();
  await expect(screen.getByRole("button", "Link X")).toBeVisible();
  await expect(
    screen.getByRole("listitem", /^GitHub/u).getByText("Your only login")
  ).toBeVisible();
  await expect(screen.getByRole("button", /^Unlink/u)).toHaveCount(0);
});

test("a user deletes their account and their submissions go with it", async ({
  app,
  screen,
  browser,
  githubUser,
}) => {
  seedSubmissions(githubUser.id);
  await app.open("/account");
  await screen.getByRole("button", "Delete account").tap();
  const dialog = screen.getByRole("dialog", "Delete your account?");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", "Delete account").tap();

  await expect(browser).toHaveURL("/");
  await expect(screen.getByText("Your account is deleted")).toBeVisible();
  await expect(screen.getByRole("button", "Account")).toHaveCount(0);
  // A query of the deleted user refetched without a session would show an error toast.
  await expect(screen.getByRole("button", "Retry")).toHaveCount(0);
  expect(submissionCount(githubUser.id)).toBe(0);

  await app.open("/account");
  await expect(browser).toHaveURL(
    `/login?redirect=${encodeURIComponent("/account")}`
  );
});

test("an old session logs in again before unlinking or deleting", async ({
  app,
  screen,
  staleGithubAndXUser,
}) => {
  expect(staleGithubAndXUser.githubId).not.toBeNull();
  await app.open("/account");

  await screen.getByRole("button", "Unlink X").tap();
  const row = screen.getByRole("listitem", /^X/u);
  await expect(
    row.getByText(/^You logged in more than a day ago\./u)
  ).toBeVisible();
  await expect(
    row.getByRole("button", "Log in again with GitHub")
  ).toBeEnabled();

  await screen.getByRole("button", "Delete account").tap();
  const dialog = screen.getByRole("dialog", "Delete your account?");
  await dialog.getByRole("button", "Delete account").tap();
  await expect(
    dialog.getByRole("button", "Log in again with GitHub")
  ).toBeEnabled();
  await expect(dialog.getByRole("button", "Delete account")).toHaveCount(0);
});
