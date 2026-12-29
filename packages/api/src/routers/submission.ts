import type { Database } from "@swapui/db";
import { kindOfManifest } from "@swapui/db/catalog-values";
import type { InstallFiles, SubmissionCheck } from "@swapui/db/catalog-values";
import { account } from "@swapui/db/schema/auth";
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
import { checkSource, findInstall } from "../github";
import type { FoundInstall } from "../github";
import { protectedProcedure, router } from "../index";
import { assertLinkCheckAllowed } from "../link-checks";
import { replacesFor, submissionFields } from "../listing-input";
import type { GithubLink, SubmitInput } from "../submission-input";
import {
  ALREADY_LISTED,
  SLUG_TAKEN,
  encodePath,
  inspectInput,
  parseGithubLink,
  sourceKey,
  submitInput,
} from "../submission-input";
import { installFiles } from "../t3-frontend";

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

const isQueued = (
  row: Pick<typeof submission.$inferSelect, "coverState" | "captureStartedAt">
) => row.coverState === "pending" && row.captureStartedAt === null;

const conflict = (message: string) =>
  new TRPCError({ code: "CONFLICT", message });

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
const inspectSource = async (
  db: Database,
  token: string,
  link: GithubLink,
  install: InstallFiles | null = null
) => {
  const { check, ref, path } = await checkSource(link, token, install);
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

// Anyone can submit a repository as it is; saying which of its files make the frontend is up to
// its owner. An organization can't log in, so it says it in the repository.
const assertOwner = async (
  db: Database,
  userId: string,
  { owner, repo }: GithubLink,
  { id, isOrganization }: { id: string; isOrganization?: boolean }
) => {
  const name = `${owner}/${repo}`;
  if (isOrganization) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `Say which files to install in a frontend.json in ${name}, under "install".`,
    });
  }
  const [linked] = await db
    .select({ id: account.accountId })
    .from(account)
    .where(
      and(
        eq(account.userId, userId),
        eq(account.providerId, "github"),
        eq(account.accountId, id)
      )
    )
    .limit(1);
  if (!linked) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: `Log in with the GitHub account that owns ${name}.`,
    });
  }
};

const isBadRequest = (error: unknown): error is TRPCError =>
  error instanceof TRPCError && error.code === "BAD_REQUEST";

// Folders found beside a patch the link already installs are only a guess: anyone but the owner
// submits the link as it is.
const ownInstall = async (
  db: Database,
  userId: string,
  link: GithubLink,
  found: FoundInstall | null
) => {
  if (!found) {
    return null;
  }
  try {
    await assertOwner(db, userId, link, found.owner);
    return found;
  } catch (error) {
    if (found.linkHasPatch && error instanceof TRPCError) {
      return null;
    }
    throw error;
  }
};

const createSubmission = async (
  db: Database,
  token: string,
  userId: string,
  input: SubmitInput
) => {
  const link = linkFrom(input.url);
  const { check, ref, path, key } = await inspectSource(
    db,
    token,
    link,
    input.install
  );
  if (input.install && !check.manifest?.install && check.ownerId) {
    await assertOwner(db, userId, link, { id: check.ownerId });
  }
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
      .where(
        and(
          eq(submission.userId, ctx.session.user.id),
          // A recapture shows on its listing.
          isNull(submission.updatesSlug)
        )
      )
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
    .input(inspectInput)
    .mutation(async ({ ctx, input }) => {
      const link = linkFrom(input.url);
      await assertUnderCeiling(ctx.db, ctx.session.user.id);
      await assertLinkCheckAllowed(ctx.linkCheckLimiter, ctx.session.user.id);
      const { token } = ctx.github;
      const found = await ownInstall(
        ctx.db,
        ctx.session.user.id,
        link,
        await findInstall(link, token, input.patch)
      );
      let problem: string | null = null;
      let inspected: Awaited<ReturnType<typeof inspectSource>> | null = null;
      // Until its patch is chosen, there is nothing more to check.
      if (!found || found.install) {
        try {
          inspected = await inspectSource(ctx.db, token, link, found?.install);
        } catch (error) {
          // What swapUI found is a start: its author can still choose other files.
          if (!(found && isBadRequest(error))) {
            throw error;
          }
          problem = error.message;
        }
      }
      const manifest = inspected ? inspected.check.manifest : found?.manifest;
      return {
        title: manifest?.title ?? "",
        description: manifest?.description ?? "",
        slug: manifest?.slug ?? "",
        kind: manifest?.kind ? kindOfManifest[manifest.kind] : null,
        replaces: manifest?.replaces ?? [],
        choices: found
          ? {
              install: found.install,
              patches: found.patches,
              folders: found.folders,
              leftOut: found.leftOut,
              problem,
            }
          : null,
      };
    }),

  create: protectedProcedure
    // Null, or absent from a page opened before the form asked for it.
    .input(submitInput.extend({ install: installFiles.nullish() }))
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.session.user.id;
      linkFrom(input.url);
      await assertUnderCeiling(ctx.db, userId);
      await assertSlugFree(ctx.db, input.slug);
      await assertLinkCheckAllowed(ctx.linkCheckLimiter, userId);
      const created = await createSubmission(ctx.db, ctx.github.token, userId, {
        ...input,
        install: input.install ?? null,
      });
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

  // A failed submission is checked again at its branch's newest commit, then goes back in the queue.
  refresh: protectedProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.session.user.id;
      const failed = and(
        eq(submission.id, input.id),
        eq(submission.userId, userId),
        eq(submission.status, "not-selected"),
        isNull(submission.frontendSlug),
        isNull(submission.updatesSlug)
      );
      const notFailed = new TRPCError({
        code: "NOT_FOUND",
        message: "Only a submission whose preview failed can be refreshed.",
      });
      const [current] = await ctx.db.select().from(submission).where(failed);
      if (!current) {
        throw notFailed;
      }
      await assertUnderCeiling(ctx.db, userId);
      // Its slug was free to take while it had failed.
      if (current.slug) {
        await assertSlugFree(ctx.db, current.slug, current.id);
      }
      await assertLinkCheckAllowed(ctx.linkCheckLimiter, userId);
      const { check, ref, path, key } = await inspectSource(
        ctx.db,
        ctx.github.token,
        linkFrom(current.sourceUrl),
        current.check.install
      );
      const [queued] = await ctx.db
        .update(submission)
        .set({
          check,
          ref,
          path,
          sourceKey: key,
          status: "in-review",
          coverState: "pending",
          coverUrl: null,
          captureStartedAt: null,
          reviewerNote: null,
        })
        .where(failed)
        .returning()
        .catch((error: unknown) => {
          throw takenSlugError(error);
        });
      if (!queued) {
        throw notFailed;
      }
      await startCaptures(ctx.db, ctx.github);
      return queued;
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
