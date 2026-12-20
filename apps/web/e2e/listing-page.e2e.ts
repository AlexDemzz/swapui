import { expect } from "e2e";

import { test } from "./support/fixtures";

const OG_IMAGE_TAG =
  /<meta property="og:image" content="https:\/\/swapui\.com(?<ogPath>\/og\/quiet\.png\?v=[0-9a-f]+)"/u;

test("a listing page shows the title, cover, install command and security link", async ({
  app,
  screen,
  browser,
}) => {
  await app.open("/f/quiet");
  await expect(browser).toHaveTitle("Quiet — T3 Code Theme · swapUI");
  await expect(
    screen.getByRole("heading", "Quiet", { level: 1 })
  ).toBeVisible();
  await expect(screen.getByRole("link", "@HiteshRohira")).toHaveAttribute(
    "href",
    "https://github.com/HiteshRohira"
  );
  await expect(screen.getByRole("img", "Preview of Quiet")).toHaveAttribute(
    "src",
    "/generated/quiet.png"
  );
  await expect(screen.getByText("npx swapui add quiet")).toBeVisible();

  const security = screen.getByRole("link", /^Security/u);
  await expect(security).toHaveAttribute("href", "/security/quiet");
  await security.tap();
  await expect(browser).toHaveURL("/security/quiet");
  await expect(
    screen.getByRole("heading", "Quiet", { level: 1 })
  ).toBeVisible();
});

test("a listing page serves SEO, Open Graph, Twitter metadata and a dynamic OG image", async ({
  request,
}) => {
  const htmlResponse = await request.get("/f/quiet");
  expect(htmlResponse).toBeOK();
  const html = await htmlResponse.text();

  expect(html).toContain("<title>Quiet — T3 Code Theme · swapUI</title>");
  expect(html).toContain(
    '<meta property="og:title" content="Quiet — T3 Code Theme by @HiteshRohira"/>'
  );
  expect(html).toContain(
    '<meta name="twitter:title" content="Quiet — T3 Code Theme by @HiteshRohira"/>'
  );
  expect(html).toContain("Install with npx swapui add quiet.");
  expect(html).toContain(
    '<meta property="og:url" content="https://swapui.com/f/quiet"/>'
  );
  expect(html).toContain('<meta property="og:image:width" content="1200"/>');
  expect(html).toContain('<meta property="og:image:height" content="630"/>');
  expect(html).toContain(
    '<meta property="og:image:type" content="image/png"/>'
  );
  expect(html).toContain('"@type":"SoftwareApplication"');

  const ogPath = OG_IMAGE_TAG.exec(html)?.groups?.ogPath;
  expect(ogPath).toBeDefined();
  if (!ogPath) {
    return;
  }
  expect(html).toContain(
    `<meta name="twitter:image" content="https://swapui.com${ogPath}"/>`
  );

  const imageResponse = await request.get(ogPath);
  expect(imageResponse).toBeOK();
  expect(imageResponse.headers["content-type"]).toBe("image/png");
  expect(imageResponse.headers["cache-control"]).toBe(
    "public, max-age=31536000, immutable"
  );
  const bytes = await imageResponse.body();
  expect(bytes.byteLength).toBeGreaterThan(10_000);
  // PNG magic header
  expect([...bytes.subarray(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);

  const missingResponse = await request.get("/og/no-such-frontend.png");
  expect(missingResponse.status).toBe(404);
});

test("the feed card opens its listing page", async ({
  app,
  screen,
  browser,
}) => {
  await app.open("/");
  await screen
    .getByRole("region", "Themes and components")
    .getByRole("link", "Usage rings in the sidebar")
    .tap();
  await expect(browser).toHaveURL("/f/usage-rings");
  await expect(
    screen.getByRole("heading", "Usage rings in the sidebar", { level: 1 })
  ).toBeVisible();
  await expect(screen.getByText("npx swapui add usage-rings")).toBeVisible();
});
