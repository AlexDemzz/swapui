import { expect } from "e2e";

import { listingRemovedAt, restoreListing } from "./support/db";
import { test } from "./support/fixtures";

test("the GitHub owner manages their listings from Submissions", async ({
  app,
  screen,
  browser,
  catalogOwner,
}) => {
  expect(catalogOwner.githubId).toBe("63107308");
  await app.open("/listings");
  await expect(browser).toHaveURL("/submissions?status=selected");
  await expect(
    screen.getByRole("heading", "Submissions", { level: 1 })
  ).toBeVisible();
  await expect(screen.getByRole("button", "Manage Quiet")).toBeVisible();
  await expect(screen.getByRole("button", "Manage Exact")).toBeVisible();

  await screen.getByRole("button", "Manage Quiet").tap();
  const dialog = screen.getByRole("dialog", "Quiet");
  await expect(dialog.getByLabel("Title")).toHaveValue("Quiet");
  await expect(dialog.getByRole("link", "View listing")).toHaveAttribute(
    "href",
    "/f/quiet"
  );
  await expect(dialog.getByRole("button", "Remove listing")).toBeVisible();
});

test("an owner edits a listing's title", async ({
  app,
  screen,
  browser,
  ownedListing,
}) => {
  const renamed = `${ownedListing.title} renamed`;
  await app.open("/submissions");
  await screen.getByRole("button", `Manage ${ownedListing.title}`).tap();
  const title = screen.getByLabel("Title");
  await expect(title).toHaveValue(ownedListing.title);
  const save = screen.getByRole("button", "Save changes");
  await expect(save).toBeDisabled();

  await title.fill("");
  await expect(screen.getByText("Give it a title.")).toBeVisible();
  await title.fill(renamed);
  await save.tap();
  await expect(screen.getByText("Listing updated")).toBeVisible();
  await expect(save).toBeDisabled();

  await screen.getByRole("link", "View listing").tap();
  await expect(browser).toHaveURL(`/f/${ownedListing.slug}`);
  await expect(
    screen.getByRole("heading", renamed, { level: 1 })
  ).toBeVisible();

  // Restore the title through the same form.
  await app.open("/submissions");
  await screen.getByRole("button", `Manage ${renamed}`).tap();
  await screen.getByLabel("Title").fill(ownedListing.title);
  await screen.getByRole("button", "Save changes").tap();
  await expect(screen.getByText("Listing updated")).toBeVisible();
  await app.open(`/f/${ownedListing.slug}`);
  await expect(
    screen.getByRole("heading", ownedListing.title, { level: 1 })
  ).toBeVisible();
});

test("an owner removes a listing and it leaves the catalog", async ({
  app,
  screen,
  browser,
  request,
  ownedListing,
}) => {
  const { slug, title } = ownedListing;
  expect(await request.get(`/api/install/${slug}`)).toBeOK();
  await app.open("/");
  await expect(screen.getByRole("link", title)).toBeVisible();

  await app.open("/submissions");
  await screen.getByRole("button", `Manage ${title}`).tap();
  await screen.getByRole("button", "Remove listing").tap();
  const confirm = screen.getByRole("dialog", `Remove ${title}?`);
  await expect(confirm).toContainText(`npx swapui use ${slug}`);
  await confirm.getByRole("button", "Remove listing").tap();
  await expect(screen.getByText(`${title} is no longer listed`)).toBeVisible();
  await expect(screen.getByRole("link", "View listing")).toHaveCount(0);
  await browser.keyboard.press("Escape");
  await screen.getByRole("tab", "Removed").tap();
  await expect(screen.getByRole("button", `Manage ${title}`)).toContainText(
    "Removed"
  );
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
  await expect(screen.getByRole("link", "Share your frontend")).toHaveAttribute(
    "href",
    "/submit"
  );
  await expect(screen.getByRole("button", "Link GitHub")).toHaveCount(0);
});
