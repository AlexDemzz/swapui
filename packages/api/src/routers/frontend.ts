import type { Database } from "@swapui/db";
import { frontendAreas, visibleCoverStates } from "@swapui/db/catalog-values";
import { frontend, frontendConflict } from "@swapui/db/schema/catalog";
import { TRPCError } from "@trpc/server";
import {
  and,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  or,
  sql,
} from "drizzle-orm";
import { z } from "zod";

import { publicProcedure, router } from "../index";
import { planFor } from "../install-plan";

const slug = z.string().min(1).max(120);
const slugInput = z.object({ slug });
const MAX_PIECES = 8;
const slugsInput = z.object({ slugs: z.array(slug).min(1).max(MAX_PIECES) });
// In the catalog: its preview is ready and its author hasn't taken it down.
const listed = and(
  inArray(frontend.coverState, [...visibleCoverStates]),
  isNull(frontend.removedAt)
);

// The swapui CLI reports a finished install through POST /api/install/<spec>.
export const countInstall = (db: Database, slugs: string[]) =>
  db
    .update(frontend)
    .set({ installs: sql`${frontend.installs} + 1` })
    .where(and(inArray(frontend.slug, [...new Set(slugs)]), listed));

export const frontendRouter = router({
  list: publicProcedure.query(({ ctx }) =>
    ctx.db
      .select()
      .from(frontend)
      .where(listed)
      .orderBy(desc(frontend.addedAt), frontend.slug)
  ),

  // The builder's options for one step, minus what conflicts with the current picks.
  // A theme replaces the current one, so it only has to work with the components.
  available: publicProcedure
    .input(
      z.object({
        step: z.union([z.literal("theme"), z.enum(frontendAreas)]),
        picks: z.array(slug).max(MAX_PIECES),
      })
    )
    .query(async ({ ctx, input }) => {
      const options = await ctx.db
        .select({ slug: frontend.slug })
        .from(frontend)
        .where(
          and(
            listed,
            isNotNull(frontend.changedFiles),
            input.step === "theme"
              ? eq(frontend.kind, "whole-ui")
              : and(
                  eq(frontend.kind, "component"),
                  eq(frontend.area, input.step)
                )
          )
        )
        .orderBy(desc(frontend.addedAt), frontend.slug);
      if (input.picks.length === 0) {
        return options.map((option) => option.slug);
      }
      const [picked, conflicts] = await Promise.all([
        ctx.db
          .select({ slug: frontend.slug, kind: frontend.kind })
          .from(frontend)
          .where(inArray(frontend.slug, input.picks)),
        ctx.db
          .select({ a: frontendConflict.a, b: frontendConflict.b })
          .from(frontendConflict)
          .where(
            or(
              inArray(frontendConflict.a, input.picks),
              inArray(frontendConflict.b, input.picks)
            )
          ),
      ]);
      const against = new Set(
        picked
          .filter((pick) => input.step !== "theme" || pick.kind !== "whole-ui")
          .map((pick) => pick.slug)
      );
      const blocked = new Set<string>();
      for (const { a, b } of conflicts) {
        if (against.has(a)) {
          blocked.add(b);
        }
        if (against.has(b)) {
          blocked.add(a);
        }
      }
      return options
        .map((option) => option.slug)
        .filter((option) => !blocked.has(option));
    }),

  bySlug: publicProcedure.input(slugInput).query(async ({ ctx, input }) => {
    const [row] = await ctx.db
      .select()
      .from(frontend)
      .where(and(eq(frontend.slug, input.slug), listed));
    if (!row) {
      throw new TRPCError({
        code: "NOT_FOUND",
        message: "This frontend doesn't exist.",
      });
    }
    return row;
  }),

  // The CLI reads this before installing.
  installPlan: publicProcedure
    .input(slugsInput)
    .query(async ({ ctx, input }) => {
      const slugs = [...new Set(input.slugs)];
      const rows = await ctx.db
        .select()
        .from(frontend)
        .where(and(inArray(frontend.slug, slugs), listed));
      const bySlug = new Map(rows.map((row) => [row.slug, row]));
      const missing = slugs.filter((wanted) => !bySlug.has(wanted));
      if (missing.length > 0) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: `Not in the catalog: ${missing.join(", ")}.`,
        });
      }
      const plan = await Promise.all(
        rows.map((row) => planFor(row, ctx.github.token))
      );
      return plan.toSorted(
        (a, b) => slugs.indexOf(a.slug) - slugs.indexOf(b.slug)
      );
    }),
});
