import { useSuspenseQuery } from "@tanstack/react-query";

import { useTRPC } from "@/utils/trpc";

import { resolveBuild, useBuild } from "./build";

export const useCurrentBuild = () => {
  const trpc = useTRPC();
  const { data: items } = useSuspenseQuery(trpc.frontend.list.queryOptions());
  const build = useBuild();
  return { items, ...resolveBuild(build, items) };
};
