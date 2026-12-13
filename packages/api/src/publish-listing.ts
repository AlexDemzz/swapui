import type { Database } from "@swapui/db";
import { frontendAreas } from "@swapui/db/catalog-values";
import type { FrontendArea } from "@swapui/db/catalog-values";
import { frontend, submission } from "@swapui/db/schema/catalog";
import { eq, like } from "drizzle-orm";
import { z } from "zod";

import { githubUserId, repoDescription } from "./github";
import { patchUrlsFor } from "./install-plan";

export const captureResult = z.object({
  scene: z.string().min(1),
  fullFrame: z.boolean(),
  changedFiles: z.number(),
  builtFor: z.string().min(1),
});
export type CaptureResult = z.infer<typeof captureResult>;

type Submission = typeof submission.$inferSelect;

const MAX_SLUG_LENGTH = 60;
const NOT_SLUG = /[^a-z0-9]+/gu;
const EDGE_DASHES = /^-+|-+$/gu;
const COMBINING_MARKS = /\p{M}/gu;

const slugify = (text: string) =>
  text
    .normalize("NFKD")
    .replaceAll(COMBINING_MARKS, "")
    .toLowerCase()
    .replaceAll(NOT_SLUG, "-")
    .slice(0, MAX_SLUG_LENGTH)
    .replaceAll(EDGE_DASHES, "");

const uniqueSlug = async (db: Database, item: Submission) => {
  const base = slugify(item.title) || slugify(item.repo) || "frontend";
  const rows = await db
    .select({ slug: frontend.slug })
    .from(frontend)
    .where(like(frontend.slug, `${base}%`));
  const taken = new Set(rows.map((row) => row.slug));
  let slug = base;
  for (let suffix = 2; taken.has(slug); suffix += 1) {
    slug = `${base}-${suffix}`;
  }
  return slug;
};

const areaFor = ({ scene, fullFrame }: CaptureResult): FrontendArea => {
  if (fullFrame) {
    return "reskin";
  }
  return frontendAreas.find((area) => scene.startsWith(area)) ?? "home";
};

const describe = async (item: Submission) => {
  const fromManifest = item.check.manifest?.description?.trim();
  if (fromManifest) {
    return fromManifest;
  }
  const fromRepo = await repoDescription(item.owner, item.repo).catch(
    () => null
  );
  if (fromRepo && fromRepo !== item.title) {
    return fromRepo;
  }
  return `A custom T3 Code frontend by @${item.owner}.`;
};

export const publishListing = async (
  db: Database,
  item: Submission,
  result: CaptureResult
) => {
  const [slug, description, authorGithubId] = await Promise.all([
    uniqueSlug(db, item),
    describe(item),
    githubUserId(item.owner).catch(() => null),
  ]);
  const { check } = item;
  await db.batch([
    db.insert(frontend).values({
      slug,
      title: item.title,
      description,
      kind: result.fullFrame ? "whole-ui" : "component",
      area: areaFor(result),
      scope: check.outsideWeb.length > 0 ? "web-and-repo" : "web-only",
      authorHandle: item.owner,
      authorGithubId,
      coverUrl: `/covers/${item.id}.png`,
      coverState: "generated",
      sourceUrl: item.sourceUrl,
      commitSha: check.commit,
      builtFor: result.builtFor,
      changedFiles: check.files,
      patchUrls: patchUrlsFor(item.owner, item.repo, check, check.commit),
      addedAt: new Date(),
    }),
    db
      .update(submission)
      .set({
        coverState: "generated",
        coverUrl: `/covers/${item.id}.png`,
        status: "selected",
        frontendSlug: slug,
      })
      .where(eq(submission.id, item.id)),
  ]);
  return slug;
};
