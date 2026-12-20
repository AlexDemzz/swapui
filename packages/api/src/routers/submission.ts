import type { Database } from "@swapui/db";
import { kindOfManifest } from "@swapui/db/catalog-values";
import type { SubmissionCheck } from "@swapui/db/catalog-values";
import { frontend, submission } from "@swapui/db/schema/catalog";
import { TRPCError } from "@trpc/server";
import {
  and,
  count,
  desc,
  eq,
  inArray,
  isNull,
  ne,
  or,
  sql,
} from "drizzle-orm";
import { z } from "zod";

import { nextQueuePosition, queuePositions, startCaptures } from "../capture";
import { MAX_IN_REVIEW_PER_USER } from "../capture-limits";
import type { RateLimiter } from "../context";
import { checkSource } from "../github";
import { protectedProcedure, router } from "../index";
import { replacesFor, submissionFields } from "../listing-input";
import type { GithubLink, SubmitInput } from "../submission-input";
import {
  ALREADY_LISTED,
  SLUG_TAKEN,
  encodePath,
  linkInput,
  parseGithubLink,
  sourceKey,
  submitInput,
} from "../submission-input";

const inReviewCount = async (db: Database, userId: string) => {
  const [pending] = await db
    .select({ inReview: count() })
    .from(submission)
    .where(
      and(eq(submission.userId, userId), eq(submission.status, "in-review"))
    );
  return pending?.inReview ?? 0;
};

const assertUnderCeiling = async (db: Database, userId: string) => {
  if ((await inReviewCount(db, userId)) >= MAX_IN_REVIEW_PER_USER) {
    throw new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message: `You have ${MAX_IN_REVIEW_PER_USER} frontends waiting or in progress. Send another once one of them is ready.`,
    });
  }
};

// Shared by inspect and create, per user, and spent only by a check that is about to reach GitHub.
const assertLinkCheckAllowed = async (limiter: RateLimiter, userId: string) => {
  const { success } = await limiter.limit({ key: userId });
  if (!success) {
    throw new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message: "Too many tries in a minute. Wait a minute, then try again.",
    });
  }
};

const isQueued = (
  row: Pick<typeof submission.$inferSelect, "coverState" | "captureStartedAt">
) => row.coverState === "pending" && row.captureStartedAt === null;

const conflict = (message: string) =>
  new TRPCError({ code: "CONFLICT", message });

const COMMIT_REF = /^[0-9a-f]{7,40}$/iu;
const LINK_THE_BRANCH =
  "That link names a commit. Link the branch of your fork instead, like https://github.com/<you>/t3code/tree/<branch>.";

interface Candidate {
  key: string;
  owner: string;
  repo: string;
  check: SubmissionCheck;
}

// A fork is listed once whatever ref names it: the same commit under a tag is the same frontend.
const listedAs = ({ key, owner, repo, check }: Candidate) => {
  const sameKey = eq(frontend.sourceKey, key);
  if (check.source !== "fork-branch") {
    return sameKey;
  }
  const prefix = `${owner}/${repo}@`.toLowerCase();
  return or(
    sameKey,
    and(
      eq(frontend.commitSha, check.commit),
      sql`substr(${frontend.sourceKey}, 1, ${prefix.length}) = ${prefix}`
    )
  );
};

const submittedAs = ({ key, owner, repo, check }: Candidate) => {
  const sameKey = eq(submission.sourceKey, key);
  if (check.source !== "fork-branch") {
    return sameKey;
  }
  return or(
    sameKey,
    and(
      sql`lower(${submission.owner}) = ${owner.toLowerCase()}`,
      sql`lower(${submission.repo}) = ${repo.toLowerCase()}`,
      sql`json_extract(${submission.check}, '$.commit') = ${check.commit}`
    )
  );
};

// One listing per source: a removed listing stays taken, so its author can't relist it under a new slug.
const assertNewSource = async (db: Database, candidate: Candidate) => {
  const [[listed], [inReview]] = await Promise.all([
    db
      .select({ slug: frontend.slug })
      .from(frontend)
      .where(listedAs(candidate))
      .limit(1),
    db
      .select({ id: submission.id })
      .from(submission)
      .where(and(eq(submission.status, "in-review"), submittedAs(candidate)))
      .limit(1),
  ]);
  if (listed) {
    throw conflict(ALREADY_LISTED);
  }
  if (inReview) {
    throw conflict("This frontend already has a preview in progress.");
  }
};

const badRequest = (message: string) =>
  new TRPCError({ code: "BAD_REQUEST", message });

const SLUG_UNIQUE = /UNIQUE constraint failed: submission\.slug/u;

// The index on active slugs catches two authors who passed assertSlugFree at once.
const takenSlugError = (error: unknown) => {
  let current = error;
  while (current instanceof Error) {
    if (SLUG_UNIQUE.test(current.message)) {
      return conflict(SLUG_TAKEN);
    }
    current = current.cause;
  }
  return error;
};

// A slug stays taken by a removed listing, so `swapui use` never installs something else under it.
const assertSlugFree = async (
  db: Database,
  slug: string,
  exceptSubmission?: string
) => {
  const [[listed], [inReview]] = await Promise.all([
    db
      .select({ slug: frontend.slug })
      .from(frontend)
      .where(eq(frontend.slug, slug))
      .limit(1),
    db
      .select({ id: submission.id })
      .from(submission)
      .where(
        and(
          eq(submission.slug, slug),
          // Selected too: a submission holds its slug while its listing is being inserted.
          inArray(submission.status, ["in-review", "selected"]),
          exceptSubmission ? ne(submission.id, exceptSubmission) : undefined
        )
      )
      .limit(1),
  ]);
  if (listed || inReview) {
    throw conflict(SLUG_TAKEN);
  }
};

// Reads the link on GitHub and refuses what can't be submitted; nothing is stored.
const inspectSource = async (db: Database, token: string, link: GithubLink) => {
  const { check, ref, path } = await checkSource(link, token);
  // A branch may be named like a hex string; only a link to the commit itself is refused.
  const linksCommit =
    COMMIT_REF.test(ref) &&
    check.commit.toLowerCase().startsWith(ref.toLowerCase());
  if (check.source === "fork-branch" && linksCommit) {
    throw badRequest(LINK_THE_BRANCH);
  }
  const key = sourceKey({ ...link, ref, path, source: check.source });
  await assertNewSource(db, { key, owner: link.owner, repo: link.repo, check });
  return { check, ref, path, key };
};

const linkFrom = (url: string) => {
  const link = parseGithubLink(url);
  if (!link) {
    throw badRequest("That isn't a GitHub link.");
  }
  return link;
};

const createSubmission = async (
  db: Database,
  token: string,
  userId: string,
  input: SubmitInput
) => {
  const link = linkFrom(input.url);
  const { check, ref, path, key } = await inspectSource(db, token, link);
  const view = link.view === "blob" ? "blob" : "tree";
  const location = encodePath(path ? `${ref}/${path}` : ref);
  const [created] = await db
    .insert(submission)
    .values({
      id: crypto.randomUUID(),
      userId,
      owner: link.owner,
      repo: link.repo,
      ref,
      path,
      sourceUrl: `https://github.com/${link.owner}/${link.repo}/${view}/${location}`,
      sourceKey: key,
      title: input.title,
      description: input.description,
      slug: input.slug,
      kind: input.kind,
      replaces: replacesFor(input.kind, input.replaces),
      check,
    })
    .returning()
    .catch((error: unknown) => {
      throw takenSlugError(error);
    });
  return created;
};

export const submissionRouter = router({
  mine: protectedProcedure.query(async ({ ctx }) => {
    const rows = await ctx.db
      .select()
      .from(submission)
      .where(eq(submission.userId, ctx.session.user.id))
      .orderBy(desc(submission.createdAt));
    // The header asks on every page: the queue is only read for someone waiting in it.
    const positions = rows.some(isQueued) ? await queuePositions(ctx.db) : null;
    return rows.map((row) => ({
      ...row,
      queuePosition: positions?.get(row.id) ?? null,
    }));
  }),

  // What the submit form tells the author before they send.
  queue: protectedProcedure.query(async ({ ctx }) => {
    const userId = ctx.session.user.id;
    const [inReview, nextPosition] = await Promise.all([
      inReviewCount(ctx.db, userId),
      nextQueuePosition(ctx.db, userId),
    ]);
    return { inReview, nextPosition };
  }),

  byId: protectedProcedure
    .input(z.object({ id: z.string() }))
    .query(async ({ ctx, input }) => {
      const [row] = await ctx.db
        .select()
        .from(submission)
        .where(
          and(
            eq(submission.id, input.id),
            eq(submission.userId, ctx.session.user.id)
          )
        );
      if (!row) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "This submission doesn't exist.",
        });
      }
      const positions = isQueued(row) ? await queuePositions(ctx.db) : null;
      return { ...row, queuePosition: positions?.get(row.id) ?? null };
    }),

  // The submit form's first step: what frontend.json says, to fill in the details.
  inspect: protectedProcedure
    .input(linkInput)
    .mutation(async ({ ctx, input }) => {
      const link = linkFrom(input.url);
      await assertUnderCeiling(ctx.db, ctx.session.user.id);
      await assertLinkCheckAllowed(ctx.linkCheckLimiter, ctx.session.user.id);
      const { check } = await inspectSource(ctx.db, ctx.github.token, link);
      const declared = check.manifest?.kind;
      return {
        title: check.manifest?.title ?? "",
        description: check.manifest?.description ?? "",
        slug: check.manifest?.slug ?? "",
        kind: declared ? kindOfManifest[declared] : null,
        replaces: check.manifest?.replaces ?? [],
      };
    }),

  create: protectedProcedure
    .input(submitInput)
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.session.user.id;
      linkFrom(input.url);
      await assertUnderCeiling(ctx.db, userId);
      await assertSlugFree(ctx.db, input.slug);
      await assertLinkCheckAllowed(ctx.linkCheckLimiter, userId);
      const created = await createSubmission(
        ctx.db,
        ctx.github.token,
        userId,
        input
      );
      await startCaptures(ctx.db, ctx.github);
      return created;
    }),

  // Until it's listed; a listing is edited through listing.update.
  update: protectedProcedure
    .input(
      z
        .object({ id: z.string() })
        .extend(submissionFields.shape)
        .extend({ slug: submissionFields.shape.slug.optional() })
    )
    .mutation(async ({ ctx, input }) => {
      const pending = and(
        eq(submission.id, input.id),
        eq(submission.userId, ctx.session.user.id),
        eq(submission.status, "in-review"),
        isNull(submission.frontendSlug)
      );
      const listedNow = new TRPCError({
        code: "NOT_FOUND",
        message: "This submission is listed now. Edit its listing instead.",
      });
      // Its own listing would otherwise read as a taken slug.
      const [current] = await ctx.db
        .select({ id: submission.id })
        .from(submission)
        .where(pending);
      if (!current) {
        throw listedNow;
      }
      if (input.slug) {
        await assertSlugFree(ctx.db, input.slug, input.id);
      }
      const [updated] = await ctx.db
        .update(submission)
        .set({
          title: input.title,
          description: input.description,
          kind: input.kind,
          replaces: replacesFor(input.kind, input.replaces),
          // Left out, a submission sent before slugs keeps getting one from its title.
          ...(input.slug ? { slug: input.slug } : {}),
        })
        .where(pending)
        .returning()
        .catch((error: unknown) => {
          throw takenSlugError(error);
        });
      if (!updated) {
        throw listedNow;
      }
      return updated;
    }),

  // Only a failed submission: one in progress is still on its way to a listing.
  remove: protectedProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const [removed] = await ctx.db
        .delete(submission)
        .where(
          and(
            eq(submission.id, input.id),
            eq(submission.userId, ctx.session.user.id),
            eq(submission.status, "not-selected"),
            isNull(submission.frontendSlug)
          )
        )
        .returning({ id: submission.id });
      if (!removed) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Only a submission whose preview failed can be deleted.",
        });
      }
      return removed;
    }),
});
