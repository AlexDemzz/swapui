import { MAX_IN_REVIEW_PER_USER } from "@swapui/api/capture-limits";
import { expect } from "e2e";

import { seedQueuedSubmissions, submissionCount } from "./support/db";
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
  await expect(screen.getByRole("button", "Send")).toBeHidden();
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
  // Without a slug in frontend.json, it follows the title until it's edited.
  const slug = screen.getByLabel("Slug");
  await expect(slug).toHaveValue("orca-model-picker");
  await title.fill("Orca picker");
  await expect(slug).toHaveValue("orca-picker");
  await slug.fill("orca-picker-pro");
  await title.fill("Orca picker, again");
  await expect(slug).toHaveValue("orca-picker-pro");

  // Back on the link and on again, unchanged, the details keep what was typed.
  await screen.getByRole("button", "Back").tap();
  await expect(screen.getByLabel("GitHub link")).toBeFocused();
  await expect(title).toBeHidden();
  await screen.getByRole("button", "Check link").tap();
  await expect(screen.getByLabel("Title")).toHaveValue("Orca picker, again");
  await expect(screen.getByLabel("Slug")).toHaveValue("orca-picker-pro");
  expect(submissionCount(githubUser.id)).toBe(0);
});

test("submit asks for the details a branch without frontend.json lacks, and a free slug", async ({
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

  await screen.getByRole("button", "Send").tap();
  await expect(title).toHaveAttribute("aria-invalid", "true");
  await expect(screen.getByText("Give it a title.")).toBeVisible();
  await expect(title).toBeFocused();

  await title.fill("Right-hand sidebar");
  await screen.getByRole("button", "Send").tap();
  const description = screen.getByLabel("Description");
  await expect(description).toHaveAttribute("aria-invalid", "true");

  // quiet is a launch listing, so its slug is taken.
  await description.fill("Moves the thread sidebar to the right edge.");
  const slug = screen.getByLabel("Slug");
  await expect(slug).toHaveValue("right-hand-sidebar");
  await slug.fill("quiet");
  await screen.getByRole("button", "Send").tap();
  await expect(slug).toHaveAttribute("aria-invalid", "true");
  await expect(slug).toBeFocused();
  await expect(browser).toHaveURL("/submit");
  expect(submissionCount(githubUser.id)).toBe(0);
});

test("submit says where a new frontend would wait, and stops at the anti-spam ceiling", async ({
  app,
  screen,
  githubUser,
}) => {
  await app.open("/submit");
  await expect(
    screen.getByText(
      // Whether a slot is free depends on what else waits in the shared local database.
      /^Send it now and it(?: starts right away|'s #\d+ in line), ready in about \d+ (?:min|h)\.(?: People are served in turn\.)?$/u
    )
  ).toBeVisible();
  await expect(screen.getByRole("button", "Check link")).toBeEnabled();

  seedQueuedSubmissions(githubUser.id, MAX_IN_REVIEW_PER_USER);
  await app.open("/submit");
  await expect(
    screen.getByText(
      `You have ${MAX_IN_REVIEW_PER_USER} frontends waiting or in progress. Send another once one of them is ready.`
    )
  ).toBeVisible();
  await expect(screen.getByRole("button", "Check link")).toBeDisabled();
});
