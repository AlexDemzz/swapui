import { expect } from "e2e";

import {
  captureToken,
  deleteSubmission,
  listingRemovedAt,
  restoreListing,
  startRunningCapture,
} from "./support/db";
import { test } from "./support/fixtures";

test("the GitHub owner's listings link to their pages, which they can edit", async ({
  app,
  screen,
  browser,
  catalogOwner,
}) => {
  const row = (title: string) =>
    browser.locator('[data-slot="item"]').filter({ hasText: title });
  expect(catalogOwner.githubId).toBe("63107308");
  await app.open("/listings");
  await expect(browser).toHaveURL("/submissions?status=selected");
  await expect(
    screen.getByRole("heading", "Submissions", { level: 1 })
  ).toBeVisible();
  await expect(row("Exact")).toHaveAttribute("href", "/f/exact");
  await expect(row("Quiet")).toHaveAttribute("href", "/f/quiet");

  await row("Quiet").tap();
  await expect(browser).toHaveURL("/f/quiet");
  await screen.getByRole("button", "Edit").tap();
  const dialog = screen.getByRole("dialog", "Edit details");
  await expect(dialog.getByLabel("Title")).toHaveValue("Quiet");
  await expect(dialog.getByRole("button", "Remove listing")).toBeVisible();
});

test("an owner edits a listing's title from its page", async ({
  app,
  screen,
  ownedListing,
}) => {
  const renamed = `${ownedListing.title} renamed`;
  await app.open(`/f/${ownedListing.slug}`);
  await screen.getByRole("button", "Edit").tap();
  const title = screen.getByLabel("Title");
  await expect(title).toHaveValue(ownedListing.title);
  await expect(screen.getByLabel("Slug")).toHaveValue(ownedListing.slug);
  const save = screen.getByRole("button", "Save changes");
  await expect(save).toBeDisabled();

  await title.fill("");
  await expect(screen.getByText("Give it a title.")).toBeVisible();
  await title.fill(renamed);
  await save.tap();
  await expect(screen.getByText("Listing updated")).toBeVisible();
  await expect(
    screen.getByRole("heading", renamed, { level: 1 })
  ).toBeVisible();

  // Restore the title through the same dialog.
  await screen.getByRole("button", "Edit").tap();
  await screen.getByLabel("Title").fill(ownedListing.title);
  await screen.getByRole("button", "Save changes").tap();
  await expect(
    screen.getByRole("heading", ownedListing.title, { level: 1 })
  ).toBeVisible();
});

test("an owner follows an update of their listing, and can refresh it again once it fails", async ({
  app,
  screen,
  request,
  ownedListing,
}) => {
  const { slug, title, user } = ownedListing;
  const id = startRunningCapture(user, title, slug);
  try {
    await app.open(`/f/${slug}`);
    await expect(
      screen.getByText("Updating from the latest commit", { exact: false })
    ).toBeVisible();
    const refresh = screen.getByRole("button", "Refresh");
    await expect(refresh).toBeDisabled();

    const reported = await request.post(`/api/capture/${id}`, {
      headers: { authorization: `Bearer ${captureToken()}` },
      json: { error: "nothing visible changed in any demo scene" },
    });
    expect(reported).toBeOK();
    // The page polls every 10 seconds.
    await expect(
      screen.getByText("nothing visible changed", { exact: false })
    ).toBeVisible();
    await expect(refresh).toBeEnabled();
  } finally {
    deleteSubmission(id);
  }
});

test("an owner removes a listing and it leaves the catalog", async ({
  app,
  screen,
  browser,
  request,
  ownedListing,
}) => {
  const row = (title: string) =>
    browser.locator('[data-slot="item"]').filter({ hasText: title });
  const { slug, title } = ownedListing;
  expect(await request.get(`/api/install/${slug}`)).toBeOK();
  await app.open("/");
  await expect(screen.getByRole("link", title)).toBeVisible();

  await app.open(`/f/${slug}`);
  await screen.getByRole("button", "Edit").tap();
  await screen.getByRole("button", "Remove listing").tap();
  const confirm = screen.getByRole("dialog", `Remove ${title}?`);
  await expect(confirm).toContainText(`npx swapui add ${slug}`);
  await confirm.getByRole("button", "Remove listing").tap();
  await expect(screen.getByText(`${title} is no longer listed`)).toBeVisible();
  await expect(browser).toHaveURL("/submissions");
  await expect(
    screen.getByRole("heading", "Submissions", { level: 1 })
  ).toBeVisible();
  await expect(row(title)).toHaveCount(0);
  expect(listingRemovedAt(slug)).not.toBeNull();

  await app.open("/");
  await expect(
    screen.getByRole("region", "Themes and components")
  ).toBeVisible();
  await expect(screen.getByRole("link", title)).toHaveCount(0);

  const llmsWithout = await request.get("/llms.txt");
  expect(await llmsWithout.text()).not.toContain(`/f/${slug})`);

  const install = await request.get(`/api/install/${slug}`);
  expect(install.status).toBe(404);
  expect(await install.json()).toEqual({
    error: `Not in the catalog: ${slug}.`,
    missing: [slug],
  });

  await app.open(`/f/${slug}`);
  await expect(screen.getByText("This page doesn't exist")).toBeVisible();

  // Putting it back brings it back everywhere.
  restoreListing(slug);
  expect(await request.get(`/api/install/${slug}`)).toBeOK();
  const llmsWith = await request.get("/llms.txt");
  expect(await llmsWith.text()).toContain(`/f/${slug})`);
  await app.open("/");
  await expect(screen.getByRole("link", title)).toBeVisible();
});

test("someone signed in with X only is asked to link GitHub", async ({
  app,
  screen,
  xUser,
}) => {
  expect(xUser.githubId).toBeNull();
  await app.open("/submissions");
  await expect(screen.getByText("Link your GitHub account")).toBeVisible();
  await expect(screen.getByRole("button", "Link GitHub")).toBeEnabled();
  await expect(screen.getByRole("button", "Save changes")).toHaveCount(0);
});

test("a GitHub account with nothing sent sees the empty state", async ({
  app,
  screen,
  githubUser,
}) => {
  expect(githubUser.githubId).not.toBeNull();
  await app.open("/submissions");
  await expect(screen.getByText("No submissions yet")).toBeVisible();
  // The header has its own Submit link; this one is the empty state's.
  await expect(
    screen.getByRole("main").getByRole("link", "Submit")
  ).toHaveAttribute("href", "/submit");
  await expect(screen.getByRole("button", "Link GitHub")).toHaveCount(0);
});
