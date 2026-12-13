import { z } from "zod";

export const TITLE_MAX = 80;
export const DESCRIPTION_MAX = 280;

export const listingFields = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Give it a title.")
    .max(TITLE_MAX, `Keep the title under ${TITLE_MAX} characters.`),
  description: z
    .string()
    .trim()
    .min(1, "Describe what it changes.")
    .max(
      DESCRIPTION_MAX,
      `Keep the description under ${DESCRIPTION_MAX} characters.`
    ),
});
