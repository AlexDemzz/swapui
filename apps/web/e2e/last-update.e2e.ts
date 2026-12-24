import { expect } from "e2e";

import { createListing, deleteListing, uniqueId } from "./support/db";
import { test } from "./support/fixtures";

// The last minute of the day in UTC: a browser's own time zone would show another date.
const COMMITTED_AT = new Date("2025-12-20T23:59:00Z");
const LAST_UPDATE = "Last update Dec 20, 2025";

test("cards date the source's last commit, and leave it out while unknown", async ({
  app,
  screen,
}) => {
  const fixture = {
    githubId: uniqueId("e2e-gh"),
    changedFiles: ["apps/web/src/main.tsx"],
  };
  const dated = createListing({ ...fixture, committedAt: COMMITTED_AT });
  const undated = createListing(fixture);
  try {
    await app.open("/?kind=component&area=home");
    const cardOf = (title: string) =>
      screen
        .getByRole("article")
        .filter({ has: screen.getByRole("link", title) });
    await expect(cardOf(dated.title)).toContainText(LAST_UPDATE);
    await expect(cardOf(undated.title)).toBeVisible();
    await expect(cardOf(undated.title)).not.toContainText("Last update");

    await app.open("/build?step=home");
    const optionOf = (title: string) =>
      screen.getByRole("button", new RegExp(`^Preview of ${title}`, "u"));
    await expect(optionOf(dated.title)).toContainText(LAST_UPDATE);
    await expect(optionOf(undated.title)).toBeVisible();
    await expect(optionOf(undated.title)).not.toContainText("Last update");

    await app.open(`/f/${dated.slug}`);
    await expect(screen.getByText("Dec 20, 2025")).toBeVisible();
  } finally {
    deleteListing(dated.slug);
    deleteListing(undated.slug);
  }
});
