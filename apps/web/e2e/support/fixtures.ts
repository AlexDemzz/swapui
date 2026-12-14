import { test as base } from "@e2e-dev/web";
import type { Browser } from "@e2e-dev/web";

import {
  SESSION_COOKIE,
  createListing,
  createUser,
  deleteListing,
  deleteUser,
  uniqueId,
} from "./db";
import type { FixtureListing, TestUser } from "./db";
import { waitForHydration } from "./hydration";

// HiteshRohira on GitHub: owns the catalog listings `quiet` and `exact`.
export const CATALOG_OWNER_GITHUB_ID = "63107308";

const fakeGithubId = () =>
  String(900_000_000 + Math.floor(Math.random() * 1e8));

const signIn = (browser: Browser, baseUrl: string, user: TestUser) =>
  browser.setCookies([
    {
      url: baseUrl,
      name: SESSION_COOKIE,
      value: user.cookie,
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);

export interface OwnedListing extends FixtureListing {
  user: TestUser;
}

export const test = base.extend<{
  /** Signed in with the GitHub account that owns `quiet` and `exact`. */
  catalogOwner: TestUser;
  /** Signed in with GitHub, owning one fixture listing in the catalog. */
  ownedListing: OwnedListing;
  /** Signed in with a GitHub account that owns nothing. */
  githubUser: TestUser;
  /** Signed in with X only, no GitHub account linked. */
  xUser: TestUser;
  /** Signed in with GitHub, with X linked too. */
  githubAndXUser: TestUser;
  /** Signed in two days ago with GitHub and X linked: too long ago to unlink or delete. */
  staleGithubAndXUser: TestUser;
  /** A listing its author already took down. */
  removedListing: FixtureListing;
}>({
  // Every page a test opens is hydrated before the test touches it.
  app: async ({ app, browser }, provide) => {
    const open: typeof app.open = async (...args) => {
      await app.open(...args);
      await waitForHydration(browser);
    };
    await provide(
      new Proxy(app, {
        get: (target, key) => {
          if (key === "open") {
            return open;
          }
          const value: unknown = Reflect.get(target, key, target);
          return typeof value === "function" ? value.bind(target) : value;
        },
      })
    );
  },
  catalogOwner: async ({ browser, app }, provide) => {
    const user = createUser({ github: CATALOG_OWNER_GITHUB_ID });
    await signIn(browser, app.baseUrl, user);
    await provide(user);
    deleteUser(user.id);
  },
  ownedListing: async ({ browser, app }, provide) => {
    const user = createUser({ github: fakeGithubId() });
    const listing = createListing({ githubId: user.githubId ?? "" });
    await signIn(browser, app.baseUrl, user);
    await provide({ ...listing, user });
    deleteListing(listing.slug);
    deleteUser(user.id);
  },
  githubUser: async ({ browser, app }, provide) => {
    const user = createUser({ github: fakeGithubId() });
    await signIn(browser, app.baseUrl, user);
    await provide(user);
    deleteUser(user.id);
  },
  xUser: async ({ browser, app }, provide) => {
    const user = createUser({ twitter: uniqueId("x") });
    await signIn(browser, app.baseUrl, user);
    await provide(user);
    deleteUser(user.id);
  },
  githubAndXUser: async ({ browser, app }, provide) => {
    const user = createUser({ github: fakeGithubId(), twitter: uniqueId("x") });
    await signIn(browser, app.baseUrl, user);
    await provide(user);
    deleteUser(user.id);
  },
  staleGithubAndXUser: async ({ browser, app }, provide) => {
    const user = createUser({
      github: fakeGithubId(),
      twitter: uniqueId("x"),
      sessionAgeMs: 2 * 24 * 60 * 60 * 1000,
    });
    await signIn(browser, app.baseUrl, user);
    await provide(user);
    deleteUser(user.id);
  },
  // oxlint-disable-next-line no-empty-pattern -- e2e reads fixture dependencies from this pattern.
  removedListing: async ({}, provide) => {
    const listing = createListing({ githubId: fakeGithubId(), removed: true });
    await provide(listing);
    deleteListing(listing.slug);
  },
});
