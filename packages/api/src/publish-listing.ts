import type { Database } from "@swapui/db";
import { frontendAreas } from "@swapui/db/catalog-values";
import type { FrontendArea } from "@swapui/db/catalog-values";
import { frontend, submission } from "@swapui/db/schema/catalog";
import { and, eq, isNotNull, like } from "drizzle-orm";
import { z } from "zod";

import { repoDescription } from "./github";
import { patchUrlsFor } from "./install-plan";
import { sourceKey } from "./submission-input";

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

const describe = async (token: string, item: Submission) => {
  const fromManifest = item.check.manifest?.description?.trim();
  if (fromManifest) {
    return fromManifest;
  }
  const fromRepo = await repoDescription(token, item.owner, item.repo).catch(
    () => null
  );
  if (fromRepo && fromRepo !== item.title) {
    return fromRepo;
  }
  return `A custom T3 Code frontend by @${item.owner}.`;
};

// Claims the submission before it inserts the listing, so a retried report can't publish twice.
// Returns null when the submission was already published.
export const publishListing = async (
  db: Database,
  token: string,
  item: Submission,
  result: CaptureResult
) => {
  const { check } = item;
  if (!check.ownerId) {
    throw new Error(`Submission ${item.id} has no GitHub owner id.`);
  }
  const [slug, description] = await Promise.all([
    uniqueSlug(db, item),
    describe(token, item),
  ]);
  const coverUrl = `/covers/${item.id}.png`;
  const [claimed] = await db
    .update(submission)
    .set({
      coverState: "generated",
      coverUrl,
      status: "selected",
      frontendSlug: slug,
    })
    .where(
      and(
        eq(submission.id, item.id),
        eq(submission.coverState, "pending"),
        isNotNull(submission.captureStartedAt)
      )
    )
    .returning({ id: submission.id });
  if (!claimed) {
    return null;
  }
  try {
    await db.insert(frontend).values({
      slug,
      title: item.title,
      description,
      kind: result.fullFrame ? "whole-ui" : "component",
      area: areaFor(result),
      scope: check.outsideWeb.length > 0 ? "web-and-repo" : "web-only",
      authorHandle: item.owner,
      authorGithubId: check.ownerId,
      coverUrl,
      coverState: "generated",
      sourceUrl: item.sourceUrl,
      sourceKey: sourceKey(item.owner, item.repo, item.path),
      commitSha: check.commit,
      builtFor: result.builtFor,
      changedFiles: check.files,
      patchUrls: patchUrlsFor(item.owner, item.repo, check, check.commit),
      addedAt: new Date(),
    });
  } catch (error) {
    await db
      .update(submission)
      .set({
        coverState: "pending",
        coverUrl: null,
        status: "in-review",
        frontendSlug: null,
      })
      .where(eq(submission.id, item.id));
    throw error;
  }
  return slug;
};
