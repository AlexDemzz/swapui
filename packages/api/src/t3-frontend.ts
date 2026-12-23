import { manifestKinds, replaceableAreas } from "@swapui/db/catalog-values";
import { z } from "zod";

import { DESCRIPTION_MAX, TITLE_MAX, TITLE_MIN } from "./listing-input";

const WEB_PREFIX = "apps/web/";
const FORBIDDEN_PREFIXES = ["apps/server/", "apps/desktop/"];
const NO_FILE = "/dev/null";
const HUNK_HEADER = /^@@ -\d+(?:,(?<old>\d+))? \+\d+(?:,(?<new>\d+))? @@/u;
const RENAME_OR_COPY = /^(?:rename|copy) (?:from|to) (?<name>.+)$/u;
const OCTAL_ESCAPE = /^[0-7]{3}/u;
const REPEATED_SLASHES = /\/{2,}/gu;
const TRAILING_SLASHES = /\/+$/u;
export const COPY_TARGETS = [WEB_PREFIX, "packages/"];
const TRAILING_CR = /\r$/u;
const encoder = new TextEncoder();
const C_ESCAPES: Record<string, number> = {
  a: 7,
  b: 8,
  f: 12,
  n: 10,
  r: 13,
  t: 9,
  v: 11,
  '"': 34,
  "\\": 92,
};
export const PATCH_FILE = /\.(?:patch|diff)$/iu;

const summarize = (names: string[]) =>
  `${names[0]}${names.length > 1 ? ` and ${names.length - 1} more` : ""}`;

const isUnsafePath = (file: string) =>
  file.startsWith("/") ||
  file.split("/").some((segment) => segment === ".." || segment === ".");

export const t3FrontendFiles = z
  .array(z.string().min(1))
  .min(1, "It doesn't change any file of T3 Code.")
  .superRefine((files, ctx) => {
    const unsafe = files.filter(isUnsafePath);
    if (unsafe.length > 0) {
      ctx.addIssue({
        code: "custom",
        message: `It points outside T3 Code with ${summarize(unsafe)}.`,
      });
      return;
    }
    // Frontends install on macOS, whose file system ignores case.
    const forbidden = files.filter((file) =>
      FORBIDDEN_PREFIXES.some((prefix) => file.toLowerCase().startsWith(prefix))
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

// Reads a C-quoted name as git writes it ("a/caf\303\251.ts") and returns it with the rest of the text.
const readQuoted = (text: string) => {
  const bytes: number[] = [];
  let index = 1;
  while (index < text.length && text[index] !== '"') {
    const char = text[index] ?? "";
    if (char !== "\\") {
      bytes.push(...encoder.encode(char));
      index += 1;
      continue;
    }
    const octal = OCTAL_ESCAPE.exec(text.slice(index + 1))?.[0];
    if (octal) {
      bytes.push(Number.parseInt(octal, 8));
      index += 4;
      continue;
    }
    const escaped = C_ESCAPES[text[index + 1] ?? ""];
    if (escaped === undefined) {
      return null;
    }
    bytes.push(escaped);
    index += 2;
  }
  if (index >= text.length) {
    return null;
  }
  return {
    name: new TextDecoder().decode(new Uint8Array(bytes)),
    rest: text.slice(index + 1),
  };
};

const unquote = (text: string) =>
  text.startsWith('"') ? (readQuoted(text)?.name ?? text) : text;

// Mirrors `git apply -p1`: repeated slashes are squashed and the first component (usually a/ or b/) dropped.
const stripPrefix = (name: string) => {
  const squashed = name.replaceAll(REPEATED_SLASHES, "/");
  if (squashed.startsWith("/")) {
    return squashed;
  }
  const slash = squashed.indexOf("/");
  return slash === -1 ? squashed : squashed.slice(slash + 1);
};

// `--- a/file\t2024-01-01 ...`: plain diffs may append a timestamp after a tab.
const headerName = (text: string) =>
  text.startsWith('"') ? unquote(text) : (text.split("\t")[0] ?? "");

// `diff --git a/x b/x`. Unquoted names with spaces are only read when both sides match,
// as git does; renames also carry `rename from`/`rename to` lines.
const gitHeaderNames = (text: string): string[] => {
  if (text.startsWith('"')) {
    const first = readQuoted(text);
    return first ? [first.name, unquote(first.rest.trimStart())] : [];
  }
  const quotedSecond = text.indexOf(' "');
  if (quotedSecond !== -1) {
    return [text.slice(0, quotedSecond), unquote(text.slice(quotedSecond + 1))];
  }
  for (let space = text.indexOf(" "); space !== -1;) {
    const from = text.slice(0, space);
    const to = text.slice(space + 1);
    if (stripPrefix(from) === stripPrefix(to)) {
      return [from, to];
    }
    space = text.indexOf(" ", space + 1);
  }
  return [];
};

// Every path a patch can write to, read from all of its file headers.
export const patchedFiles = (text: string) => {
  const files = new Set<string>();
  const add = (name: string, prefixed: boolean) => {
    if (name && name !== NO_FILE) {
      files.add(
        prefixed ? stripPrefix(name) : name.replaceAll(REPEATED_SLASHES, "/")
      );
    }
  };
  const lines = text.split("\n").map((line) => line.replace(TRAILING_CR, ""));
  let oldLeft = 0;
  let newLeft = 0;
  for (const [index, line] of lines.entries()) {
    if (oldLeft > 0 || newLeft > 0) {
      if (line.startsWith("-")) {
        oldLeft -= 1;
      } else if (line.startsWith("+")) {
        newLeft -= 1;
      } else if (!line.startsWith("\\")) {
        oldLeft -= 1;
        newLeft -= 1;
      }
      continue;
    }
    const hunk = HUNK_HEADER.exec(line)?.groups;
    if (hunk) {
      oldLeft = Number(hunk.old ?? 1);
      newLeft = Number(hunk.new ?? 1);
      continue;
    }
    if (line.startsWith("diff --git ")) {
      for (const name of gitHeaderNames(line.slice("diff --git ".length))) {
        add(name, true);
      }
      continue;
    }
    const renamed = RENAME_OR_COPY.exec(line)?.groups?.name;
    if (renamed) {
      add(unquote(renamed), false);
      continue;
    }
    const next = lines[index + 1] ?? "";
    if (line.startsWith("--- ") && next.startsWith("+++ ")) {
      add(headerName(line.slice(4)), true);
      add(headerName(next.slice(4)), true);
    }
  }
  return [...files];
};

export const t3FrontendPatch = z
  .string()
  .transform(patchedFiles)
  .pipe(t3FrontendFiles);

const plainPath = z
  .string()
  .trim()
  .transform((value) => value.replace(TRAILING_SLASHES, ""))
  .refine(
    (value) =>
      value !== "" &&
      !value.includes("\\") &&
      value.split("/").every((part) => !["", ".", "..", ".git"].includes(part)),
    "Enter a path from the root, like src/patches."
  );

export const MAX_COPIES = 5;

export const installFiles = z.object({
  patches: plainPath,
  copy: z
    .array(
      z.object({
        from: plainPath,
        to: plainPath.refine(
          (value) => COPY_TARGETS.some((target) => value.startsWith(target)),
          "Enter a folder inside apps/web."
        ),
      })
    )
    .max(MAX_COPIES),
});

export const frontendManifest = z.object({
  title: z.string().trim().min(TITLE_MIN).max(TITLE_MAX),
  description: z.string().trim().max(DESCRIPTION_MAX).optional(),
  // Checked by the submit form, which shows what's wrong with it, not by the link check.
  slug: z.string().trim().optional().catch(undefined),
  kind: z
    .enum(manifestKinds, {
      error: `kind is one of ${manifestKinds.join(", ")}.`,
    })
    .optional(),
  // Only a Layout's counts; the submission drops it for any other kind.
  replaces: z
    .array(
      z.enum(replaceableAreas, {
        error: `replaces lists areas among ${replaceableAreas.join(", ")}.`,
      })
    )
    .optional(),
  install: installFiles
    .extend({ copy: installFiles.shape.copy.default([]) })
    .optional(),
});

export const describeIssues = (error: z.ZodError) =>
  error.issues.map((issue) => issue.message).join(" ");
