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

  await screen.getByRole("button", "Model picker: Stock", visible).tap();
  const recent = screen.getByRole(
    "button",
    /^Preview of Recent models in the picker/u
  );
  await recent.tap();
  await expect(recent).toHaveAttribute("aria-pressed", "true");
  await expect(command).toHaveValue("npx swapui use quiet+recent-models");
  await expect(
    screen.getByRole(
      "button",
      "Model picker: Recent models in the picker",
      visible
    )
  ).toBeVisible();

  await recent.tap();
  await expect(recent).toHaveAttribute("aria-pressed", "false");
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
  await app.open("/build/quiet+recent-models");
  await expect(browser).toHaveURL("/build");
  await expect(screen.getByLabel("Install command", visible)).toHaveValue(
    "npx swapui use quiet+recent-models"
  );
  await expect(
    screen.getByRole("button", "Theme: Quiet", visible)
  ).toBeVisible();
  await expect(
    screen.getByRole(
      "button",
      "Model picker: Recent models in the picker",
      visible
    )
  ).toBeVisible();
  await expect(
    screen.getByRole("button", /^Preview of Quiet/u)
  ).toHaveAttribute("aria-pressed", "true");
});

test("a shared build link skips slugs that aren't in the catalog", async ({
  app,
  screen,
}) => {
  await app.open("/build/recent-models+no-such-listing");
  await expect(screen.getByLabel("Install command", visible)).toHaveValue(
    "npx swapui use recent-models"
  );
  await expect(
    screen.getByRole("button", "Theme: Stock T3 Code", visible)
  ).toBeVisible();
});

test("the builder picks one Layout and notes the areas it replaces", async ({
  app,
  screen,
}) => {
  await app.open("/build/quiet");
  const command = screen.getByLabel("Install command", visible);
  await expect(command).toHaveValue("npx swapui use quiet");

  await screen.getByRole("button", "Layout: Stock", visible).tap();
  const shell = screen.getByRole("button", /^Preview of Workspace shell/u);
  await shell.tap();
  await expect(shell).toHaveAttribute("aria-pressed", "true");
  await expect(command).toHaveValue("npx swapui use quiet+workspace-shell");

  await screen.getByRole("button", "Sidebar: Stock", visible).tap();
  await expect(
    screen.getByText(
      "Workspace shell with groups, tabs and Mission Control replaces the sidebar; picks here may not show."
    )
  ).toBeVisible();

  await screen
    .getByRole(
      "button",
      "Layout: Workspace shell with groups, tabs and Mission Control",
      visible
    )
    .tap();
  await screen.getByRole("button", /^Preview of Stock T3 Code/u).tap();
  await expect(command).toHaveValue("npx swapui use quiet");
});

test("a build saved before a listing changed kind puts each pick in its kind's slot", async ({
  app,
  screen,
  browser,
}) => {
  await app.open("/build");
  // Saved when workspace-shell was listed as a theme, before builds had a layout.
  await browser.evaluate(() => {
    localStorage.setItem(
      "swapui.build",
      JSON.stringify({
        base: "workspace-shell",
        add: ["recent-models", "quiet"],
      })
    );
    return null;
  });
  await app.open("/build");
  const command = screen.getByLabel("Install command", visible);
  await expect(command).toHaveValue(
    "npx swapui use quiet+workspace-shell+recent-models"
  );
  await expect(
    screen.getByRole("button", "Theme: Quiet", visible)
  ).toBeVisible();

  await screen
    .getByRole(
      "button",
      "Layout: Workspace shell with groups, tabs and Mission Control",
      visible
    )
    .tap();
  await screen.getByRole("button", /^Preview of Stock T3 Code/u).tap();
  await expect(command).toHaveValue("npx swapui use quiet+recent-models");
});
