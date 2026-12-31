import { expect } from "e2e";
import { z } from "zod";

import {
  REFRESH_USER_ID,
  captureToken,
  catalogListings,
  createListing,
  deleteListing,
  deleteSubmission,
  installCount,
  recordConflict,
  listingArea,
  listingCover,
  startRunningCapture,
  uniqueId,
} from "./support/db";
import { test } from "./support/fixtures";

const PlanItem = z.object({
  slug: z.string(),
  title: z.string(),
  kind: z.enum(["whole-ui", "layout", "component"]),
  area: z.string(),
  replaces: z.array(z.string()).nullable(),
  conflictsWith: z.array(z.string()),
  sourceUrl: z.string().url(),
  commit: z.string().regex(/^[0-9a-f]{40}$/u),
  testedOn: z.string().nullable(),
  lastBuiltOn: z.string().nullable(),
  patches: z.array(z.string().url().startsWith("https://")).min(1),
});
const InstallPlan = z.object({ plan: z.array(PlanItem) });
const ApiError = z.object({
  error: z.string(),
  missing: z.array(z.string()).optional(),
});

test("llms.txt lists the catalog and the CLI commands", async ({
  request,
  app,
  removedListing,
}) => {
  const response = await request.get("/llms.txt");
  expect(response).toBeOK();
  expect(response.headers["content-type"]).toBe("text/plain; charset=utf-8");
  const text = await response.text();

  expect(text).toMatch(/^# swapUI\n/u);
  for (const command of [
    "`npx swapui add <slug>`",
    "`npx swapui use <slug>+<slug>`",
    "`npx swapui remove <slug>`",
    "`npx swapui status`",
    "`npx swapui update`",
    "`npx swapui restore`",
  ]) {
    expect(text).toContain(command);
  }

  const listings = catalogListings();
  expect(listings.length).toBeGreaterThan(0);
  for (const listing of listings) {
    expect(text).toContain(
      `- [${listing.title}](${app.baseUrl}/f/${listing.slug})`
    );
  }
  expect(text).not.toContain(`/f/${removedListing.slug})`);
});

test("the install API returns a plan with patches, in the order asked", async ({
  request,
}) => {
  const response = await request.get("/api/install/quiet+usage-rings");
  expect(response).toBeOK();
  expect(response.headers["content-type"]).toContain("application/json");
  expect(response.headers["cache-control"]).toBe("no-store");
  const { plan } = expect(await response.json()).toMatchSchema(InstallPlan);
  expect(plan.map((item) => item.slug)).toEqual(["quiet", "usage-rings"]);
  expect(plan[0]).toMatchObject({
    title: "Quiet",
    kind: "whole-ui",
    conflictsWith: [],
    sourceUrl:
      "https://github.com/HiteshRohira/t3-frontends/tree/main/frontends/quiet",
  });
  expect(plan[0]?.patches[0]).toMatch(/\.patch$/u);
});

test("the install API names the slugs a pick conflicts with", async ({
  request,
}) => {
  // Its own listings: another test may be building with the catalog's.
  const listings = [uniqueId("e2e-gh"), uniqueId("e2e-gh")].map((githubId) =>
    createListing({ githubId })
  );
  const [first = "", second = ""] = listings.map(({ slug }) => slug);
  const forget = recordConflict(first, second);
  try {
    const response = await request.get(`/api/install/${first}+${second}`);
    const { plan } = expect(await response.json()).toMatchSchema(InstallPlan);
    expect(plan.map((item) => item.conflictsWith)).toEqual([[second], [first]]);
  } finally {
    forget();
    for (const { slug } of listings) {
      deleteListing(slug);
    }
  }
});

test("the install API refuses an unknown slug", async ({ request }) => {
  const response = await request.get("/api/install/quiet+no-such-frontend");
  expect(response.status).toBe(404);
  expect(expect(await response.json()).toMatchSchema(ApiError)).toEqual({
    error: "Not in the catalog: no-such-frontend.",
    missing: ["no-such-frontend"],
  });
});

test("the install API refuses a malformed spec", async ({ request }) => {
  const response = await request.get("/api/install/Not_A_Slug");
  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({
    error: "Use /api/install/<slug>+<slug>, with up to 8 slugs.",
  });
});

test("the install API refuses a removed frontend", async ({
  request,
  removedListing,
}) => {
  const removed = await request.get(`/api/install/${removedListing.slug}`);
  expect(removed.status).toBe(404);
  expect(await removed.json()).toEqual({
    error: `Not in the catalog: ${removedListing.slug}.`,
    missing: [removedListing.slug],
  });
});

test("only the swapui CLI counts an install", async ({
  request,
  ownedListing,
}) => {
  const path = `/api/install/${ownedListing.slug}`;
  const before = installCount(ownedListing.slug) ?? 0;

  const anonymous = await request.post(path);
  expect(anonymous.status).toBe(403);
  expect(await anonymous.json()).toEqual({
    error: "Installs are counted by the swapui CLI.",
  });
  expect(installCount(ownedListing.slug)).toBe(before);

  const cli = await request.post(path, {
    headers: { "user-agent": "swapui-cli/1" },
  });
  expect(cli).toBeOK();
  expect(installCount(ownedListing.slug)).toBe(before + 1);
});

test("the capture runner API requires its bearer token", async ({
  request,
}) => {
  const attempts: Record<string, string>[] = [
    {},
    { authorization: "Bearer wrong-token" },
  ];
  const responses = await Promise.all(
    attempts.flatMap((headers) => [
      request.get("/api/capture/any-job", { headers }),
      request.post("/api/capture/any-job", {
        headers,
        json: { error: "should not be accepted" },
      }),
      request.post("/api/refresh", { headers }),
      request.post("/api/recapture/quiet", { headers }),
    ])
  );
  expect(responses.map((response) => response.status)).toEqual(
    Array.from({ length: 8 }, () => 401)
  );
  const bodies = await Promise.all(
    responses.map((response) => response.json())
  );
  expect(bodies).toEqual(
    Array.from({ length: 8 }, () => ({ error: "Unauthorized." }))
  );
});

test("unknown pages and listings answer 404", async ({ request }) => {
  const responses = await Promise.all(
    ["/no-such-page", "/f/no-such-frontend", "/security/no-such-frontend"].map(
      (path) => request.get(path)
    )
  );
  expect(responses.map((response) => response.status)).toEqual([404, 404, 404]);
});

const MARKDOWN = { headers: { accept: "text/markdown" } };

test("agents that ask for Markdown get it, and browsers keep HTML", async ({
  request,
}) => {
  const home = await request.get("/", MARKDOWN);
  expect(home).toBeOK();
  expect(home.headers["content-type"]).toBe("text/markdown; charset=utf-8");
  expect(home.headers.vary).toContain("Accept");
  expect(await home.text()).toContain("## When to use swapUI");

  const listing = await request.get("/f/quiet", MARKDOWN);
  expect(listing).toBeOK();
  expect(await listing.text()).toContain("npx swapui add quiet");

  const missing = await request.get("/no-such-page", MARKDOWN);
  expect(missing.status).toBe(404);
  expect(missing.headers["content-type"]).toBe("text/markdown; charset=utf-8");
  expect(await missing.text()).toContain("/llms.txt");

  const browser = await request.get("/", {
    headers: { accept: "text/html,application/xhtml+xml,*/*;q=0.8" },
  });
  expect(browser.headers["content-type"]).toBe("text/html; charset=utf-8");
  expect(browser.headers.vary).toContain("Accept");
});

// The smallest valid PNG: one transparent pixel.
const PNG_PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64"
);
const Published = z.object({ slug: z.string() });

// What the capture workflow's publish job sends once the runner captured a cover.
const reportCover = (baseUrl: string, id: string) =>
  fetch(`${baseUrl}/api/capture/${id}`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${captureToken()}`,
      "content-type": "image/png",
      "x-capture-result": JSON.stringify({
        scene: "thread",
        fullFrame: false,
        region: "sidebar",
        changedFiles: 1,
        builtFor: "1.0.0",
      }),
    },
    body: PNG_PIXEL,
  });

test("the capture runner publishes long titles, each under a free slug", async ({
  app,
  githubUser,
}) => {
  // Over 50 bytes once slugged: D1 refuses LIKE patterns that long.
  const title = `${uniqueId("capture")} publishes a frontend whose title runs well past fifty bytes`;
  const reports = [
    startRunningCapture(githubUser, title),
    startRunningCapture(githubUser, title),
  ];
  const report = async (id: string) => {
    const response = await reportCover(app.baseUrl, id);
    expect(response.status).toBe(200);
    return Published.parse(await response.json()).slug;
  };
  // Both at once: the second insert loses the slug race and takes the next free one.
  const published = await Promise.all(reports.map(report));
  const slugs = published.toSorted();
  try {
    expect(slugs[1]).toBe(`${slugs[0]}-2`);
    expect(slugs[0].length).toBeLessThanOrEqual(60);
    expect(listingArea(slugs[0])).toBe("sidebar");
  } finally {
    for (const slug of slugs) {
      deleteListing(slug);
    }
  }
});

test("a recapture replaces its listing's cover and keeps the listing", async ({
  app,
  ownedListing,
}) => {
  const before = listingCover(ownedListing.slug);
  const id = startRunningCapture(
    { id: REFRESH_USER_ID, githubId: ownedListing.user.githubId },
    ownedListing.title,
    ownedListing.slug
  );
  try {
    const response = await reportCover(app.baseUrl, id);
    expect(response.status).toBe(200);
    expect(Published.parse(await response.json()).slug).toBe(ownedListing.slug);
    expect(listingCover(ownedListing.slug)).toEqual({
      coverUrl: `/covers/${id}.png`,
      coverCommit: "1234567890abcdef1234567890abcdef12345678",
      commitSha: before?.commitSha,
    });
  } finally {
    deleteSubmission(id);
  }
});
