import type { Database } from "@swapui/db";
import { account } from "@swapui/db/schema/auth";
import { frontend } from "@swapui/db/schema/catalog";
import { TRPCError } from "@trpc/server";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";

import { startCaptures } from "../capture";
import { protectedProcedure, router } from "../index";
import { assertLinkCheckAllowed } from "../link-checks";
import { areaForKind } from "../listing-area";
import { listingEditFields, replacesFor } from "../listing-input";
import { recaptureStates, refreshOwnListing } from "../refresh-listing";
import { withReleaseStatus } from "../release-status";

const slugInput = z.object({ slug: z.string().min(1).max(120) });

// A listing belongs to whoever signed in with, or linked, the GitHub account that published it.
const githubIdsOf = (db: Database, userId: string) =>
  db
    .select({ id: account.accountId })
    .from(account)
    .where(and(eq(account.userId, userId), eq(account.providerId, "github")));

const ownedBy = (db: Database, userId: string) =>
  inArray(frontend.authorGithubId, githubIdsOf(db, userId));

const notYours = () =>
  new TRPCError({
    code: "NOT_FOUND",
    message: "You have no listing with this name.",
  });

export const listingRouter = router({
  mine: protectedProcedure.query(async ({ ctx }) => {
    const userId = ctx.session.user.id;
    const [githubAccounts, listings, recaptures] = await Promise.all([
      githubIdsOf(ctx.db, userId),
      ctx.db
        .select()
        .from(frontend)
        .where(ownedBy(ctx.db, userId))
        .orderBy(desc(frontend.addedAt), frontend.slug),
      recaptureStates(
        ctx.db,
        ctx.db
          .select({ slug: frontend.slug })
          .from(frontend)
          .where(ownedBy(ctx.db, userId))
      ),
    ]);
    const withRelease = await withReleaseStatus(ctx.db, listings);
    return {
      githubLinked: githubAccounts.length > 0,
      listings: withRelease.map((listing) => ({
        ...listing,
        recapture: recaptures.get(listing.slug) ?? null,
      })),
    };
  }),

  refresh: protectedProcedure
    .input(slugInput)
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.session.user.id;
      const [listing] = await ctx.db
        .select()
        .from(frontend)
        .where(
          and(
            eq(frontend.slug, input.slug),
            isNull(frontend.removedAt),
            ownedBy(ctx.db, userId)
          )
        );
      if (!listing) {
        throw notYours();
      }
      await assertLinkCheckAllowed(ctx.linkCheckLimiter, userId);
      await refreshOwnListing(ctx.db, ctx.github.token, listing, userId);
      await startCaptures(ctx.db, ctx.github);
    }),

  update: protectedProcedure
    .input(slugInput.extend(listingEditFields.shape))
    .mutation(async ({ ctx, input }) => {
      const [updated] = await ctx.db
        .update(frontend)
        .set({
          title: input.title,
          description: input.description,
          kind: input.kind,
          area: areaForKind(input.kind),
          replaces: replacesFor(input.kind, input.replaces),
        })
        .where(
          and(
            eq(frontend.slug, input.slug),
            isNull(frontend.removedAt),
            ownedBy(ctx.db, ctx.session.user.id)
          )
        )
        .returning();
      if (!updated) {
        throw notYours();
      }
      return updated;
    }),

  remove: protectedProcedure
    .input(slugInput)
    .mutation(async ({ ctx, input }) => {
      const [removed] = await ctx.db
        .update(frontend)
        .set({ removedAt: sql`coalesce(${frontend.removedAt}, ${Date.now()})` })
        .where(
          and(
            eq(frontend.slug, input.slug),
            ownedBy(ctx.db, ctx.session.user.id)
          )
        )
        .returning();
      if (!removed) {
        throw notYours();
      }
      return removed;
    }),
});
