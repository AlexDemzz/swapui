import { defineRelationsPart, sql } from "drizzle-orm";
import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

import {
  coverStates,
  frontendAreas,
  frontendKinds,
  frontendScopes,
  submissionStatuses,
} from "../catalog-values";
import type { ReplaceableArea, SubmissionCheck } from "../catalog-values";
import { user } from "./auth";

const createdAt = () =>
  integer("created_at", { mode: "timestamp_ms" })
    .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
    .notNull();

export const frontend = sqliteTable(
  "frontend",
  {
    slug: text("slug").primaryKey(),
    title: text("title").notNull(),
    description: text("description").notNull(),
    // Declared by the author, or suggested by the first capture; a recapture never changes it.
    kind: text("kind", { enum: frontendKinds }).notNull(),
    area: text("area", { enum: frontendAreas }).notNull(),
    // The areas a Layout's author says it takes over, so the builder and the CLI can say so.
    replaces: text("replaces", { mode: "json" }).$type<ReplaceableArea[]>(),
    scope: text("scope", { enum: frontendScopes }).notNull(),
    authorHandle: text("author_handle").notNull(),
    // GitHub's numeric user id: handles change, ids don't. A GitHub sign-in with this id owns the listing.
    authorGithubId: text("author_github_id"),
    coverUrl: text("cover_url"),
    coverState: text("cover_state", { enum: coverStates })
      .default("placeholder")
      .notNull(),
    sourceUrl: text("source_url"),
    // One listing per source: owner/repo@ref for a fork branch, owner/repo/path for patches.
    sourceKey: text("source_key"),
    // The newest commit of the source that passed the submission checks: what installs get.
    commitSha: text("commit_sha"),
    // The commit the cover was captured from; behind commitSha until the refresh recaptures it.
    coverCommit: text("cover_commit"),
    // When the source was last checked for a newer commit.
    sourceCheckedAt: integer("source_checked_at", { mode: "timestamp_ms" }),
    // The source's head commit at that check: a check only runs again once it changes.
    sourceHead: text("source_head"),
    // When that head was committed: the "Last update" on cards. Null until a check reads it, and
    // once the source is gone.
    sourceCommittedAt: integer("source_committed_at", { mode: "timestamp_ms" }),
    // Why the source's head can't install, shown to its author; the listing keeps its commit.
    sourceError: text("source_error"),
    // The submission check of commitSha, which a recapture builds from.
    sourceCheck: text("source_check", {
      mode: "json",
    }).$type<SubmissionCheck>(),
    // The T3 Code release the cover was built on: what the listing was last verified on.
    builtFor: text("built_for"),
    // A T3 Code release the listing's commit doesn't apply or build on, from the compat sweep or a
    // failed recapture on that release. Cleared when the commit moves or a recapture of it succeeds.
    brokenOn: text("broken_on"),
    // Why, shown to the author only.
    brokenReason: text("broken_reason"),
    // When the compat run that last tested this listing against every other one read the catalog.
    // A report read earlier never changes this listing's pairs.
    conflictsCheckedAt: integer("conflicts_checked_at", {
      mode: "timestamp_ms",
    }),
    changedFiles: text("changed_files", { mode: "json" }).$type<string[]>(),
    // Diff URLs resolved when the frontend was accepted, so installs don't call the GitHub API.
    patchUrls: text("patch_urls", { mode: "json" }).$type<string[]>(),
    installs: integer("installs").default(0).notNull(),
    addedAt: integer("added_at", { mode: "timestamp_ms" }).notNull(),
    // Set when the author takes the listing down; it leaves the catalog at once.
    removedAt: integer("removed_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
  },
  (table) => [
    index("frontend_added_at_idx").on(table.addedAt),
    index("frontend_author_github_id_idx").on(table.authorGithubId),
    uniqueIndex("frontend_source_key_idx").on(table.sourceKey),
  ]
);

// The T3 Code releases Swapui has built on or swept. The newest is the one listings are
// verified against.
export const t3Release = sqliteTable("t3_release", {
  version: text("version").primaryKey(),
  // When a compat run on this release last reported; conflicts are read for the newest such release.
  compatAt: integer("compat_at", { mode: "timestamp_ms" }),
  // When the compat sweep of every listing on this release reported; null until it does.
  sweptAt: integer("swept_at", { mode: "timestamp_ms" }),
  createdAt: createdAt(),
});

// Two listings whose patches don't apply together on the target T3 Code release.
// Only conflicts are stored: every other pair is compatible. Slugs are in alphabetical order (a < b).
export const frontendConflict = sqliteTable(
  "frontend_conflict",
  {
    a: text("a")
      .notNull()
      .references(() => frontend.slug, { onDelete: "cascade" }),
    b: text("b")
      .notNull()
      .references(() => frontend.slug, { onDelete: "cascade" }),
    t3Version: text("t3_version").notNull(),
    checkedAt: integer("checked_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.a, table.b] }),
    index("frontend_conflict_b_idx").on(table.b),
  ]
);

export const submission = sqliteTable(
  "submission",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    owner: text("owner").notNull(),
    repo: text("repo").notNull(),
    ref: text("ref").notNull().default(""),
    path: text("path").notNull().default(""),
    sourceUrl: text("source_url").notNull().default(""),
    // The frontend's sourceKey once it's listed.
    sourceKey: text("source_key").notNull().default(""),
    coverUrl: text("cover_url"),
    coverState: text("cover_state", { enum: coverStates })
      .default("pending")
      .notNull(),
    title: text("title").notNull(),
    // Null on submissions sent before the form asked for one.
    description: text("description"),
    // The slug the author picked; null on submissions sent before they could.
    slug: text("slug"),
    // The kind the author declared; null lets the capture suggest one.
    kind: text("kind", { enum: frontendKinds }),
    replaces: text("replaces", { mode: "json" }).$type<ReplaceableArea[]>(),
    status: text("status", { enum: submissionStatuses })
      .default("in-review")
      .notNull(),
    check: text("check", { mode: "json" }).$type<SubmissionCheck>().notNull(),
    reviewerNote: text("reviewer_note"),
    // When the capture runner took the job; a job older than the timeout counts as failed.
    captureStartedAt: integer("capture_started_at", { mode: "timestamp_ms" }),
    // The listing this submission became once its cover was generated.
    frontendSlug: text("frontend_slug"),
    // Set on a recapture: the listing whose cover it replaces once it succeeds.
    updatesSlug: text("updates_slug"),
    // Set on a release recapture: the T3 Code release it verifies the listing on.
    forRelease: text("for_release"),
    createdAt: createdAt(),
  },
  (table) => [
    // Also when each user was last served, which orders the capture queue.
    index("submission_user_capture_idx").on(
      table.userId,
      table.captureStartedAt
    ),
    // Queued and running captures.
    index("submission_pending_idx").on(
      table.coverState,
      table.captureStartedAt
    ),
    // Captures started today, against the daily safety net.
    index("submission_capture_started_idx").on(table.captureStartedAt),
    index("submission_updates_slug_idx").on(table.updatesSlug),
    // One recapture of a listing in progress at a time.
    uniqueIndex("submission_recapture_in_review_idx")
      .on(table.updatesSlug)
      .where(sql`${table.status} = 'in-review'`),
    // A chosen slug stays reserved from submit until its listing holds it.
    uniqueIndex("submission_slug_active_idx")
      .on(table.slug)
      .where(sql`${table.status} in ('in-review', 'selected')`),
  ]
);

// Captures queued per UTC day and user. Only the refresh draws from it, for its recapture budget.
export const captureUsage = sqliteTable(
  "capture_usage",
  {
    day: text("day").notNull(),
    userId: text("user_id").notNull(),
    captures: integer("captures").default(0).notNull(),
  },
  (table) => [primaryKey({ columns: [table.day, table.userId] })]
);

// Installs per listing and UTC day, so Popular can rank by the last 30 days.
export const installDay = sqliteTable(
  "install_day",
  {
    slug: text("slug")
      .notNull()
      .references(() => frontend.slug, { onDelete: "cascade" }),
    day: text("day").notNull(),
    installs: integer("installs").default(0).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.slug, table.day] }),
    index("install_day_day_idx").on(table.day),
  ]
);

export const catalogRelations = defineRelationsPart(
  { user, submission },
  (r) => ({
    submission: {
      user: r.one.user({ from: r.submission.userId, to: r.user.id }),
    },
  })
);
