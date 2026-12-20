import { expect } from "e2e";

import { test } from "./support/fixtures";

// The build page renders its rail twice (desktop and phone); only one is shown at a time.
const visible = { visible: true } as const;

test("the builder adds and removes pieces and shows the command", async ({
  app,
  screen,
}) => {
  await app.open("/build");
  const command = screen.getByLabel("Install command", visible);
  await expect(command).toHaveValue("");
  await expect(command).toHaveAttribute(
    "placeholder",
    "Pick something to get the command"
  );
  await expect(
    screen.getByRole("button", "Copy command", visible)
  ).toBeDisabled();
  await expect(
    screen.getByRole("button", /^Preview of Stock T3 Code/u)
  ).toHaveAttribute("aria-pressed", "true");

  const quiet = screen.getByRole("button", /^Preview of Quiet/u);
  await expect(quiet).toHaveAttribute("aria-pressed", "false");
  await quiet.tap();
  await expect(quiet).toHaveAttribute("aria-pressed", "true");
  await expect(command).toHaveValue("npx swapui use quiet");
  await expect(
    screen.getByRole("button", "Copy command", visible)
  ).toBeEnabled();
  await expect(
    screen.getByRole("button", "Theme: Quiet", visible)
  ).toBeVisible();

  await screen.getByRole("button", "Sidebar: Stock", visible).tap();
  const rings = screen.getByRole(
    "button",
    /^Preview of Usage rings in the sidebar/u
  );
  await rings.tap();
  await expect(rings).toHaveAttribute("aria-pressed", "true");
  await expect(command).toHaveValue("npx swapui use quiet+usage-rings");
  await expect(
    screen.getByRole("button", "Sidebar: Usage rings in the sidebar", visible)
  ).toBeVisible();

  await rings.tap();
  await expect(rings).toHaveAttribute("aria-pressed", "false");
  await expect(command).toHaveValue("npx swapui use quiet");

  await screen.getByRole("button", "Theme: Quiet", visible).tap();
  await quiet.tap();
  await expect(quiet).toHaveAttribute("aria-pressed", "false");
  await expect(command).toHaveValue("");
  await expect(
    screen.getByRole("button", "Copy command", visible)
  ).toBeDisabled();
});

test("a shared build link loads its pieces", async ({
  app,
  screen,
  browser,
}) => {
  await app.open("/build/quiet+usage-rings");
  await expect(browser).toHaveURL("/build");
  await expect(screen.getByLabel("Install command", visible)).toHaveValue(
    "npx swapui use quiet+usage-rings"
  );
  await expect(
    screen.getByRole("button", "Theme: Quiet", visible)
  ).toBeVisible();
  await expect(
    screen.getByRole("button", "Sidebar: Usage rings in the sidebar", visible)
  ).toBeVisible();
  await expect(
    screen.getByRole("button", /^Preview of Quiet/u)
  ).toHaveAttribute("aria-pressed", "true");
});

test("a shared build link skips slugs that aren't in the catalog", async ({
  app,
  screen,
}) => {
  await app.open("/build/usage-rings+no-such-listing");
  await expect(screen.getByLabel("Install command", visible)).toHaveValue(
    "npx swapui use usage-rings"
  );
  await expect(
    screen.getByRole("button", "Theme: Stock T3 Code", visible)
  ).toBeVisible();
});
