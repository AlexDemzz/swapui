import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { PickStep, StepRail } from "@/components/build-studio";
import { buildSteps } from "@/lib/build-steps";
import { SITE_NAME } from "@/lib/frontends";
import { useCurrentBuild } from "@/lib/use-current-build";

const buildSearchSchema = z.object({
  step: z.string().optional().catch(undefined),
});

const BuildPage = () => {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const build = useCurrentBuild();
  const steps = buildSteps(build.items);
  const index = Math.max(
    0,
    steps.findIndex((step) => step.id === search.step)
  );
  const current = steps[index] ?? steps[0];
  const go = (step: string) =>
    navigate({ search: { step }, resetScroll: true });
  if (!current) {
    return null;
  }

  return (
    <main className="max-w-page pb-build-dock mx-auto flex w-full flex-1 gap-5 px-4 pt-4 sm:px-5 lg:pb-10">
      <StepRail
        steps={steps}
        current={current.id}
        build={build}
        onSelect={go}
      />
      <section className="min-w-0 flex-1">
        <PickStep step={current} build={build} />
      </section>
    </main>
  );
};

export const Route = createFileRoute("/build/")({
  validateSearch: buildSearchSchema,
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(
      context.trpc.frontend.list.queryOptions()
    ),
  head: () => ({ meta: [{ title: `Build · ${SITE_NAME}` }] }),
  component: BuildPage,
});
