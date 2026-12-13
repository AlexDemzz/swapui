import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";

import Loader from "@/components/loader";
import { buildActions, parseSpec } from "@/lib/build";
import { SITE_NAME } from "@/lib/frontends";
import { useTRPC } from "@/utils/trpc";

const SharedBuild = () => {
  const { spec } = Route.useParams();
  const navigate = Route.useNavigate();
  const trpc = useTRPC();
  const { data: items } = useSuspenseQuery(trpc.frontend.list.queryOptions());

  useEffect(() => {
    buildActions.replace(parseSpec(spec, items));
    navigate({ to: "/build", replace: true });
  }, [spec, items, navigate]);

  return <Loader />;
};

export const Route = createFileRoute("/build/$spec")({
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(
      context.trpc.frontend.list.queryOptions()
    ),
  head: () => ({ meta: [{ title: `Shared build · ${SITE_NAME}` }] }),
  component: SharedBuild,
});
