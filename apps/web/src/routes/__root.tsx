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

import { SiteHeader } from "../components/site-header";
import { SITE_NAME } from "../lib/frontends";

import appCss from "../index.css?url";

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
          : `${SITE_NAME} · Custom frontends for T3 Code`,
      },
      {
        name: "description",
        content:
          "Browse, install and share custom frontends for the T3 Code desktop app. Unofficial, not affiliated with T3 Tools.",
      },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
    ],
  }),
  component: RootDocument,
});
