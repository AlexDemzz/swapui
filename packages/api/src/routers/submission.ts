import { submission } from "@swapui/db/schema/catalog";
import { TRPCError } from "@trpc/server";
import { and, count, desc, eq } from "drizzle-orm";
import { z } from "zod";

import { assertCaptureBudget, countCapture, startCaptures } from "../capture";
import { checkSource } from "../github";
import { protectedProcedure, router } from "../index";
import {
  MAX_IN_REVIEW,
  parseGithubLink,
  submitInput,
} from "../submission-input";

export const submissionRouter = router({
  mine: protectedProcedure.query(({ ctx }) =>
    ctx.db
      .select()
      .from(submission)
      .where(eq(submission.userId, ctx.session.user.id))
      .orderBy(desc(submission.createdAt))
  ),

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
      return row;
    }),

  create: protectedProcedure
    .input(submitInput)
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.session.user.id;
      const [pending] = await ctx.db
        .select({ inReview: count() })
        .from(submission)
        .where(
          and(eq(submission.userId, userId), eq(submission.status, "in-review"))
        );
      if ((pending?.inReview ?? 0) >= MAX_IN_REVIEW) {
        throw new TRPCError({
          code: "TOO_MANY_REQUESTS",
          message: `You already have ${MAX_IN_REVIEW} submissions in review. Send another once one is reviewed.`,
        });
      }

      await assertCaptureBudget(ctx.db, userId);

      const link = parseGithubLink(input.url);
      if (!link) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "That isn't a GitHub link.",
        });
      }
      const { check, ref, path, title } = await checkSource(link);
      const sourceUrl = `https://github.com/${link.owner}/${link.repo}/tree/${ref}${path ? `/${path}` : ""}`;

      const [duplicate] = await ctx.db
        .select({ id: submission.id })
        .from(submission)
        .where(
          and(
            eq(submission.userId, userId),
            eq(submission.sourceUrl, sourceUrl),
            eq(submission.status, "in-review")
          )
        );
      if (duplicate) {
        throw new TRPCError({
          code: "CONFLICT",
          message: "This frontend is already in review.",
        });
      }

      const [[created]] = await ctx.db.batch([
        ctx.db
          .insert(submission)
          .values({
            id: crypto.randomUUID(),
            userId,
            owner: link.owner,
            repo: link.repo,
            ref,
            path,
            sourceUrl,
            title,
            check,
          })
          .returning(),
        countCapture(ctx.db, userId),
      ]);
      await startCaptures(ctx.db, ctx.capture);
      return created;
    }),
});
