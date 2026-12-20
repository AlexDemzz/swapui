import { startCaptures } from "@swapui/api/capture";
import handler from "@tanstack/react-start/server-entry";

import { prefersMarkdown } from "@/lib/accept";
import {
  catalogMarkdown,
  frontendMarkdown,
  notFoundMarkdown,
} from "@/lib/agent-markdown";
import { REFRESH_CRON, refreshCatalog } from "@/lib/refresh";
import { getDb, githubAccess, listFrontends } from "@/services";
import { SECURITY_HEADERS } from "@/start";

const LISTING_PATH = /^\/f\/(?<slug>[^/]+)\/?$/u;

const markdownResponse = (body: string, status: number) =>
  new Response(body, {
    status,
    headers: {
      ...SECURITY_HEADERS,
      "content-type": "text/markdown; charset=utf-8",
      vary: "Accept",
    },
  });

// Pages that have a Markdown version; null sends the request on as HTML.
const pageMarkdown = async ({ origin, pathname }: URL) => {
  if (pathname === "/") {
    return markdownResponse(
      catalogMarkdown(origin, await listFrontends()),
      200
    );
  }
  const slug = LISTING_PATH.exec(pathname)?.groups?.slug;
  if (slug === undefined) {
    return null;
  }
  const items = await listFrontends();
  const item = items.find((entry) => entry.slug === slug);
  return item
    ? markdownResponse(frontendMarkdown(origin, item), 200)
    : markdownResponse(notFoundMarkdown(origin, pathname), 404);
};

const isHtml = (response: Response) =>
  response.headers.get("content-type")?.startsWith("text/html") ?? false;

// The same URL serves HTML or Markdown, so caches must key on Accept.
const varyOnAccept = (response: Response) => {
  if (isHtml(response)) {
    response.headers.append("vary", "Accept");
  }
  return response;
};

// TanStack Start answers page routes only when the client accepts HTML, with a 406 otherwise.
// Agents that ask for Markdown get it where a page has a Markdown version, a Markdown 404 for a
// missing page, and the HTML page for the rest.
const fetch: ExportedHandlerFetchHandler = async (request) => {
  const isRead = request.method === "GET" || request.method === "HEAD";
  if (!isRead || !prefersMarkdown(request.headers.get("accept"))) {
    return varyOnAccept(await handler.fetch(request));
  }
  const url = new URL(request.url);
  const markdown = await pageMarkdown(url);
  if (markdown) {
    return markdown;
  }
  const headers = new Headers(request.headers);
  headers.set("accept", "text/html");
  const response = await handler.fetch(new Request(request, { headers }));
  if (response.status === 404 && isHtml(response)) {
    return markdownResponse(notFoundMarkdown(url.origin, url.pathname), 404);
  }
  return varyOnAccept(response);
};

// The Cron Triggers. Every five minutes: fails captures that never reported and starts queued ones,
// so the queue moves even when no runner reports back and nobody submits. Every hour: the refresh.
const scheduled: ExportedHandlerScheduledHandler = (controller, _env, ctx) => {
  ctx.waitUntil(
    controller.cron === REFRESH_CRON
      ? refreshCatalog()
      : startCaptures(getDb(), githubAccess())
  );
};

export default { fetch, scheduled };
