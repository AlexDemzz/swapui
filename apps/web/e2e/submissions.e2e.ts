import { expect } from "e2e";

import { seedSubmissions, uniqueId } from "./support/db";
import { test } from "./support/fixtures";

test("the submissions list shows each state", async ({
  app,
  screen,
  browser,
  githubUser,
}) => {
  const seeded = seedSubmissions(githubUser.id);
  await app.open("/submissions");
  await expect(
    screen.getByRole("heading", "Submissions", { level: 1 })
  ).toBeVisible();

  const row = (title: string) =>
    browser.locator('[data-slot="item"]').filter({ hasText: title });
  await expect(browser.locator('[data-slot="item"]')).toHaveCount(3);
  await expect(row(seeded.queued.title)).toContainText(
    "Waiting for a preview slot"
  );
  await expect(row(seeded.published.title)).toContainText("Listed");
  await expect(row(seeded.failed.title)).toContainText("Preview failed");
  await Promise.all(
    Object.values(seeded).map((item) =>
      expect(row(item.title)).toContainText("e2e-bot/t3code")
    )
  );

  // The status tabs filter the list.
  await screen.getByRole("tab", "Listed").tap();
  await expect(browser).toHaveURL("/submissions?status=selected");
  await expect(browser.locator('[data-slot="item"]')).toHaveCount(1);
  await expect(row(seeded.published.title)).toBeVisible();

  await screen.getByRole("tab", "In progress").tap();
  await expect(row(seeded.queued.title)).toBeVisible();
  await expect(row(seeded.failed.title)).toBeHidden();

  await row(seeded.queued.title).tap();
  await expect(browser).toHaveURL(
    `/submissions/${seeded.queued.id}?status=in-review`
  );
  await expect(
    screen.getByRole("heading", seeded.queued.title, { level: 1 })
  ).toBeVisible();
});

test("a queued submission says it waits for a preview slot", async ({
  app,
  screen,
  githubUser,
}) => {
  const { queued } = seedSubmissions(githubUser.id);
  await app.open(`/submissions/${queued.id}`);
  await expect(
    screen.getByRole("heading", queued.title, { level: 1 })
  ).toBeVisible();
  const page = screen.getByRole("main");
  await expect(page).toContainText("Waiting for a preview slot");
  await expect(page).toContainText(
    "Waiting for a preview slot. It starts as soon as one frees up."
  );
  await expect(page).toContainText(
    "It goes live as soon as the preview is ready."
  );
  await expect(page.getByRole("link", "See your listing")).toHaveCount(0);
  await expect(page.getByRole("link", "Open on GitHub")).toHaveAttribute(
    "href",
    "https://github.com/e2e-bot/t3code/tree/my-frontend"
  );
});

test("a published submission links to its listing", async ({
  app,
  screen,
  browser,
  githubUser,
}) => {
  const { published } = seedSubmissions(githubUser.id);
  await app.open(`/submissions/${published.id}`);
  await expect(
    screen.getByRole("heading", published.title, { level: 1 })
  ).toBeVisible();
  const page = screen.getByRole("main");
  await expect(page).toContainText("Listed");
  await expect(page).toContainText("It's live.");
  await expect(
    page.getByRole("img", `Preview of ${published.title}`)
  ).toHaveAttribute("src", "/generated/quiet.png");

  await expect(page.getByRole("button", "Edit")).toHaveCount(0);
  const listing = page.getByRole("link", "See your listing");
  await expect(listing).toHaveAttribute("href", "/f/quiet");
  await listing.tap();
  await expect(browser).toHaveURL("/f/quiet");
  await expect(
    screen.getByRole("heading", "Quiet", { level: 1 })
  ).toBeVisible();
});

test("a failed submission shows the reviewer's note", async ({
  app,
  screen,
  githubUser,
}) => {
  const { failed } = seedSubmissions(githubUser.id);
  await app.open(`/submissions/${failed.id}`);
  await expect(
    screen.getByRole("heading", failed.title, { level: 1 })
  ).toBeVisible();
  const page = screen.getByRole("main");
  await expect(page).toContainText("Preview failed");
  await expect(page).toContainText(
    "The build failed: apps/web didn't compile (e2e note)."
  );
  await expect(page).toContainText(
    "Fix what stopped the preview, then submit it again."
  );
  await expect(page.getByRole("link", "See your listing")).toHaveCount(0);
});

test("a new account has no submissions", async ({ app, screen, xUser }) => {
  expect(xUser.githubId).toBeNull();
  await app.open("/submissions");
  await expect(screen.getByText("No submissions yet")).toBeVisible();
  await expect(screen.getByRole("link", "Submit frontend")).toHaveAttribute(
    "href",
    "/submit"
  );
});

test("an unknown submission shows the not-found page", async ({
  app,
  screen,
  githubUser,
}) => {
  await app.open(`/submissions/no-such-submission-${githubUser.id}`);
  await expect(screen.getByText("This page doesn't exist")).toBeVisible();
});

test("the author edits a submission's details, slug included, before it's listed", async ({
  app,
  screen,
  githubUser,
}) => {
  const { queued } = seedSubmissions(githubUser.id);
  await app.open(`/submissions/${queued.id}`);
  await expect(
    screen.getByRole("heading", queued.title, { level: 1 })
  ).toBeVisible();

  await screen.getByRole("button", "Edit").tap();
  const dialog = screen.getByRole("dialog", "Edit details");
  const save = dialog.getByRole("button", "Save changes");
  await expect(save).toBeDisabled();
  // Sent before slugs, it saves without one and gets it from its title when listed.
  await expect(dialog.getByLabel("Slug")).toHaveValue("");
  await dialog.getByLabel("Title").fill("Renamed frontend");
  await dialog.getByLabel("Description").fill("Says what it changes.");
  await save.tap();

  await expect(screen.getByText("Details saved")).toBeVisible();
  await expect(dialog).toBeHidden();
  const page = screen.getByRole("main");
  await expect(
    page.getByRole("heading", "Renamed frontend", { level: 1 })
  ).toBeVisible();
  await expect(page).toContainText("Says what it changes.");

  await screen.getByRole("button", "Edit").tap();
  const slug = dialog.getByLabel("Slug");
  await slug.fill("Not A Slug");
  await save.tap();
  await expect(slug).toHaveAttribute("aria-invalid", "true");
  const chosen = uniqueId("renamed");
  await slug.fill(chosen);
  await save.tap();
  await expect(dialog).toBeHidden();

  // Once it has a slug, it can't go back to none.
  await screen.getByRole("button", "Edit").tap();
  await expect(slug).toHaveValue(chosen);
  await slug.fill("");
  await save.tap();
  await expect(
    dialog.getByText("Give it a slug: it's the name people install it by.")
  ).toBeVisible();
});
