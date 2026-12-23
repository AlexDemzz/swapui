import { setTimeout as wait } from "node:timers/promises";

import type { Database } from "@swapui/db";
import { frontendAreas, visibleCoverStates } from "@swapui/db/catalog-values";
import type { FrontendKind, InstallFiles } from "@swapui/db/catalog-values";
import {
  frontend,
  frontendConflict,
  installDay,
} from "@swapui/db/schema/catalog";
import { TRPCError } from "@trpc/server";
import {
  and,
  desc,
  eq,
  getColumns,
  inArray,
  isNotNull,
  isNull,
  or,
  sql,
} from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import { z } from "zod";

import { utcDay } from "../capture";
import { publicProcedure, router } from "../index";
import { planFor } from "../install-plan";
import { checkBudget, refreshSource } from "../refresh-listing";
import {
  compatRelease,
  currentRelease,
  releaseStatus,
  withReleaseStatus,
} from "../release-status";

const slug = z.string().min(1).max(120);
const slugInput = z.object({ slug });
const MAX_PIECES = 8;
// How long an install waits for its listings' sources to be checked.
const INSTALL_REFRESH_DEADLINE_MS = 8000;

const slugsInput = z.object({ slugs: z.array(slug).min(1).max(MAX_PIECES) });
// In the catalog: its preview is ready and its author hasn't taken it down.
const listed = and(
  inArray(frontend.coverState, [...visibleCoverStates]),
  isNull(frontend.removedAt)
);

// Lets the install API tell the CLI which slugs left the catalog, so it can offer to drop them.
export class MissingListingsError extends Error {
  readonly slugs: string[];
  constructor(slugs: string[]) {
    super(`Not in the catalog: ${slugs.join(", ")}.`);
    this.name = "MissingListingsError";
    this.slugs = slugs;
  }
}

// The builder's single-pick steps, and the kind each one picks.
const slotSteps = {
  theme: "whole-ui",
  layout: "layout",
} as const satisfies Record<string, FrontendKind>;
type SlotStep = keyof typeof slotSteps;
const isSlotStep = (step: string): step is SlotStep => step in slotSteps;

const POPULAR_DAYS = 30;
const DAY_MS = 86_400_000;

// The swapui CLI reports a finished install through POST /api/install/<spec>.
export const countInstall = async (db: Database, slugs: string[]) => {
  const rows = await db
    .select({ slug: frontend.slug })
    .from(frontend)
    .where(and(inArray(frontend.slug, [...new Set(slugs)]), listed));
  const counted = rows.map((row) => row.slug);
  if (counted.length === 0) {
    return;
  }
  const day = utcDay();
  await db.batch([
    db
      .update(frontend)
      .set({ installs: sql`${frontend.installs} + 1` })
      .where(inArray(frontend.slug, counted)),
    db
      .insert(installDay)
      .values(counted.map((entry) => ({ slug: entry, day, installs: 1 })))
      .onConflictDoUpdate({
        target: [installDay.slug, installDay.day],
        set: { installs: sql`${installDay.installs} + 1` },
      }),
  ]);
};

// Installs over the last 30 UTC days, today included.
const recentInstalls = () => {
  const since = utcDay(new Date(Date.now() - (POPULAR_DAYS - 1) * DAY_MS));
  return sql<number>`coalesce((select sum(${installDay.installs}) from ${installDay} where ${installDay.slug} = ${frontend.slug} and ${installDay.day} >= ${since}), 0)`.mapWith(
    Number
  );
};

// What the refresh keeps for itself stays out of the catalog, and so does why a listing doesn't
// work on a release or can't take its source's last push, which only its author sees.
const {
  sourceCheck: _sourceCheck,
  sourceHead: _sourceHead,
  brokenReason: _brokenReason,
  sourceError: _sourceError,
  ...tableColumns
} = getColumns(frontend);
const catalogColumns = {
  ...tableColumns,
  // When the commit that installs passed the checks; null for listings that never moved.
  checkedAt: sql<
    string | null
  >`json_extract(${frontend.sourceCheck}, '$.checkedAt')`,
  // The places its files come from, when it's assembled from several.
  install: sql`json_extract(${frontend.sourceCheck}, '$.install')`.mapWith(
    (value): InstallFiles | null => JSON.parse(String(value))
  ),
};

// Only the pairs checked on the release the last compat run targeted.
const conflictsAmong = async (db: Database, where: SQL | undefined) => {
  const release = await compatRelease(db);
  if (!release) {
    return [];
  }
  return db
    .select({ a: frontendConflict.a, b: frontendConflict.b })
    .from(frontendConflict)
    .where(and(eq(frontendConflict.t3Version, release), where));
};

export const frontendRouter = router({
  list: publicProcedure.query(async ({ ctx }) =>
    withReleaseStatus(
      ctx.db,
      await ctx.db
        .select({ ...catalogColumns, recentInstalls: recentInstalls() })
        .from(frontend)
        .where(listed)
        .orderBy(desc(frontend.addedAt), frontend.slug)
    )
  ),

  // The builder's options for one step, minus what conflicts with the current picks.
  // A Theme or a Layout replaces the current one, so it only has to work with the rest.
  available: publicProcedure
    .input(
      z.object({
        step: z.union([
          z.literal("theme"),
          z.literal("layout"),
          z.enum(frontendAreas),
        ]),
        picks: z.array(slug).max(MAX_PIECES),
      })
    )
    .query(async ({ ctx, input }) => {
      const { step } = input;
      const slotKind = isSlotStep(step) ? slotSteps[step] : null;
      const ofStep = isSlotStep(step)
        ? eq(frontend.kind, slotSteps[step])
        : and(eq(frontend.kind, "component"), eq(frontend.area, step));
      const options = await ctx.db
        .select({ slug: frontend.slug })
        .from(frontend)
        .where(and(listed, isNotNull(frontend.changedFiles), ofStep))
        .orderBy(desc(frontend.addedAt), frontend.slug);
      if (input.picks.length === 0) {
        return options.map((option) => option.slug);
      }
      const [picked, conflicts] = await Promise.all([
        ctx.db
          .select({ slug: frontend.slug, kind: frontend.kind })
          .from(frontend)
          .where(inArray(frontend.slug, input.picks)),
        conflictsAmong(
          ctx.db,
          or(
            inArray(frontendConflict.a, input.picks),
            inArray(frontendConflict.b, input.picks)
          )
        ),
      ]);
      const against = new Set(
        picked.filter((pick) => pick.kind !== slotKind).map((pick) => pick.slug)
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
      .select(catalogColumns)
      .from(frontend)
      .where(and(eq(frontend.slug, input.slug), listed));
    if (!row) {
      throw new TRPCError({
        code: "NOT_FOUND",
        message: "This frontend doesn't exist.",
      });
    }
    return {
      ...row,
      release: releaseStatus(row, await currentRelease(ctx.db)),
    };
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
        const cause = new MissingListingsError(missing);
        throw new TRPCError({
          code: "NOT_FOUND",
          message: cause.message,
          cause,
        });
      }
      const conflicts = await conflictsAmong(
        ctx.db,
        and(
          inArray(frontendConflict.a, slugs),
          inArray(frontendConflict.b, slugs)
        )
      );
      const conflictsOf = (wanted: string) =>
        conflicts.flatMap(({ a, b }) => {
          if (a === wanted) {
            return [b];
          }
          return b === wanted ? [a] : [];
        });
      // Past the deadline, or if the check fails, the install takes the commit each listing has.
      const budget = checkBudget();
      const deadline = new AbortController();
      const current = await Promise.all(
        rows.map((row) =>
          Promise.race([
            refreshSource(ctx.db, ctx.github.token, row, budget).catch(
              () => row
            ),
            wait(INSTALL_REFRESH_DEADLINE_MS, row, {
              signal: deadline.signal,
            }).catch(() => row),
          ])
        )
      ).finally(() => deadline.abort());
      return current
        .map((row) => planFor(row, conflictsOf(row.slug)))
        .toSorted((a, b) => slugs.indexOf(a.slug) - slugs.indexOf(b.slug));
    }),
});
