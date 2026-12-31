import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

// The local D1 database that alchemy dev serves the app from.
const D1_DIR = fileURLToPath(
  new URL(
    "../../../../packages/infra/.alchemy/local/d1/cloudflare-runtime-D1DatabaseObject/",
    import.meta.url
  )
);
const WEB_ENV = fileURLToPath(new URL("../../.env", import.meta.url));

export const SESSION_COOKIE = "better-auth.session_token";
const SESSION_TTL_MS = 60 * 60 * 1000;
// Sorts fixture listings after every catalog listing, so they never lead the feed.
const FIXTURE_ADDED_AT = Date.UTC(2020, 0, 1);

const databasePath = () => {
  if (process.env.E2E_D1_PATH) {
    return process.env.E2E_D1_PATH;
  }
  const files = readdirSync(D1_DIR).filter(
    (file) => file.endsWith(".sqlite") && file !== "metadata.sqlite"
  );
  if (files.length !== 1) {
    throw new Error(
      `Expected one D1 database in ${D1_DIR}, found ${files.length}. Set E2E_D1_PATH.`
    );
  }
  return `${D1_DIR}${files[0]}`;
};

const withDb = <T>(run: (db: DatabaseSync) => T): T => {
  const db = new DatabaseSync(databasePath(), { timeout: 10_000 });
  // The app doesn't wait for a locked database, it fails with SQLITE_BUSY. Not waiting for the disk
  // keeps each write, and so its lock, as short as possible.
  db.exec("pragma synchronous = off");
  try {
    return run(db);
  } finally {
    db.close();
  }
};

const authSecret = () => {
  const secret = parseEnv(readFileSync(WEB_ENV, "utf-8")).BETTER_AUTH_SECRET;
  if (!secret) {
    throw new Error("BETTER_AUTH_SECRET is missing from apps/web/.env");
  }
  return secret;
};

// better-call signs cookies as `<value>.<base64 HMAC-SHA256>`, URL-encoded.
const signedToken = (token: string) =>
  encodeURIComponent(
    `${token}.${createHmac("sha256", authSecret()).update(token).digest("base64")}`
  );

export const uniqueId = (prefix: string) =>
  `${prefix}-${randomBytes(5).toString("hex")}`;

export interface TestUser {
  id: string;
  name: string;
  githubId: string | null;
  /** The signed session cookie value. */
  cookie: string;
}

export const createUser = ({
  github,
  twitter,
  sessionAgeMs = 0,
}: {
  github?: string;
  twitter?: string;
  /** How long ago the session was created; Better Auth only deletes accounts from fresh ones. */
  sessionAgeMs?: number;
}): TestUser => {
  const id = uniqueId("e2e-user");
  const name = `E2E ${id}`;
  const token = randomBytes(24).toString("base64url");
  const now = Date.now();
  withDb((db) => {
    db.prepare(
      "insert into user (id, name, email, email_verified, created_at, updated_at) values (?, ?, ?, 1, ?, ?)"
    ).run(id, name, `${id}@e2e.test`, now, now);
    const addAccount = db.prepare(
      "insert into account (id, account_id, provider_id, user_id, created_at, updated_at) values (?, ?, ?, ?, ?, ?)"
    );
    if (github) {
      addAccount.run(`${id}-github`, github, "github", id, now, now);
    }
    if (twitter) {
      addAccount.run(`${id}-twitter`, twitter, "twitter", id, now, now);
    }
    db.prepare(
      "insert into session (id, token, user_id, expires_at, created_at, updated_at) values (?, ?, ?, ?, ?, ?)"
    ).run(
      `${id}-session`,
      token,
      id,
      now + SESSION_TTL_MS,
      now - sessionAgeMs,
      now - sessionAgeMs
    );
  });
  return { id, name, githubId: github ?? null, cookie: signedToken(token) };
};

export const deleteUser = (userId: string) =>
  withDb((db) => {
    for (const table of ["submission", "capture_usage", "session", "account"]) {
      db.prepare(`delete from ${table} where user_id = ?`).run(userId);
    }
    db.prepare("delete from user where id = ?").run(userId);
  });

export interface FixtureListing {
  slug: string;
  title: string;
}

export const createListing = ({
  githubId,
  removed = false,
  committedAt = null,
  changedFiles = null,
  builtFor = "1.0.0",
  brokenOn = null,
  coverIsCurrent = false,
}: {
  githubId: string;
  removed?: boolean;
  /** When its source's newest commit was made; null until a refresh reads it. */
  committedAt?: Date | null;
  /** The builder only offers listings whose changed files are known. */
  changedFiles?: string[] | null;
  /** The T3 Code version its last capture ran on. */
  builtFor?: string | null;
  brokenOn?: string | null;
  /** Whether that capture built the commit that installs. */
  coverIsCurrent?: boolean;
}): FixtureListing => {
  const slug = uniqueId("e2e-listing");
  const title = `E2E fixture ${slug.slice(-10)}`;
  const commit = "0".repeat(40);
  withDb((db) =>
    db
      .prepare(
        `insert into frontend (slug, title, description, kind, area, scope, author_handle, author_github_id,
          cover_url, cover_state, source_url, commit_sha, built_for, patch_urls, added_at, removed_at,
          source_committed_at, changed_files, broken_on, cover_commit)
         values (?, ?, ?, 'component', 'home', 'web-only', 'e2e-bot', ?, '/generated/usage-rings.png', 'generated',
          ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        slug,
        title,
        "A listing the end-to-end suite creates and deletes.",
        githubId,
        `https://github.com/e2e-bot/${slug}`,
        commit,
        builtFor,
        JSON.stringify([
          `https://raw.githubusercontent.com/e2e-bot/${slug}/${commit}/frontend.patch`,
        ]),
        FIXTURE_ADDED_AT,
        removed ? Date.now() : null,
        committedAt?.getTime() ?? null,
        changedFiles && JSON.stringify(changedFiles),
        brokenOn,
        coverIsCurrent ? commit : null
      )
  );
  return { slug, title };
};

export const restoreListing = (slug: string) =>
  withDb((db) =>
    db.prepare("update frontend set removed_at = null where slug = ?").run(slug)
  );

export const deleteListing = (slug: string) =>
  withDb((db) => db.prepare("delete from frontend where slug = ?").run(slug));

// Conflicts are read for the newest release a compat run reported on. No run has reported on a fresh
// database, so its newest release counts as checked until the cleanup.
const checkedRelease = (db: DatabaseSync) => {
  const releases = db
    .prepare("select version, compat_at from t3_release")
    .all() as { version: string; compat_at: number | null }[];
  const newestFirst = releases.toSorted((a, b) =>
    b.version.localeCompare(a.version, "en", { numeric: true })
  );
  const checked = newestFirst.find((release) => release.compat_at !== null);
  const version = (checked ?? newestFirst[0])?.version;
  if (!version) {
    throw new Error("The local database has no T3 Code release.");
  }
  return { version, markedHere: !checked };
};

const setChecked = (db: DatabaseSync, version: string, at: number | null) =>
  db
    .prepare("update t3_release set compat_at = ? where version = ?")
    .run(at, version);

// Records that two listings' patches don't apply together; returns a cleanup.
export const recordConflict = (first: string, second: string) => {
  const [a, b] = [first, second].toSorted();
  const now = Date.now();
  const { version, markedHere } = withDb((db) => {
    const release = checkedRelease(db);
    if (release.markedHere) {
      setChecked(db, release.version, now);
    }
    db.prepare(
      "insert or replace into frontend_conflict (a, b, t3_version, checked_at) values (?, ?, ?, ?)"
    ).run(a, b, release.version, now);
    return release;
  });
  return () =>
    withDb((db) => {
      db.prepare("delete from frontend_conflict where a = ? and b = ?").run(
        a,
        b
      );
      if (markedHere) {
        setChecked(db, version, null);
      }
    });
};

export const listingRemovedAt = (slug: string) =>
  withDb(
    (db) =>
      db.prepare("select removed_at from frontend where slug = ?").get(slug) as
        | { removed_at: number | null }
        | undefined
  )?.removed_at ?? null;

export const installCount = (slug: string) =>
  withDb(
    (db) =>
      db.prepare("select installs from frontend where slug = ?").get(slug) as
        | { installs: number }
        | undefined
  )?.installs;

const DAY_MS = 86_400_000;

/** Adds installs to a listing's count for the UTC day `daysAgo` days before today. */
export const recordInstalls = (
  slug: string,
  { daysAgo, installs }: { daysAgo: number; installs: number }
) => {
  const day = new Date(Date.now() - daysAgo * DAY_MS)
    .toISOString()
    .slice(0, 10);
  withDb((db) =>
    db
      .prepare(
        `insert into install_day (slug, day, installs) values (?, ?, ?)
         on conflict (slug, day) do update set installs = installs + excluded.installs`
      )
      .run(slug, day, installs)
  );
};

/** Catalog listings the feed shows, leaving out the suite's own fixtures. */
export const catalogListings = () =>
  withDb(
    (db) =>
      db
        .prepare(
          `select slug, title from frontend
           where cover_state = 'generated' and removed_at is null and slug not like 'e2e-%'
           order by added_at desc, slug`
        )
        .all() as unknown as FixtureListing[]
  );

export const submissionCount = (userId: string) =>
  withDb(
    (db) =>
      (
        db
          .prepare("select count(*) as n from submission where user_id = ?")
          .get(userId) as { n: number }
      ).n
  );

export type SubmissionKind = "queued" | "published" | "failed";

export interface SeededSubmission {
  id: string;
  title: string;
}

const submissionRows: Record<
  SubmissionKind,
  {
    title: string;
    status: string;
    coverState: string;
    coverUrl: string | null;
    frontendSlug: string | null;
    reviewerNote: string | null;
  }
> = {
  queued: {
    title: "Status board sidebar",
    status: "in-review",
    coverState: "pending",
    coverUrl: null,
    frontendSlug: null,
    reviewerNote: null,
  },
  // Listed as the `quiet` fixture listing, so it carries that listing's title.
  published: {
    title: "Quiet",
    status: "selected",
    coverState: "generated",
    coverUrl: "/generated/quiet.png",
    frontendSlug: "quiet",
    reviewerNote: null,
  },
  failed: {
    title: "Ledger sidebar",
    status: "not-selected",
    coverState: "failed",
    coverUrl: null,
    frontendSlug: null,
    reviewerNote: "The build failed: apps/web didn't compile (e2e note).",
  },
};

export const seedSubmissions = (
  userId: string
): Record<SubmissionKind, SeededSubmission> => {
  const check = JSON.stringify({
    source: "fork-branch",
    commit: "1234567890abcdef1234567890abcdef12345678",
    forkOf: "pingdotgg/t3code",
    patches: [],
    files: ["apps/web/src/index.css", "apps/web/src/main.tsx"],
    outsideWeb: [],
    manifest: null,
    checkedAt: new Date().toISOString(),
  });
  const kinds = Object.keys(submissionRows) as SubmissionKind[];
  const seeded = Object.fromEntries(
    kinds.map((kind) => [
      kind,
      { id: randomUUID(), title: submissionRows[kind].title },
    ])
  ) as Record<SubmissionKind, SeededSubmission>;
  withDb((db) => {
    const insert = db.prepare(
      `insert into submission (id, user_id, owner, repo, ref, path, source_url, cover_url, cover_state, title,
        status, "check", reviewer_note, capture_started_at, frontend_slug, created_at)
       values (?, ?, 'e2e-bot', 't3code', 'my-frontend', '', 'https://github.com/e2e-bot/t3code/tree/my-frontend',
        ?, ?, ?, ?, ?, ?, null, ?, ?)`
    );
    for (const [index, kind] of kinds.entries()) {
      const row = submissionRows[kind];
      insert.run(
        seeded[kind].id,
        userId,
        row.coverUrl,
        row.coverState,
        seeded[kind].title,
        row.status,
        check,
        row.reviewerNote,
        row.frontendSlug,
        Date.now() - index * 60_000
      );
    }
  });
  return seeded;
};

/** Queued submissions, as many as `count`, each from its own branch. */
export const seedQueuedSubmissions = (userId: string, count: number) => {
  const check = JSON.stringify({
    source: "fork-branch",
    commit: "1234567890abcdef1234567890abcdef12345678",
    forkOf: "pingdotgg/t3code",
    patches: [],
    files: ["apps/web/src/main.tsx"],
    outsideWeb: [],
    manifest: null,
    checkedAt: new Date().toISOString(),
  });
  withDb((db) => {
    const insert = db.prepare(
      `insert into submission (id, user_id, owner, repo, ref, path, source_url, cover_state, title, status, "check",
        created_at)
       values (?, ?, 'e2e-bot', 't3code', ?, '', ?, 'pending', ?, 'in-review', ?, ?)`
    );
    for (const index of Array.from({ length: count }, (_, at) => at)) {
      const ref = uniqueId("queued");
      insert.run(
        randomUUID(),
        userId,
        ref,
        `https://github.com/e2e-bot/t3code/tree/${ref}`,
        `E2E queued ${index + 1}`,
        check,
        Date.now() - index * 1000
      );
    }
  });
};

// The token the capture runner sends: the same value the app reads from apps/web/.env.
export const captureToken = () => {
  const token = parseEnv(readFileSync(WEB_ENV, "utf-8")).CAPTURE_TOKEN;
  if (!token) {
    throw new Error("CAPTURE_TOKEN is missing from apps/web/.env");
  }
  return token;
};

// The user recaptures belong to, seeded by a migration.
export const REFRESH_USER_ID = "swapui-refresh";

// A submission whose capture is running, as the runner finds it when it reports a cover. With
// updatesSlug, it's a recapture of that listing.
export const startRunningCapture = (
  user: Pick<TestUser, "id" | "githubId">,
  title: string,
  updatesSlug: string | null = null
) => {
  const id = randomUUID();
  const ref = uniqueId("branch");
  const check = JSON.stringify({
    source: "fork-branch",
    commit: "1234567890abcdef1234567890abcdef12345678",
    base: "abcdef1234567890abcdef1234567890abcdef12",
    ownerId: user.githubId,
    forkOf: "pingdotgg/t3code",
    patches: [],
    files: ["apps/web/src/components/Sidebar.tsx"],
    outsideWeb: [],
    manifest: null,
    checkedAt: new Date().toISOString(),
  });
  withDb((db) =>
    db
      .prepare(
        `insert into submission (id, user_id, owner, repo, ref, path, source_url, cover_state, title,
          status, "check", capture_started_at, source_key, updates_slug, created_at)
         values (?, ?, 'e2e-bot', 't3code', ?, '', ?, 'pending', ?, 'in-review', ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        user.id,
        ref,
        `https://github.com/e2e-bot/t3code/tree/${ref}`,
        title,
        check,
        Date.now(),
        `e2e-bot/t3code@${ref}`,
        updatesSlug,
        Date.now()
      )
  );
  return id;
};

export const deleteSubmission = (id: string) =>
  withDb((db) => db.prepare("delete from submission where id = ?").run(id));

export const listingCover = (slug: string) =>
  withDb(
    (db) =>
      db
        .prepare(
          `select cover_url as coverUrl, cover_commit as coverCommit, commit_sha as commitSha
           from frontend where slug = ?`
        )
        .get(slug) as
        | { coverUrl: string; coverCommit: string | null; commitSha: string }
        | undefined
  );

export const listingArea = (slug: string) =>
  withDb(
    (db) =>
      (
        db.prepare("select area from frontend where slug = ?").get(slug) as
          | { area: string }
          | undefined
      )?.area ?? null
  );
