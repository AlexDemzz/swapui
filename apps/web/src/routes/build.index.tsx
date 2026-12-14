import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { BuildStudio } from "@/components/build-studio";
import { buildSteps } from "@/lib/build-steps";
import { SITE_NAME } from "@/lib/frontends";
import { useCurrentBuild } from "@/lib/use-current-build";

const buildSearchSchema = z.object({
  step: z.string().optional().catch(undefined),
});

const BuildPage = () => {
  const { step } = Route.useSearch();
  const navigate = Route.useNavigate();
  const build = useCurrentBuild();
  return (
    <BuildStudio
      build={build}
      step={step}
      onSelectStep={(id) =>
        navigate({ search: { step: id }, resetScroll: true })
      }
    />
  );
};

export const Route = createFileRoute("/build/")({
  validateSearch: buildSearchSchema,
  loaderDeps: ({ search }) => ({ step: search.step }),
  // The server renders the build with no picks, so it loads that step's options for the first paint.
  loader: async ({ context, deps }) => {
    const items = await context.queryClient.ensureQueryData(
      context.trpc.frontend.list.queryOptions()
    );
    const steps = buildSteps(items);
    const current = steps.find((entry) => entry.id === deps.step) ?? steps[0];
    if (current) {
      await context.queryClient.ensureQueryData(
        context.trpc.frontend.available.queryOptions({
          step: current.id,
          picks: [],
        })
      );
    }
  },
  head: () => ({ meta: [{ title: `Build · ${SITE_NAME}` }] }),
  component: BuildPage,
});
