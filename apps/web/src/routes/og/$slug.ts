import { createFileRoute } from "@tanstack/react-router";

import { ENV } from "@/env.server";
import { bytesToDataUri, renderItemOgPng } from "@/lib/og-image";
import { itemOgVersion } from "@/lib/og-meta";
import { findFrontend } from "@/services";

const OG_PNG_PARAM = /^(?<slug>[a-z0-9]+(?:-[a-z0-9]+)*)\.png$/u;
const COVER_KEY = /^covers\/[\w-]+\.png$/u;
const IMMUTABLE_CACHE = "public, max-age=31536000, immutable";
const SHORT_CACHE =
  "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800";

interface AssetsEnv {
  ASSETS?: { fetch: typeof fetch };
}

const loadCoverDataUri = async (
  coverUrl: string | null,
  requestUrl: string
): Promise<string | null> => {
  if (!coverUrl) {
    return null;
  }
  try {
    if (coverUrl.startsWith("/covers/")) {
      const key = coverUrl.slice(1);
      if (!COVER_KEY.test(key)) {
        return null;
      }
      const object = await ENV.COVERS.get(key);
      if (!object) {
        return null;
      }
      const buffer = await object.arrayBuffer();
      const contentType = object.httpMetadata?.contentType ?? "image/png";
      return bytesToDataUri(new Uint8Array(buffer), contentType);
    }

    const resolvedUrl = new URL(coverUrl, requestUrl);
    const assets = (ENV as unknown as AssetsEnv).ASSETS;
    const response =
      coverUrl.startsWith("/") && assets
        ? await assets.fetch(new Request(resolvedUrl.href))
        : await fetch(resolvedUrl.href);
    if (!response.ok) {
      return null;
    }
    const contentType =
      response.headers.get("content-type")?.split(";")[0]?.trim() ||
      "image/png";
    const buffer = await response.arrayBuffer();
    return bytesToDataUri(new Uint8Array(buffer), contentType);
  } catch {
    return null;
  }
};

const readEdgeCache = async (request: Request): Promise<Response | null> => {
  try {
    const cache = (caches as unknown as { default?: Cache }).default;
    if (!cache) {
      return null;
    }
    const cached = await cache.match(request);
    // Re-wrap cached responses so downstream middleware (e.g. security headers) can mutate headers.
    return cached ? new Response(cached.body, cached) : null;
  } catch {
    return null;
  }
};

const writeEdgeCache = async (request: Request, response: Response) => {
  try {
    const cache = (caches as unknown as { default?: Cache }).default;
    if (!cache) {
      return;
    }
    await cache.put(request, response.clone());
  } catch {
    // Ignore cache write errors in local development runtimes.
  }
};

export const Route = createFileRoute("/og/$slug")({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        const slug = OG_PNG_PARAM.exec(params.slug)?.groups?.slug;
        if (!slug) {
          return new Response("Not found", { status: 404 });
        }

        const url = new URL(request.url);
        const requestedVersion = url.searchParams.get("v");

        if (requestedVersion) {
          const cached = await readEdgeCache(request);
          if (cached) {
            return cached;
          }
        }

        const item = await findFrontend(slug);
        if (!item) {
          return new Response("Not found", { status: 404 });
        }

        const version = itemOgVersion(item);
        const etag = `"${version}"`;
        const isCurrentVersion = requestedVersion === version;
        const cacheControl = isCurrentVersion ? IMMUTABLE_CACHE : SHORT_CACHE;

        if (request.headers.get("if-none-match") === etag) {
          return new Response(null, {
            status: 304,
            headers: {
              etag,
              "cache-control": cacheControl,
            },
          });
        }

        const coverDataUri = await loadCoverDataUri(item.coverUrl, request.url);
        const png = await renderItemOgPng(item, coverDataUri);
        const response = new Response(new Uint8Array(png), {
          headers: {
            "content-type": "image/png",
            "cache-control": cacheControl,
            etag,
          },
        });

        if (isCurrentVersion) {
          await writeEdgeCache(request, response);
        }

        return response;
      },
    },
  },
});
