import { useSuspenseQuery } from "@tanstack/react-query";
import { useEffect } from "react";

import { useTRPC } from "@/utils/trpc";

import { buildActions, resolveBuild, toBuild, useBuild } from "./build";

export const useCurrentBuild = () => {
  const trpc = useTRPC();
  const { data: items } = useSuspenseQuery(trpc.frontend.list.queryOptions());
  const build = useBuild();
  const resolved = resolveBuild(build, items);
  const sorted = toBuild(resolved);
  const stale = JSON.stringify(sorted) !== JSON.stringify(build);
  // Saves the build as resolved, so the slot buttons act on what the page shows.
  useEffect(() => {
    if (stale) {
      buildActions.replace(sorted);
    }
  }, [stale, sorted]);
  return { items, ...resolved };
};
