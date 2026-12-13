import { z } from "zod";

const WEB_PREFIX = "apps/web/";
const FORBIDDEN_PREFIXES = ["apps/server/", "apps/desktop/"];
const DIFF_FILE = /^diff --git a\/(?<from>\S+) b\/(?<to>\S+)$/gmu;
export const PATCH_FILE = /\.(?:patch|diff)$/iu;

const summarize = (names: string[]) =>
  `${names[0]}${names.length > 1 ? ` and ${names.length - 1} more` : ""}`;

export const t3FrontendFiles = z
  .array(z.string().min(1))
  .min(1, "It doesn't change any file of T3 Code.")
  .superRefine((files, ctx) => {
    const forbidden = files.filter((file) =>
      FORBIDDEN_PREFIXES.some((prefix) => file.startsWith(prefix))
    );
    if (forbidden.length > 0) {
      ctx.addIssue({
        code: "custom",
        message: `A custom frontend can't change the server or the desktop app, and this one changes ${summarize(forbidden)}.`,
      });
    }
    if (!files.some((file) => file.startsWith(WEB_PREFIX))) {
      ctx.addIssue({
        code: "custom",
        message:
          "It doesn't change anything under apps/web, so it isn't a T3 Code frontend.",
      });
    }
  });

export const t3FrontendPatch = z
  .string()
  .transform((text) => [
    ...new Set(
      [...text.matchAll(DIFF_FILE)].map((match) => match.groups?.to ?? "")
    ),
  ])
  .pipe(t3FrontendFiles);

export const frontendManifest = z.object({
  title: z.string().trim().min(2).max(80),
  description: z.string().trim().max(300).optional(),
});

export const describeIssues = (error: z.ZodError) =>
  error.issues.map((issue) => issue.message).join(" ");
