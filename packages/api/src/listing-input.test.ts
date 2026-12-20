import { expect, test } from "vitest";

import { slugField, slugify } from "./listing-input";

// `+` joins slugs in `npx swapui use a+b` and /api/install/a+b, so no slug may hold one.
test("a slug refuses + and every other separator", () => {
  for (const slug of [
    "a+b",
    "orca+picker",
    "orca picker",
    "orca/picker",
    "orca.picker",
  ]) {
    expect(slugField.safeParse(slug).success, slug).toBe(false);
  }
  expect(slugField.parse("orca-model-picker")).toBe("orca-model-picker");
});

test("a slug derived from a title joins its words with hyphens, + included", () => {
  expect(slugify("Recent + models")).toBe("recent-models");
  expect(slugify("Quiet+Exact")).toBe("quiet-exact");
});
