import type { Browser } from "@e2e-dev/web";
import { expect } from "e2e";

/**
 * Waits until React has hydrated the page. Before that the server HTML takes input that
 * React then throws away, so a fill or a tap would be lost.
 */
export const waitForHydration = (browser: Browser) =>
  expect
    .poll(() =>
      browser.evaluate(() =>
        Object.keys(document.body).some((key) =>
          key.startsWith("__reactProps$")
        )
      )
    )
    .toBe(true);
