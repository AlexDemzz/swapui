// A local stand-in for the Anthropic and OpenAI APIs, so the real Claude Code and Codex CLIs
// run real turns inside the demo environment: real models, real token usage, real quota headers.
// Replies come from the demo world (demo-world.mjs); nothing knows which listing is captured.
//   node fake-llm.mjs <port>   prints "fake-llm <url>" once it listens
import { createServer } from "node:http";
import { setTimeout as sleep } from "node:timers/promises";

import { replyFor } from "./demo-world.mjs";

const port = Number(process.argv[2] ?? 0);
const HOUR = 3600;
// Quota windows are anchored to the backend's start, so every capture of a run sees the same resets.
const STARTED = Math.floor(Date.now() / 1000);
const now = () => STARTED;
const words = (text) => text.match(/\S+\s*/gu) ?? [];
const tokens = (text) => Math.max(1, Math.round(text.length / 4));

const readBody = async (request) => {
  let raw = "";
  for await (const chunk of request) {
    raw += chunk;
  }
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
};

const textOf = (content) =>
  typeof content === "string"
    ? content
    : (content ?? []).map((part) => part.text ?? part.content ?? "").join("\n");

// Quota headers the CLIs read after each call: a session window and a weekly one, part used.
const anthropicLimits = () => ({
  "anthropic-ratelimit-unified-status": "allowed",
  "anthropic-ratelimit-unified-representative-claim": "five_hour",
  "anthropic-ratelimit-unified-5h-status": "allowed",
  "anthropic-ratelimit-unified-5h-utilization": "0.38",
  "anthropic-ratelimit-unified-5h-reset": String(now() + 2 * HOUR + 1260),
  "anthropic-ratelimit-unified-7d-status": "allowed",
  "anthropic-ratelimit-unified-7d-utilization": "0.61",
  "anthropic-ratelimit-unified-7d-reset": String(
    now() + 3 * 24 * HOUR + 5 * HOUR
  ),
  "anthropic-ratelimit-unified-reset": String(now() + 2 * HOUR + 1260),
});

const openaiLimits = () => ({
  "x-codex-primary-used-percent": "27",
  "x-codex-primary-window-minutes": "300",
  "x-codex-primary-reset-after-seconds": String(3 * HOUR + 600),
  "x-codex-primary-reset-at": String(now() + 3 * HOUR + 600),
  "x-codex-secondary-used-percent": "44",
  "x-codex-secondary-window-minutes": "10080",
  "x-codex-secondary-reset-after-seconds": String(4 * 24 * HOUR),
  "x-codex-secondary-reset-at": String(now() + 4 * 24 * HOUR),
});

const sse = (response, headers) => {
  response.writeHead(200, {
    "content-type": "text/event-stream",
    "cache-control": "no-cache",
    connection: "keep-alive",
    ...headers,
  });
  return (event, data) =>
    response.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
};

const lastUserText = (messages) => {
  const user = [...(messages ?? [])]
    .toReversed()
    .find((message) => message.role === "user");
  return textOf(user?.content);
};

const anthropicMessages = async (request, response) => {
  const body = await readBody(request);
  const prompt = lastUserText(body.messages);
  const text = replyFor(prompt);
  const inputTokens = tokens(JSON.stringify(body.messages ?? []));
  // Most of a long prompt is the cached system prompt and tools, as in a real session.
  const usage = {
    input_tokens: Math.max(12, Math.round(inputTokens * 0.04)),
    cache_creation_input_tokens: 0,
    cache_read_input_tokens: 18_400 + inputTokens,
    output_tokens: tokens(text),
  };
  const message = {
    id: `msg_demo_${Date.now()}`,
    type: "message",
    role: "assistant",
    model: body.model,
    content: [{ type: "text", text }],
    stop_reason: "end_turn",
    stop_sequence: null,
    usage,
  };
  if (!body.stream) {
    response.writeHead(200, {
      "content-type": "application/json",
      ...anthropicLimits(),
    });
    response.end(JSON.stringify(message));
    return;
  }
  const send = sse(response, anthropicLimits());
  send("message_start", {
    type: "message_start",
    message: {
      ...message,
      content: [],
      stop_reason: null,
      usage: { ...usage, output_tokens: 1 },
    },
  });
  send("content_block_start", {
    type: "content_block_start",
    index: 0,
    content_block: { type: "text", text: "" },
  });
  for (const word of words(text)) {
    send("content_block_delta", {
      type: "content_block_delta",
      index: 0,
      delta: { type: "text_delta", text: word },
    });
    // oxlint-disable-next-line eslint/no-await-in-loop -- streams the reply word by word
    await sleep(8);
  }
  send("content_block_stop", { type: "content_block_stop", index: 0 });
  send("message_delta", {
    type: "message_delta",
    delta: { stop_reason: "end_turn", stop_sequence: null },
    usage: { output_tokens: usage.output_tokens },
  });
  send("message_stop", { type: "message_stop" });
  response.end();
};

const responsesInputText = (input) => {
  if (typeof input === "string") {
    return input;
  }
  const user = [...(input ?? [])]
    .toReversed()
    .find((item) => item.role === "user");
  return textOf(user?.content);
};

const openaiResponses = async (request, response) => {
  const body = await readBody(request);
  const text = replyFor(responsesInputText(body.input));
  const id = `resp_demo_${Date.now()}`;
  const itemId = `msg_demo_${Date.now()}`;
  const inputTokens = tokens(JSON.stringify(body.input ?? [])) + 9000;
  const usage = {
    input_tokens: inputTokens,
    input_tokens_details: { cached_tokens: Math.round(inputTokens * 0.86) },
    output_tokens: tokens(text),
    output_tokens_details: { reasoning_tokens: 192 },
    total_tokens: inputTokens + tokens(text),
  };
  const item = {
    type: "message",
    id: itemId,
    role: "assistant",
    status: "completed",
    content: [{ type: "output_text", text, annotations: [] }],
  };
  const base = {
    id,
    object: "response",
    created_at: now(),
    model: body.model,
    output: [],
  };
  const send = sse(response, openaiLimits());
  send("response.created", {
    type: "response.created",
    response: { ...base, status: "in_progress" },
  });
  send("response.output_item.added", {
    type: "response.output_item.added",
    output_index: 0,
    item: { ...item, status: "in_progress", content: [] },
  });
  send("response.content_part.added", {
    type: "response.content_part.added",
    item_id: itemId,
    output_index: 0,
    content_index: 0,
    part: { type: "output_text", text: "", annotations: [] },
  });
  for (const word of words(text)) {
    send("response.output_text.delta", {
      type: "response.output_text.delta",
      item_id: itemId,
      output_index: 0,
      content_index: 0,
      delta: word,
    });
    // oxlint-disable-next-line eslint/no-await-in-loop -- streams the reply word by word
    await sleep(8);
  }
  send("response.output_text.done", {
    type: "response.output_text.done",
    item_id: itemId,
    output_index: 0,
    content_index: 0,
    text,
  });
  send("response.output_item.done", {
    type: "response.output_item.done",
    output_index: 0,
    item,
  });
  send("response.completed", {
    type: "response.completed",
    response: { ...base, status: "completed", output: [item], usage },
  });
  response.end();
};

const json = (response, body) => {
  response.writeHead(200, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
};

const isoIn = (seconds) => new Date((now() + seconds) * 1000).toISOString();

// A CLIProxyAPI hub, the quota source T3 Code reads through its management API: one Claude
// and one Codex subscription, with the same windows the API headers report. It has no
// auth-files/models route, so T3 counts each account for every model of its provider.
const HUB_ACCOUNTS = [
  {
    id: "claude-demo.json",
    auth_index: "0",
    provider: "claude",
    email: "demo@example.com",
  },
  {
    id: "codex-demo.json",
    auth_index: "1",
    provider: "codex",
    email: "demo@example.com",
    id_token: { plan_type: "pro" },
  },
];

const claudeUsage = () => ({
  five_hour: { utilization: 38, resets_at: isoIn(2 * HOUR + 1260) },
  seven_day: { utilization: 61, resets_at: isoIn(3 * 24 * HOUR + 5 * HOUR) },
  extra_usage: {
    is_enabled: false,
    monthly_limit: null,
    used_credits: null,
    utilization: null,
  },
});

const codexUsage = () => ({
  plan_type: "pro",
  rate_limit: {
    primary_window: {
      used_percent: 27,
      reset_at: now() + 3 * HOUR + 600,
      limit_window_seconds: 5 * HOUR,
    },
    secondary_window: {
      used_percent: 44,
      reset_at: now() + 4 * 24 * HOUR,
      limit_window_seconds: 7 * 24 * HOUR,
    },
  },
});

const hubUpstream = (url) => {
  if (url.includes("/api/oauth/usage")) {
    return claudeUsage();
  }
  if (url.includes("/rate-limit-reset-credits")) {
    return { credits: [] };
  }
  if (url.includes("/backend-api/wham/usage")) {
    return codexUsage();
  }
  return null;
};

const hub = async (request, response, path) => {
  const route = path.replace(/^\/v0\/management\//u, "");
  if (route === "auth-files") {
    json(response, { files: HUB_ACCOUNTS });
  } else if (route === "api-call") {
    const body = await readBody(request);
    const upstream = hubUpstream(String(body.url ?? ""));
    json(
      response,
      upstream
        ? { status_code: 200, body: JSON.stringify(upstream) }
        : { status_code: 404, body: "{}" }
    );
  } else {
    response.writeHead(404, { "content-type": "application/json" });
    response.end("{}");
  }
};

const server = createServer(async (request, response) => {
  const path = new URL(request.url ?? "/", "http://localhost").pathname;
  try {
    if (path.startsWith("/v0/management/")) {
      await hub(request, response, path);
    } else if (
      request.method === "POST" &&
      path.endsWith("/messages/count_tokens")
    ) {
      const body = await readBody(request);
      response.writeHead(200, { "content-type": "application/json" });
      response.end(
        JSON.stringify({ input_tokens: tokens(JSON.stringify(body)) })
      );
    } else if (request.method === "POST" && path.endsWith("/messages")) {
      await anthropicMessages(request, response);
    } else if (request.method === "POST" && path.endsWith("/responses")) {
      await openaiResponses(request, response);
    } else {
      response.writeHead(404, { "content-type": "application/json" });
      response.end(
        JSON.stringify({
          error: { type: "not_found", message: `${request.method} ${path}` },
        })
      );
    }
  } catch (error) {
    response.writeHead(500, { "content-type": "application/json" });
    response.end(
      JSON.stringify({ error: { type: "api_error", message: String(error) } })
    );
  }
});

server.listen(port, "127.0.0.1", () => {
  console.log(`fake-llm http://127.0.0.1:${server.address().port}`);
});
