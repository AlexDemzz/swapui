import type { Database } from "@swapui/db";
import { frontendAreas } from "@swapui/db/catalog-values";
import type { FrontendArea, FrontendKind } from "@swapui/db/catalog-values";
import { frontend, submission } from "@swapui/db/schema/catalog";
import { and, eq, gte, inArray, isNotNull, lt, ne, or } from "drizzle-orm";
import { z } from "zod";

import { repoDescription } from "./github";
import { patchUrlsFor } from "./install-plan";
import { areaFor, recapturedArea } from "./listing-area";
import { replacesFor, slugify } from "./listing-input";
import { applyRecapture } from "./refresh-listing";
import { STABLE_RELEASE, recordRelease } from "./release-status";
import {
  ALREADY_LISTED,
  LINK_A_BRANCH,
  submittedAtCommit,
} from "./submission-input";

const VERSION = /^\d+\.\d+\.\d+(?:-[\w.]+)?$/u;
const MAX_VERSION_LENGTH = 32;
const MAX_REASON_LENGTH = 1000;
const MAX_SLUG_ATTEMPTS = 3;
const UNIQUE_FAILURE = /UNIQUE constraint failed: frontend\.(?<column>\w+)/u;

export const captureResult = z.object({
  scene: z.string().min(1),
  fullFrame: z.boolean(),
  // The page was recoloured: the capture's suggestion of a Theme. Older captures only sent
  // fullFrame, which a tall change could also reach.
  reskin: z.boolean().optional(),
  changedFiles: z.number().int().nonnegative(),
  // Where in T3 Code the change sits; older captures don't report it.
  region: z.enum(frontendAreas).nullish(),
  sceneArea: z.enum(frontendAreas).nullish(),
  builtFor: z.string().max(MAX_VERSION_LENGTH).regex(VERSION),
  // The stable release the listing failed on, when the capture then built it on a nightly.
  failedOn: z.string().max(MAX_VERSION_LENGTH).regex(STABLE_RELEASE).optional(),
  failedReason: z.string().max(MAX_REASON_LENGTH).optional(),
});
export type CaptureResult = z.infer<typeof captureResult>;

type Submission = typeof submission.$inferSelect;

// Submissions sent before authors chose a slug get one from their title, up to this length.
const MAX_SLUG_LENGTH = 60;

const nextFreeSlug = async (db: Database, item: Submission) => {
  const base =
    item.slug ||
    slugify(item.title, MAX_SLUG_LENGTH) ||
    slugify(item.repo, MAX_SLUG_LENGTH) ||
    "frontend";
  // A range, not LIKE: D1 refuses LIKE patterns over 50 bytes, and slugs reach 60.
  const near = (column: typeof frontend.slug | typeof submission.slug) =>
    or(eq(column, base), and(gte(column, `${base}-`), lt(column, `${base}.`)));
  const [listed, reserved] = await Promise.all([
    db
      .select({ slug: frontend.slug })
      .from(frontend)
      .where(near(frontend.slug)),
    // Another author's chosen slug, held from submit until its listing holds it.
    db
      .select({ slug: submission.slug })
      .from(submission)
      .where(
        and(
          near(submission.slug),
          inArray(submission.status, ["in-review", "selected"]),
          ne(submission.id, item.id)
        )
      ),
  ]);
  const taken = new Set([...listed, ...reserved].map((row) => row.slug));
  let slug = base;
  for (let suffix = 2; taken.has(slug); suffix += 1) {
    slug = `${base}-${suffix}`;
  }
  return slug;
};

const isReskin = (result: CaptureResult) => result.reskin ?? result.fullFrame;

const kindFor = (item: Submission, result: CaptureResult): FrontendKind =>
  item.kind ?? (isReskin(result) ? "whole-ui" : "component");

// Where in T3 Code the change sits. Captures from before scenes named their area only had the
// scene's name to go on.
const placeOf = ({ scene, region, sceneArea }: CaptureResult): FrontendArea => {
  const place =
    region ?? sceneArea ?? frontendAreas.find((area) => scene.startsWith(area));
  return place && place !== "reskin" ? place : "home";
};

const describe = async (token: string, item: Submission) => {
  const fromAuthor = item.description?.trim();
  if (fromAuthor) {
    return fromAuthor;
  }
  // Submissions sent before the form asked for a description.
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

// The column whose unique constraint the insert broke, D1's error being wrapped by Drizzle.
const uniqueViolation = (error: unknown) => {
  let current = error;
  while (current instanceof Error) {
    const column = UNIQUE_FAILURE.exec(current.message)?.groups?.column;
    if (column) {
      return column;
    }
    current = current.cause;
  }
  return null;
};

type Listing = typeof frontend.$inferInsert;

// Two listings published at once can pick the same slug: the second takes the next free one.
const insertListing = async (
  db: Database,
  item: Submission,
  listing: Listing,
  attempt = 1
): Promise<string> => {
  try {
    await db.insert(frontend).values(listing);
    return listing.slug;
  } catch (error) {
    if (uniqueViolation(error) !== "slug" || attempt >= MAX_SLUG_ATTEMPTS) {
      throw error;
    }
    const slug = await nextFreeSlug(db, item);
    return insertListing(db, item, { ...listing, slug }, attempt + 1);
  }
};

const releaseClaim = (db: Database, item: Submission) =>
  db
    .update(submission)
    .set({
      coverState: "pending",
      coverUrl: null,
      status: "in-review",
      frontendSlug: null,
    })
    .where(eq(submission.id, item.id));

const refuseDuplicate = (db: Database, item: Submission) =>
  db
    .update(submission)
    .set({
      coverState: "failed",
      coverUrl: null,
      status: "not-selected",
      frontendSlug: null,
      reviewerNote: ALREADY_LISTED,
    })
    .where(eq(submission.id, item.id));

// Only while its capture holds it: a retried report after publishing must not undo the listing.
const refuseCommitLink = async (db: Database, item: Submission) => {
  const [refused] = await db
    .update(submission)
    .set({
      coverState: "failed",
      coverUrl: null,
      status: "not-selected",
      frontendSlug: null,
      reviewerNote: LINK_A_BRANCH,
    })
    .where(
      and(
        eq(submission.id, item.id),
        eq(submission.coverState, "pending"),
        isNotNull(submission.captureStartedAt)
      )
    )
    .returning({ id: submission.id });
  return Boolean(refused);
};

const coverUrlOf = (item: Submission) => `/covers/${item.id}.png`;

interface Refused {
  error: string;
  coverInUse: boolean;
}

// Claims the submission for its listing, so a retried report can't publish twice. Says why it
// can't when another report claimed it, it timed out, or its author deleted their account: the
// cover stays only if a listing shows it or a report holding the claim is about to.
type Details = Pick<
  Submission,
  "title" | "description" | "slug" | "kind" | "replaces"
>;

const claim = async (
  db: Database,
  item: Submission,
  slug: string | null
): Promise<Refused | Details> => {
  const coverUrl = coverUrlOf(item);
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
    // The details as the author saved them last: once claimed, they can't change any more.
    .returning({
      title: submission.title,
      description: submission.description,
      slug: submission.slug,
      kind: submission.kind,
      replaces: submission.replaces,
    });
  if (claimed) {
    return claimed;
  }
  const [[listed], [claimedElsewhere]] = await Promise.all([
    db
      .select({ slug: frontend.slug })
      .from(frontend)
      .where(eq(frontend.coverUrl, coverUrl))
      .limit(1),
    db
      .select({ id: submission.id })
      .from(submission)
      .where(
        and(eq(submission.id, item.id), eq(submission.coverState, "generated"))
      )
      .limit(1),
  ]);
  return listed || claimedElsewhere
    ? { error: "This capture was already published.", coverInUse: true }
    : { error: "This capture is no longer running.", coverInUse: false };
};

const LISTING_GONE =
  "The listing was removed before its new preview was ready.";

// A recapture replaces the cover of the listing it was queued for; its code moved on already.
const publishRecapture = async (
  db: Database,
  item: Submission,
  slug: string,
  result: CaptureResult
): Promise<{ slug: string } | Refused> => {
  const claimed = await claim(db, item, slug);
  if ("error" in claimed) {
    return claimed;
  }
  try {
    const [updated] = await applyRecapture(db, slug, {
      coverUrl: coverUrlOf(item),
      builtFor: result.builtFor,
      area: recapturedArea(placeOf(result)),
      coverCommit: item.check.commit,
      failedOn: result.failedOn ?? null,
      failedReason: result.failedReason ?? null,
    });
    if (updated) {
      return { slug };
    }
    await db
      .update(submission)
      .set({
        coverState: "failed",
        coverUrl: null,
        status: "not-selected",
        frontendSlug: null,
        reviewerNote: LISTING_GONE,
      })
      .where(eq(submission.id, item.id));
    return { error: LISTING_GONE, coverInUse: false };
  } catch (error) {
    // Back in the queue, unless a newer recapture of the listing is already waiting there.
    await releaseClaim(db, item).catch(() =>
      db
        .update(submission)
        .set({
          coverState: "failed",
          coverUrl: null,
          status: "not-selected",
          frontendSlug: null,
          reviewerNote: "A newer preview of this listing replaced this one.",
        })
        .where(eq(submission.id, item.id))
    );
    throw error;
  }
};

// Claims the submission before it inserts the listing, so a retried report can't publish twice.
// coverInUse: the submission's cover belongs to its listing, published by an earlier report.
export const publishListing = async (
  db: Database,
  token: string,
  item: Submission,
  result: CaptureResult
): Promise<{ slug: string } | Refused> => {
  const { check } = item;
  if (!check.ownerId) {
    throw new Error(`Submission ${item.id} has no GitHub owner id.`);
  }
  // Captures build on the newest T3 Code release: listings are verified against it from now on.
  await recordRelease(db, result.failedOn ?? result.builtFor);
  if (item.updatesSlug) {
    return publishRecapture(db, item, item.updatesSlug, result);
  }
  // Sent before /submit asked for a branch, so it couldn't follow T3 Code releases once listed.
  if (submittedAtCommit(item) && (await refuseCommitLink(db, item))) {
    return { error: LINK_A_BRANCH, coverInUse: false };
  }
  const coverUrl = coverUrlOf(item);
  // Claimed before the slug is picked, so the listing gets the details the author saved last.
  const claimed = await claim(db, item, null);
  if ("error" in claimed) {
    return claimed;
  }
  const latest = { ...item, ...claimed };
  const kind = kindFor(latest, result);
  try {
    const [slug, description] = await Promise.all([
      nextFreeSlug(db, latest),
      describe(token, latest),
    ]);
    const published = await insertListing(db, latest, {
      slug,
      title: latest.title,
      description,
      kind,
      area: areaFor(kind, placeOf(result)),
      replaces: replacesFor(kind, latest.replaces),
      scope: check.outsideWeb.length > 0 ? "web-and-repo" : "web-only",
      authorHandle: item.owner,
      authorGithubId: check.ownerId,
      coverUrl,
      coverState: "generated",
      sourceUrl: item.sourceUrl,
      sourceKey: item.sourceKey,
      commitSha: check.commit,
      builtFor: result.builtFor,
      brokenOn: result.failedOn ?? null,
      brokenReason: result.failedOn ? (result.failedReason ?? null) : null,
      changedFiles: check.files,
      patchUrls: patchUrlsFor(item.owner, item.repo, check, check.commit),
      coverCommit: check.commit,
      sourceHead: check.commit,
      sourceCheck: check,
      addedAt: new Date(),
    });
    await db
      .update(submission)
      .set({ frontendSlug: published })
      .where(eq(submission.id, item.id));
    return { slug: published };
  } catch (error) {
    // A retry after the listing was already inserted finds it holding this very cover.
    const [listed] = await db
      .select({ slug: frontend.slug })
      .from(frontend)
      .where(
        and(
          eq(frontend.sourceKey, item.sourceKey),
          eq(frontend.coverUrl, coverUrl)
        )
      );
    if (listed) {
      await db
        .update(submission)
        .set({ frontendSlug: listed.slug })
        .where(eq(submission.id, item.id));
      return { slug: listed.slug };
    }
    if (uniqueViolation(error) === "source_key") {
      await refuseDuplicate(db, item);
      return { error: ALREADY_LISTED, coverInUse: false };
    }
    await releaseClaim(db, item);
    throw error;
  }
};
