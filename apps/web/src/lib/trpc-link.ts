import type { AppRouter } from "@swapui/api/routers/index";
import { appRouter } from "@swapui/api/routers/index";
import { createIsomorphicFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { httpBatchLink, unstable_localLink } from "@trpc/client";
import type { TRPCLink } from "@trpc/client";
import superjson from "superjson";

import { createContext } from "@/context";

// During SSR, loaders call the router in-process: a Worker can't fetch its own relative URL.
export const createTrpcLink = createIsomorphicFn()
  .server((): TRPCLink<AppRouter> =>
    unstable_localLink({
      router: appRouter,
      transformer: superjson,
      createContext: () => createContext({ req: getRequest() }),
    })
  )
  .client((): TRPCLink<AppRouter> =>
    httpBatchLink({
      url: "/api/trpc",
      transformer: superjson,
      fetch: (url, options) =>
        fetch(url, { ...options, credentials: "include" }),
    })
  );
