import { refreshListings } from "@swapui/api/refresh-listing";
import { createFileRoute } from "@tanstack/react-router";

import { isRunnerRequest } from "@/lib/runner-token";
import { getDb, githubAccess } from "@/services";

const headers = { "cache-control": "no-store" };

// The scheduled refresh workflow calls this to follow listings' sources and recapture stale covers.
export const Route = createFileRoute("/api/refresh")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!isRunnerRequest(request)) {
          return Response.json(
            { error: "Unauthorized." },
            { status: 401, headers }
          );
        }
        const report = await refreshListings(getDb(), githubAccess());
        return Response.json(report, { headers });
      },
    },
  },
});
