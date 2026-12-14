import { startCaptures } from "@swapui/api/capture";
import handler from "@tanstack/react-start/server-entry";

import { getDb, githubAccess } from "@/services";

// The Cron Trigger: fails captures that never reported and starts queued ones, so the queue moves
// even when no runner reports back and nobody submits.
const scheduled: ExportedHandlerScheduledHandler = (_controller, _env, ctx) => {
  ctx.waitUntil(startCaptures(getDb(), githubAccess()));
};

export default { fetch: handler.fetch, scheduled };
