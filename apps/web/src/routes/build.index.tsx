import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { BuildStudio } from "@/components/build-studio";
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
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(
      context.trpc.frontend.list.queryOptions()
    ),
  head: () => ({ meta: [{ title: `Build · ${SITE_NAME}` }] }),
  component: BuildPage,
});
