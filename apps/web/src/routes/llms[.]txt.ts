import { createFileRoute } from "@tanstack/react-router";

import { catalogMarkdown } from "@/lib/agent-markdown";
import { listFrontends } from "@/services";

const handler = async ({ request }: { request: Request }) => {
  const items = await listFrontends();
  const { origin } = new URL(request.url);
  return new Response(catalogMarkdown(origin, items), {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "public, max-age=300",
    },
  });
};

export const Route = createFileRoute("/llms.txt")({
  server: { handlers: { GET: handler } },
});
