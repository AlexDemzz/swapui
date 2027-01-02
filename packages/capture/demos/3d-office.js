// The office opens instead of T3 Code's home, and the capture never goes there: its thread scenes
// start from home, so the frontend opens the office itself.
const [, environmentId, threadId] = location.pathname.split("/");
if (threadId && environmentId !== "draft") {
  history.replaceState(null, "", "/");
}

// The capture presses Escape in every scene to close what's open, which pauses the office.
addEventListener(
  "keydown",
  (event) => {
    if (event.key === "Escape") {
      event.stopImmediatePropagation();
    }
  },
  { capture: true }
);

// The demo threads are all finished. This adds some at work, waiting for an answer or failed, as
// the page reads its thread list, so there are vats on the floor and sheets on the desk.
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
  ["Add clamp helper and unit tests", "Release lumen 0.5", running, 4],
  ["Tighten sidebar row density", "Drop the old tokens", asking("command"), 7],
  [
    "Audit rate limiter retry headers",
    "Back off on 429 responses",
    running,
    10,
  ],
  [
    "Verify contrast tokens in dark mode",
    "Move the palette to OKLCH",
    running,
    13,
  ],
  [
    "Audit rate limiter retry headers",
    "Name the new router",
    asking("user_input"),
    16,
  ],
  ["Add clamp helper and unit tests", "Speed up the unit tests", running, 19],
  ["Audit rate limiter retry headers", "Retry the failed webhooks", failed, 22],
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

// Without WebGL the office shows an alert instead of its scene.
globalThis.swapuiDemo.focus =
  'main[aria-label="Office"]:not(:has([role="alert"])) canvas';
