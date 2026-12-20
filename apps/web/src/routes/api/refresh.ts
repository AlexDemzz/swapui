import { createFileRoute } from "@tanstack/react-router";

import { refreshCatalog } from "@/lib/refresh";
import { isRunnerRequest } from "@/lib/runner-token";

const headers = { "cache-control": "no-store" };

// Runs the hourly refresh now, for the refresh workflow started by hand.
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
        const report = await refreshCatalog();
        return Response.json(report, { headers });
      },
    },
  },
});
