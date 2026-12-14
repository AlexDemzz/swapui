import { z } from "zod";

export const TITLE_MIN = 2;
export const TITLE_MAX = 80;
export const DESCRIPTION_MAX = 280;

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

// Left empty on the submit form, a field falls back to frontend.json.
export const optionalListingFields = z.object({
  title: z.union([z.literal(""), title]),
  description,
});

export const listingFields = z.object({
  title,
  description: description.min(1, "Describe what it changes."),
});
