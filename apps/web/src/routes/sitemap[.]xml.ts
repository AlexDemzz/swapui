import { createFileRoute } from "@tanstack/react-router";

import type { Frontend } from "@/lib/frontends";
import { listFrontends } from "@/services";

const STATIC_PATHS = [
  "/build",
  "/submit",
  "/about",
  "/contact",
  "/privacy",
  "/terms",
];

const XML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&apos;",
};

const escapeXml = (text: string) =>
  text.replaceAll(/[&<>"']/gu, (char) => XML_ESCAPES[char] ?? char);

const urlEntry = (loc: string, lastmod?: Date) =>
  [
    "  <url>",
    `    <loc>${escapeXml(loc)}</loc>`,
    ...(lastmod ? [`    <lastmod>${lastmod.toISOString()}</lastmod>`] : []),
    "  </url>",
  ].join("\n");

// A listing changes when it's added and when a new commit passes the checks.
const lastChanged = (item: Frontend) => {
  const checked = item.checkedAt ? new Date(item.checkedAt) : null;
  return checked && checked > item.addedAt ? checked : item.addedAt;
};

const handler = async ({ request }: { request: Request }) => {
  const items = await listFrontends();
  const { origin } = new URL(request.url);
  const changes = items.map((item) => lastChanged(item).getTime());
  const newest =
    changes.length > 0 ? new Date(Math.max(...changes)) : undefined;
  const entries = [
    urlEntry(`${origin}/`, newest),
    ...STATIC_PATHS.map((path) => urlEntry(`${origin}${path}`)),
    ...items.flatMap((item) => [
      urlEntry(`${origin}/f/${item.slug}`, lastChanged(item)),
      urlEntry(`${origin}/security/${item.slug}`, lastChanged(item)),
    ]),
  ];
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...entries,
    "</urlset>",
    "",
  ].join("\n");
  return new Response(xml, {
    headers: {
      "content-type": "application/xml; charset=utf-8",
      "cache-control": "public, max-age=3600",
    },
  });
};

export const Route = createFileRoute("/sitemap.xml")({
  server: { handlers: { GET: handler } },
});
