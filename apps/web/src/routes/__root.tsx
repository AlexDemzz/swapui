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

import { SiteHeader, starsQueryOptions } from "../components/site-header";
import { SITE_NAME, SITE_TAGLINE, SITE_URL } from "../lib/frontends";

import appCss from "../index.css?url";

const DESCRIPTION =
  "Explore, build and install custom frontends for the T3 Code desktop app, or submit your own. Unofficial, not affiliated with T3 Tools.";
const SOCIAL_TITLE = `${SITE_NAME} · ${SITE_TAGLINE}`;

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
          </div>
        </Toaster>
      </ThemeProvider>
      <Scripts />
    </body>
  </html>
);

export const Route = createRootRouteWithContext<RouterAppContext>()({
  head: ({ matches }) => ({
    meta: [
      { charSet: "utf-8" },
      {
        name: "viewport",
        content: "width=device-width, initial-scale=1, viewport-fit=cover",
      },
      {
        title: matches.some(
          (match) => match.status === "notFound" || match._notFound
        )
          ? `Not found · ${SITE_NAME}`
          : SOCIAL_TITLE,
      },
      { name: "description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: SITE_NAME },
      { property: "og:title", content: SOCIAL_TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:image", content: `${SITE_URL}/og.png?v=4` },
      { property: "og:image:alt", content: `${SITE_NAME}: ${SITE_TAGLINE}` },
      { name: "twitter:card", content: "summary_large_image" },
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
      { rel: "icon", href: "/favicon.svg?v=2", type: "image/svg+xml" },
    ],
  }),
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(starsQueryOptions(context.trpc)),
  component: RootDocument,
});
