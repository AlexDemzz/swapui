import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";

import { BuildStudio } from "@/components/build-studio";
import { buildActions, parseSpec, resolveBuild } from "@/lib/build";
import { buildSteps } from "@/lib/build-steps";
import { SITE_NAME } from "@/lib/frontends";
import { useTRPC } from "@/utils/trpc";

// The server renders the shared build, so the command is in the first paint; the browser then keeps it and moves to /build.
const SharedBuild = () => {
  const { spec } = Route.useParams();
  const navigate = Route.useNavigate();
  const trpc = useTRPC();
  const { data: items } = useSuspenseQuery(trpc.frontend.list.queryOptions());
  const shared = parseSpec(spec, items);

  useEffect(() => {
    buildActions.replace(parseSpec(spec, items));
    navigate({ to: "/build", replace: true });
  }, [spec, items, navigate]);

  return (
    <BuildStudio
      build={{ items, ...resolveBuild(shared, items) }}
      onSelectStep={(step) => navigate({ to: "/build", search: { step } })}
    />
  );
};

export const Route = createFileRoute("/build/$spec")({
  loader: async ({ context, params }) => {
    const items = await context.queryClient.ensureQueryData(
      context.trpc.frontend.list.queryOptions()
    );
    const [first] = buildSteps(items);
    if (first) {
      const { all } = resolveBuild(parseSpec(params.spec, items), items);
      await context.queryClient.ensureQueryData(
        context.trpc.frontend.available.queryOptions({
          step: first.id,
          picks: all.map((item) => item.slug),
        })
      );
    }
  },
  head: () => ({ meta: [{ title: `Shared build · ${SITE_NAME}` }] }),
  component: SharedBuild,
});
