// The demo threads are all finished. This adds some in the other statuses the toolbar filters, as
// the page reads its thread list, so every filter button has threads to show.
const MINUTE_MS = 60_000;
const minutesAgo = (minutes) =>
  new Date(Date.now() - minutes * MINUTE_MS).toISOString();

const running = (thread, minutes) => ({
  status: "running",
  activeRunId: thread.latestRunId,
  activityRunStatus: "running",
  activityRunStartedAt: minutesAgo(minutes),
  latestRunStartedAt: minutesAgo(minutes),
  latestRunCompletedAt: null,
  updatedAt: minutesAgo(minutes),
});

const waiting = (thread, minutes) => ({
  ...running(thread, minutes),
  blockedOnThreadWait: true,
});

const asking = (kind) => (thread, minutes) => ({
  ...running(thread, minutes),
  status: "waiting",
  activityRunStatus: "waiting",
  pendingRuntimeRequest: {
    id: `demo-request-${thread.id}`,
    kind,
    createdAt: minutesAgo(minutes - 1),
  },
});

const failed = (_thread, minutes) => ({
  status: "failed",
  latestRunCompletedAt: minutesAgo(minutes),
  updatedAt: minutesAgo(minutes),
  lastVisitedAt: minutesAgo(minutes + 5),
  lastError: "The provider closed the connection.",
  lastErrorClass: "provider_error",
});

// Each is a copy of a demo thread, in the same project, with its state and how long ago it began.
const added = [
  ["Tighten sidebar row density", "Drop the old tokens", asking("command"), 9],
  ["Audit rate limiter retry headers", "Retry the failed webhooks", failed, 14],
  ["Audit rate limiter retry headers", "Back off on 429 responses", running, 4],
  ["Add clamp helper and unit tests", "Release lumen 0.5", waiting, 11],
];

const copyOf = (thread, id, title) => ({
  ...thread,
  id,
  title,
  // Left out when it only repeats the id.
  ...(thread.lineage && { lineage: { ...thread.lineage, rootThreadId: id } }),
  latestRunId: `run:${id}`,
});

const withAdded = (threads) => {
  if (threads.some(({ id }) => id === "demo-0")) {
    return threads;
  }
  const copies = added.flatMap(([from, title, state, minutes], index) => {
    const source = threads.find((thread) => thread.title === from);
    const copy = source && copyOf(source, `demo-${index}`, title);
    return copy ? [{ ...copy, ...state(copy, minutes) }] : [];
  });
  return [...threads, ...copies];
};

// The list comes as JSON, in the server's socket messages or the copy T3 Code keeps in the browser.
const parseJson = JSON.parse;
JSON.parse = (text, reviver) => {
  const value = parseJson(text, reviver);
  const messages = Array.isArray(value?.values) ? value.values : [value];
  for (const message of messages) {
    const list = message?.snapshot ?? message;
    if (Array.isArray(list?.threads)) {
      list.threads = withAdded(list.threads);
    }
  }
  return value;
};

// With the diff open, a panel that loads late would count as the toolbar's change.
globalThis.swapuiDemo.focus =
  'body:not(:has([data-workspace-area="panel"])) [data-slot="sidebar-inner"]';
