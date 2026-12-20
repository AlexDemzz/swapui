import { readFileSync } from "node:fs";

import { manifestKinds, replaceableAreas } from "@swapui/db/catalog-values";
import { expect, test } from "vitest";

const README = readFileSync(
  `${import.meta.dirname}/../../../README.md`,
  "utf-8"
);
const QUOTED = /`"(?<value>[a-z-]+)"`/gu;

// Agents learn frontend.json from the README: its lists must be the values the parser takes.
const quotedIn = (field: string) => {
  const bullet = README.split("\n").find((line) =>
    line.startsWith(`- \`${field}\`, optional`)
  );
  return [...(bullet ?? "").matchAll(QUOTED)].map(
    (match) => match.groups?.value
  );
};

test("the README lists exactly the kinds and areas frontend.json takes", () => {
  expect(quotedIn("kind")).toEqual([...manifestKinds]);
  expect(quotedIn("replaces")).toEqual([...replaceableAreas]);
});
