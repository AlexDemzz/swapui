import { frontendKinds, replaceableAreas } from "@swapui/db/catalog-values";
import type { FrontendKind, ReplaceableArea } from "@swapui/db/catalog-values";
import { z } from "zod";

export const TITLE_MIN = 2;
export const TITLE_MAX = 80;
export const DESCRIPTION_MAX = 280;
export const SLUG_MIN = 3;
export const SLUG_MAX = 40;
// Lowercase words joined by single hyphens, like an npm package name.
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;

const NOT_SLUG = /[^a-z0-9]+/gu;
const EDGE_DASHES = /^-+|-+$/gu;
const COMBINING_MARKS = /\p{M}/gu;

// A slug from free text: "Orca model picker" becomes "orca-model-picker".
export const slugify = (text: string, max = SLUG_MAX) =>
  text
    .normalize("NFKD")
    .replaceAll(COMBINING_MARKS, "")
    .toLowerCase()
    .replaceAll(NOT_SLUG, "-")
    .slice(0, max)
    .replaceAll(EDGE_DASHES, "");

export const SLUG_REQUIRED =
  "Give it a slug: it's the name people install it by.";

export const slugField = z
  .string()
  .trim()
  .min(1, SLUG_REQUIRED)
  .min(SLUG_MIN, `Use at least ${SLUG_MIN} characters for the slug.`)
  .max(SLUG_MAX, `Keep the slug under ${SLUG_MAX} characters.`)
  .regex(
    SLUG_PATTERN,
    "Use lowercase letters, digits and single hyphens, like orca-model-picker."
  );

const title = z
  .string()
  .trim()
  .min(1, "Give it a title.")
  .min(TITLE_MIN, `Use at least ${TITLE_MIN} characters for the title.`)
  .max(TITLE_MAX, `Keep the title under ${TITLE_MAX} characters.`);
const description = z
  .string()
  .trim()
  .max(
    DESCRIPTION_MAX,
    `Keep the description under ${DESCRIPTION_MAX} characters.`
  );

export const listingFields = z.object({
  title,
  description: description.min(1, "Describe what it changes."),
});

export const kindField = z.enum(frontendKinds);
export const replacesField = z
  .array(z.enum(replaceableAreas))
  .max(replaceableAreas.length);

// Only a Layout says what it replaces; anything else stores nothing.
export const replacesFor = (
  kind: FrontendKind | null,
  replaces: readonly ReplaceableArea[] | null | undefined
): ReplaceableArea[] | null =>
  kind === "layout" && replaces && replaces.length > 0
    ? [...new Set(replaces)]
    : null;

// A submission's details: its slug can change until it's listed, never after. Without a kind,
// the capture suggests one.
export const submissionFields = listingFields.extend({
  slug: slugField,
  kind: kindField.nullable(),
  replaces: replacesField,
});

// The owner's edit of a listing: its kind can change, its slug can't.
export const listingEditFields = listingFields.extend({
  kind: kindField,
  replaces: replacesField,
});
