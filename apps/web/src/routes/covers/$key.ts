import { createFileRoute } from "@tanstack/react-router";

import { ENV } from "@/env.server";

// Each submission writes its cover once, under its own id, so it never changes.
const COVER_KEY = /^[\w-]+\.png$/u;

export const Route = createFileRoute("/covers/$key")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const cover = COVER_KEY.test(params.key)
          ? await ENV.COVERS.get(`covers/${params.key}`)
          : null;
        if (!cover) {
          return new Response("Not found", { status: 404 });
        }
        return new Response(cover.body, {
          headers: {
            "content-type": cover.httpMetadata?.contentType ?? "image/png",
            "cache-control": "public, max-age=31536000, immutable",
            etag: cover.httpEtag,
          },
        });
      },
    },
  },
});
