import { startCaptures } from "@swapui/api/capture";
import handler from "@tanstack/react-start/server-entry";

import { getDb, githubAccess } from "@/services";

interface ScheduledContext {
  waitUntil: (promise: Promise<unknown>) => void;
}

export default {
  fetch: handler.fetch,
  // The Cron Trigger: fails captures that never reported and starts queued ones, so the queue
  // moves even when no runner reports back and nobody submits.
  scheduled(_controller: unknown, _env: unknown, ctx: ScheduledContext) {
    ctx.waitUntil(startCaptures(getDb(), githubAccess()));
  },
};
