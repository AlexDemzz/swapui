import { startCaptures } from "@swapui/api/capture";
import { compatReport, storeCompat } from "@swapui/api/compat";
import { queueReleaseRecaptures } from "@swapui/api/refresh-listing";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { isRunnerRequest } from "@/lib/runner-token";
import { getDb, githubAccess } from "@/services";

const headers = { "cache-control": "no-store" };
const MAX_BODY_BYTES = 1024 * 1024;
const REFUSED_STATUS = {
  "unknown-listings": 422,
  "older-release": 409,
} as const;

const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers });

// The capture workflows post what packages/capture/src/compat.mjs found: the listings whose
// patches don't apply together, which the builder and the CLI read. After a sweep of a release,
// the listings that apply on it and weren't built on it yet get a recapture there.
export const Route = createFileRoute("/api/compat")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!isRunnerRequest(request)) {
          return reply({ error: "Unauthorized." }, 401);
        }
        if (Number(request.headers.get("content-length")) > MAX_BODY_BYTES) {
          return reply({ error: "The report is too large." }, 413);
        }
        const report = compatReport.safeParse(
          await request.json().catch(() => null)
        );
        if (!report.success) {
          return reply({ error: z.prettifyError(report.error) }, 400);
        }
        const db = getDb();
        const result = await storeCompat(db, report.data);
        if ("error" in result) {
          return reply({ error: result.error }, REFUSED_STATUS[result.reason]);
        }
        if (report.data.only !== null) {
          return reply(result);
        }
        const recaptures = await queueReleaseRecaptures(
          db,
          report.data.t3Version
        );
        await startCaptures(db, githubAccess());
        return reply({ ...result, recaptures });
      },
    },
  },
});
