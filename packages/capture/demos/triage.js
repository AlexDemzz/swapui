// Every demo thread is finished. This leaves one asking a question, one waiting for a command's
// approval and one still working, by completing what the server says about them. The page reads
// its threads from T3 Code's socket, as JSON.
const MINUTE_MS = 60_000;

const minutesAgo = (minutes) =>
  new Date(Date.now() - minutes * MINUTE_MS).toISOString();

const REQUESTS = {
  "Verify contrast tokens in dark mode": {
    kind: "user_input",
    createdAt: minutesAgo(3),
    item: {
      type: "user_input_request",
      questions: [
        {
          id: "border",
          header: "Border",
          question: "Raise the border contrast too?",
          options: [
            {
              label: "Leave it",
              description: "The border is decorative, so AA doesn't apply.",
            },
            {
              label: "Raise it to 3:1",
              description: "Changes every card and input outline.",
            },
          ],
        },
      ],
    },
  },
  "Audit rate limiter retry headers": {
    kind: "command",
    createdAt: minutesAgo(6),
    item: {
      type: "approval_request",
      requestKind: "command",
      prompt: "pnpm test src/router.test.ts",
    },
  },
};

const WORKING_TITLE = "Tighten sidebar row density";

const requestId = (thread) => `demo-request-${thread.id}`;

const activeRun = (thread, status) => ({
  status,
  activeRunId: thread.latestRunId,
  activityRunStatus: status,
  activityRunStartedAt: thread.latestRunStartedAt,
  latestRunCompletedAt: null,
});

const withDemoState = (thread) => {
  const request = REQUESTS[thread.title];
  if (request) {
    return {
      ...thread,
      ...activeRun(thread, "waiting"),
      pendingRuntimeRequest: {
        id: requestId(thread),
        kind: request.kind,
        createdAt: request.createdAt,
      },
    };
  }
  return thread.title === WORKING_TITLE
    ? { ...thread, ...activeRun(thread, "running") }
    : thread;
};

// The request itself, which a row reads from its thread's detail.
const withDemoRequest = (projection) => {
  const { thread, runs, runtimeRequests, turnItems, visibleTurnItems } =
    projection;
  const request = REQUESTS[thread.title];
  const last = visibleTurnItems.at(-1)?.item;
  if (!(request && last)) {
    return projection;
  }
  const { createdAt, kind, item } = request;
  const id = requestId(thread);
  return {
    ...projection,
    runs: runs.map((run) =>
      run.id === last.runId
        ? { ...run, status: "waiting", completedAt: null }
        : run
    ),
    runtimeRequests: [
      ...runtimeRequests,
      {
        id,
        nodeId: last.nodeId,
        providerTurnId: last.providerTurnId,
        nativeRequestRef: null,
        kind,
        status: "pending",
        responseCapability: { type: "message" },
        createdAt,
        resolvedAt: null,
      },
    ],
    turnItems: [
      ...turnItems,
      {
        id: `${id}-item`,
        threadId: thread.id,
        runId: last.runId,
        nodeId: last.nodeId,
        providerThreadId: last.providerThreadId,
        providerTurnId: last.providerTurnId,
        nativeItemRef: null,
        parentItemId: null,
        ordinal: last.ordinal + 1,
        status: "waiting",
        title: null,
        startedAt: createdAt,
        completedAt: null,
        updatedAt: createdAt,
        requestId: id,
        ...item,
      },
    ],
  };
};

const asking = new Set();

const withDemoThread = (thread) => {
  if (REQUESTS[thread.title]) {
    asking.add(thread.id);
  }
  return withDemoState(thread);
};

const withDemoItem = (item) => {
  if (item?.kind === "thread.updated") {
    return { ...item, thread: withDemoThread(item.thread) };
  }
  if (item?.kind !== "snapshot") {
    return item;
  }
  const { projection, snapshot } = item;
  if (projection) {
    return { ...item, projection: withDemoRequest(projection) };
  }
  return snapshot?.threads
    ? {
        ...item,
        snapshot: {
          ...snapshot,
          threads: snapshot.threads.map(withDemoThread),
        },
      }
    : item;
};

const received = (data) => {
  if (typeof data !== "string" || !data.startsWith('{"_tag":"Chunk"')) {
    return data;
  }
  const message = JSON.parse(data);
  return JSON.stringify({
    ...message,
    values: message.values.map(withDemoItem),
  });
};

// The page asks for what changed since its last visit, in a compact form. The threads above need
// their whole rows instead.
const sent = (data) => {
  if (typeof data !== "string" || !data.startsWith('{"_tag":"Request"')) {
    return data;
  }
  const message = JSON.parse(data);
  const { payload, tag } = message;
  if (tag === "orchestration.subscribeShell") {
    const { requestCompletionMarker, omitIdleSubagents, omitOlderSettled } =
      payload;
    return JSON.stringify({
      ...message,
      payload: { requestCompletionMarker, omitIdleSubagents, omitOlderSettled },
    });
  }
  if (tag === "orchestration.subscribeThread" && asking.has(payload.threadId)) {
    const { requestCompletionMarker, threadId } = payload;
    return JSON.stringify({
      ...message,
      payload: { requestCompletionMarker, threadId },
    });
  }
  return data;
};

globalThis.WebSocket = class extends WebSocket {
  send(data) {
    super.send(sent(data));
  }

  addEventListener(type, listener, options) {
    super.addEventListener(
      type,
      type === "message"
        ? (event) =>
            listener(new MessageEvent(type, { data: received(event.data) }))
        : listener,
      options
    );
  }
};
