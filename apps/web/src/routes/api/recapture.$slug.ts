import { startCaptures } from "@swapui/api/capture";
import { recaptureListing } from "@swapui/api/refresh-listing";
import { createFileRoute } from "@tanstack/react-router";

import { isRunnerRequest } from "@/lib/runner-token";
import { getDb, githubAccess } from "@/services";

const headers = { "cache-control": "no-store" };

const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers });

// Captures a listing again now, for the recapture workflow: its demo script changed.
export const Route = createFileRoute("/api/recapture/$slug")({
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        if (!isRunnerRequest(request)) {
          return reply({ error: "Unauthorized." }, 401);
        }
        const db = getDb();
        const outcome = await recaptureListing(db, params.slug);
        if (outcome === "not-found") {
          return reply({ error: "No listing to capture has this slug." }, 404);
        }
        if (outcome === "in-progress") {
          return reply(
            { error: "A recapture of this listing is in progress." },
            409
          );
        }
        await startCaptures(db, githubAccess());
        return reply({ queued: params.slug });
      },
    },
  },
});
