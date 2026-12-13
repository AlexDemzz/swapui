import { expect } from "e2e";

import { submissionCount } from "./support/db";
import { test } from "./support/fixtures";

const NOT_GITHUB =
  "Only GitHub links work: a repository, a branch, a folder or a .patch file.";
const NOT_A_FRONTEND = /^This link doesn't hold a T3 Code frontend\./u;

test("a signed-out visitor is asked to sign in before submitting", async ({
  app,
  screen,
  browser,
}) => {
  await app.open("/submit");
  await expect(
    screen.getByRole("heading", "Share your frontend", { level: 1 })
  ).toBeVisible();
  await expect(screen.getByRole("button", "Continue")).toBeHidden();
  await screen.getByRole("link", "Sign in to continue").tap();
  await expect(browser).toHaveURL("/login?redirect=%2Fsubmit");
});

test("submit refuses a link that isn't on GitHub", async ({
  app,
  screen,
  browser,
  githubUser,
}) => {
  await app.open("/submit");
  await expect(screen.getByText("3 of 3 review slots free")).toBeVisible();
  const link = screen.getByLabel("GitHub link");
  await link.fill("https://gitlab.com/someone/t3code/-/tree/my-frontend");
  await expect(screen.getByText(NOT_GITHUB)).toBeVisible();
  await expect(link).toHaveAttribute("aria-invalid", "true");

  await screen.getByRole("button", "Continue").tap();
  await expect(screen.getByText(NOT_GITHUB)).toBeVisible();
  await expect(browser).toHaveURL("/submit");
  expect(submissionCount(githubUser.id)).toBe(0);
});

test("submit refuses a GitHub repository that isn't a T3 Code frontend", async ({
  app,
  screen,
  browser,
  githubUser,
}) => {
  await app.open("/submit");
  const link = screen.getByLabel("GitHub link");
  await link.fill("https://github.com/sindresorhus/is");
  await expect(link).not.toHaveAttribute("aria-invalid", "true");

  await screen.getByRole("button", "Continue").tap();
  // The server checks the repository on GitHub before it accepts anything.
  await expect(screen.getByText(NOT_A_FRONTEND)).toBeVisible({
    timeout: 30_000,
  });
  await expect(link).toHaveAttribute("aria-invalid", "true");
  await expect(browser).toHaveURL("/submit");
  await expect(screen.getByRole("button", "Continue")).toBeEnabled();
  expect(submissionCount(githubUser.id)).toBe(0);
});
