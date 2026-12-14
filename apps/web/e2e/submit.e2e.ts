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
    screen.getByRole("heading", "Submit your frontend", { level: 1 })
  ).toBeVisible();
  await expect(screen.getByRole("button", "Share frontend")).toBeHidden();
  await screen.getByRole("link", "Log in to continue").tap();
  await expect(browser).toHaveURL("/login?redirect=%2Fsubmit");
});

test("submit refuses a link that isn't on GitHub", async ({
  app,
  screen,
  browser,
  githubUser,
}) => {
  await app.open("/submit");
  const link = screen.getByLabel("GitHub link");
  await link.fill("https://gitlab.com/someone/t3code/-/tree/my-frontend");
  await expect(screen.getByText(NOT_GITHUB)).toBeVisible();
  await expect(link).toHaveAttribute("aria-invalid", "true");

  await screen.getByRole("button", "Check link").tap();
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

  await screen.getByRole("button", "Check link").tap();
  // The server checks the repository on GitHub before it accepts anything.
  await expect(screen.getByText(NOT_A_FRONTEND)).toBeVisible({
    timeout: 30_000,
  });
  await expect(link).toHaveAttribute("aria-invalid", "true");
  await expect(browser).toHaveURL("/submit");
  await expect(screen.getByRole("button", "Check link")).toBeEnabled();
  expect(submissionCount(githubUser.id)).toBe(0);
});

test("submit fills in the title and description from the branch's frontend.json", async ({
  app,
  screen,
  githubUser,
}) => {
  await app.open("/submit");
  await expect(screen.getByLabel("Title")).toBeHidden();
  await screen
    .getByLabel("GitHub link")
    .fill("https://github.com/AlexDemzz/t3code/tree/orca-model-picker");
  await screen.getByRole("button", "Check link").tap();

  // The details show once GitHub has been read, filled in and editable.
  const title = screen.getByLabel("Title");
  await expect(title).toHaveValue("Orca model picker", { timeout: 30_000 });
  await expect(title).toBeFocused();
  await expect(screen.getByLabel("Description")).toHaveValue(
    /^The composer's model picker laid out like Orca's/u
  );
  await title.fill("Orca picker");

  // Back on the link and on again, unchanged, the details keep what was typed.
  await screen.getByRole("button", "Back").tap();
  await expect(screen.getByLabel("GitHub link")).toBeFocused();
  await expect(title).toBeHidden();
  await screen.getByRole("button", "Check link").tap();
  await expect(screen.getByLabel("Title")).toHaveValue("Orca picker");
  expect(submissionCount(githubUser.id)).toBe(0);
});

test("submit asks for a title and a description when the branch has no frontend.json", async ({
  app,
  screen,
  browser,
  githubUser,
}) => {
  await app.open("/submit");
  await screen
    .getByLabel("GitHub link")
    .fill("https://github.com/AlexDemzz/t3code/tree/swapui-e2e-sidebar");
  await screen.getByRole("button", "Check link").tap();

  const title = screen.getByLabel("Title");
  await expect(title).toHaveValue("", { timeout: 30_000 });
  await expect(screen.getByLabel("Description")).toHaveValue("");

  await screen.getByRole("button", "Share frontend").tap();
  await expect(title).toHaveAttribute("aria-invalid", "true");
  await expect(screen.getByText("Give it a title.")).toBeVisible();
  await expect(title).toBeFocused();

  await title.fill("Right-hand sidebar");
  await screen.getByRole("button", "Share frontend").tap();
  await expect(screen.getByLabel("Description")).toHaveAttribute(
    "aria-invalid",
    "true"
  );
  await expect(browser).toHaveURL("/submit");
  expect(submissionCount(githubUser.id)).toBe(0);
});
