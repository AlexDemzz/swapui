import type { Database } from "@swapui/db";
import { frontend, submission } from "@swapui/db/schema/catalog";
import { TRPCError } from "@trpc/server";
import { and, count, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";

import {
  captureUsageToday,
  refundCapture,
  reserveCapture,
  startCaptures,
} from "../capture";
import { checkSource } from "../github";
import { protectedProcedure, router } from "../index";
import type { GithubLink } from "../submission-input";
import {
  MAX_IN_REVIEW,
  encodePath,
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

const conflict = (message: string) =>
  new TRPCError({ code: "CONFLICT", message });

// One listing per source: a removed listing stays taken, so its author can't relist it under a new slug.
const assertNewSource = async (
  db: Database,
  owner: string,
  repo: string,
  path: string
) => {
  const key = sourceKey(owner, repo, path);
  const [[listed], [inReview]] = await Promise.all([
    db
      .select({ slug: frontend.slug })
      .from(frontend)
      .where(eq(frontend.sourceKey, key))
      .limit(1),
    db
      .select({ id: submission.id })
      .from(submission)
      .where(
        and(
          eq(submission.status, "in-review"),
          eq(sql`lower(${submission.owner})`, owner.toLowerCase()),
          eq(sql`lower(${submission.repo})`, repo.toLowerCase()),
          eq(submission.path, path)
        )
      )
      .limit(1),
  ]);
  if (listed) {
    throw conflict("This frontend is already on swapui.");
  }
  if (inReview) {
    throw conflict("This frontend already has a preview in progress.");
  }
};

const createSubmission = async (
  db: Database,
  token: string,
  userId: string,
  link: GithubLink
) => {
  const { check, ref, path, title } = await checkSource(link, token);
  await assertNewSource(db, link.owner, link.repo, path);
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
      title,
      check,
    })
    .returning();
  return created;
};

export const submissionRouter = router({
  mine: protectedProcedure.query(async ({ ctx }) => {
    await startCaptures(ctx.db, ctx.github);
    return ctx.db
      .select()
      .from(submission)
      .where(eq(submission.userId, ctx.session.user.id))
      .orderBy(desc(submission.createdAt));
  }),

  allowance: protectedProcedure.query(async ({ ctx }) => {
    const userId = ctx.session.user.id;
    await startCaptures(ctx.db, ctx.github);
    const [inProgress, usage] = await Promise.all([
      inReviewCount(ctx.db, userId),
      captureUsageToday(ctx.db, userId),
    ]);
    return { sentToday: usage.mine, inProgress };
  }),

  byId: protectedProcedure
    .input(z.object({ id: z.string() }))
    .query(async ({ ctx, input }) => {
      await startCaptures(ctx.db, ctx.github);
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
      return row;
    }),

  create: protectedProcedure
    .input(submitInput)
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.session.user.id;
      const link = parseGithubLink(input.url);
      if (!link) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "That isn't a GitHub link.",
        });
      }
      await startCaptures(ctx.db, ctx.github);
      if ((await inReviewCount(ctx.db, userId)) >= MAX_IN_REVIEW) {
        throw new TRPCError({
          code: "TOO_MANY_REQUESTS",
          message: `You have ${MAX_IN_REVIEW} previews in progress. Send another once one of them is ready.`,
        });
      }

      const reservation = await reserveCapture(ctx.db, userId);
      const created = await createSubmission(
        ctx.db,
        ctx.github.token,
        userId,
        link
      ).catch(async (error: unknown) => {
        await refundCapture(ctx.db, reservation);
        throw error;
      });
      await startCaptures(ctx.db, ctx.github);
      return created;
    }),
});
