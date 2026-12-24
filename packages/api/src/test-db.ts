import { readFileSync, readdirSync } from "node:fs";

import { createClient } from "@libsql/client";
import type { Database } from "@swapui/db";
import { relations } from "@swapui/db/relations";
import { drizzle } from "drizzle-orm/libsql";

const MIGRATIONS = `${import.meta.dirname}/../../db/src/migrations/`;

// A commit as GitHub's API answers it.
export const githubCommit = (sha: string, date = "2026-12-01T00:00:00Z") => ({
  sha,
  commit: { committer: { date } },
});

// Rows a test writes right before one migration runs, as production data would be.
interface DataBefore {
  migration: string;
  sql: string;
}

// Every migration the app runs on D1, on an in-memory SQLite database.
export const migratedDb = async (before?: DataBefore) => {
  const client = createClient({ url: ":memory:" });
  const folders = readdirSync(MIGRATIONS).toSorted();
  for (const folder of folders) {
    if (before && folder.endsWith(before.migration)) {
      // oxlint-disable-next-line no-await-in-loop -- migrations run in order
      await client.executeMultiple(before.sql);
    }
    // oxlint-disable-next-line no-await-in-loop -- migrations run in order
    await client.executeMultiple(
      readFileSync(`${MIGRATIONS}${folder}/migration.sql`, "utf-8")
    );
  }
  return drizzle({ client, relations }) as unknown as Database;
};
