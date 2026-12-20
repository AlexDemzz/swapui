import interLatin from "@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url";
import type { AppRouter } from "@swapui/api/routers/index";
import { Toaster } from "@swapui/ui/components/toast";
import type { QueryClient } from "@tanstack/react-query";
import {
  HeadContent,
  Outlet,
  Scripts,
  createRootRouteWithContext,
} from "@tanstack/react-router";
import type { TRPCOptionsProxy } from "@trpc/tanstack-react-query";
import { ThemeProvider } from "next-themes";

import { SiteFooter } from "../components/site-footer";
import { SiteHeader, repoStarsQueryOptions } from "../components/site-header";
import { SITE_NAME, SITE_TAGLINE, SITE_URL } from "../lib/frontends";
import { OG_HEIGHT, OG_WIDTH } from "../lib/og-meta";

import appCss from "../index.css?url";

const DESCRIPTION =
  "Explore, build and install custom frontends for the T3 Code desktop app, or submit your own. Unofficial, not affiliated with T3 Tools.";
const SOCIAL_TITLE = `${SITE_NAME} · ${SITE_TAGLINE}`;
const DEFAULT_OG_IMAGE = `${SITE_URL}/og.png?v=5`;
const DEFAULT_OG_ALT = `${SITE_NAME}: ${SITE_TAGLINE}`;
// Index routes like /build/ match with a trailing slash; the site's links have none.
const TRAILING_SLASH = /(?<=.)\/$/u;

export interface RouterAppContext {
  trpc: TRPCOptionsProxy<AppRouter>;
  queryClient: QueryClient;
}

const RootDocument = () => (
  <html lang="en" suppressHydrationWarning>
    <head>
      <HeadContent />
    </head>
    <body>
      <ThemeProvider
        attribute="class"
        defaultTheme="dark"
        enableSystem={false}
        disableTransitionOnChange
      >
        <Toaster>
          <div className="flex min-h-svh flex-col">
            <SiteHeader />
            <Outlet />
            <SiteFooter />
          </div>
        </Toaster>
      </ThemeProvider>
      <Scripts />
    </body>
  </html>
);

export const Route = createRootRouteWithContext<RouterAppContext>()({
  head: ({ matches }) => {
    const notFound = matches.some(
      (match) => match.status === "notFound" || match._notFound
    );
    // The search params only filter the page, so every variant points at the bare path.
    const path = (matches.at(-1)?.pathname ?? "/").replace(TRAILING_SLASH, "");
    return {
      meta: [
        { charSet: "utf-8" },
        {
          name: "viewport",
          content: "width=device-width, initial-scale=1, viewport-fit=cover",
        },
        {
          title: notFound ? `Not found · ${SITE_NAME}` : SOCIAL_TITLE,
        },
        { name: "description", content: DESCRIPTION },
        { property: "og:type", content: "website" },
        { property: "og:site_name", content: SITE_NAME },
        ...(notFound
          ? []
          : [{ property: "og:url", content: `${SITE_URL}${path}` }]),
        { property: "og:title", content: SOCIAL_TITLE },
        { property: "og:description", content: DESCRIPTION },
        { property: "og:image", content: DEFAULT_OG_IMAGE },
        { property: "og:image:width", content: String(OG_WIDTH) },
        { property: "og:image:height", content: String(OG_HEIGHT) },
        { property: "og:image:type", content: "image/png" },
        { property: "og:image:alt", content: DEFAULT_OG_ALT },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: SOCIAL_TITLE },
        { name: "twitter:description", content: DESCRIPTION },
        { name: "twitter:image", content: DEFAULT_OG_IMAGE },
        { name: "twitter:image:alt", content: DEFAULT_OG_ALT },
      ],
      links: [
        { rel: "stylesheet", href: appCss },
        // Inter arrives before the first paint, so text doesn't rewrap when it swaps in.
        {
          rel: "preload",
          href: interLatin,
          as: "font",
          type: "font/woff2",
          crossOrigin: "anonymous",
        },
        { rel: "icon", href: "/favicon.svg?v=3", type: "image/svg+xml" },
        ...(notFound ? [] : [{ rel: "canonical", href: `${SITE_URL}${path}` }]),
      ],
    };
  },
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(repoStarsQueryOptions),
  component: RootDocument,
});
