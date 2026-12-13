import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, notFound } from "@tanstack/react-router";

import { FrontendPage } from "@/components/frontend-detail";
import { SITE_NAME } from "@/lib/frontends";
import { useTRPC } from "@/utils/trpc";

const FrontendRoute = () => {
  const { slug } = Route.useParams();
  const trpc = useTRPC();
  const { data: items } = useSuspenseQuery(trpc.frontend.list.queryOptions());
  const item = items.find((entry) => entry.slug === slug);

  return item ? <FrontendPage item={item} /> : null;
};

export const Route = createFileRoute("/f/$slug")({
  loader: async ({ context, params }) => {
    const items = await context.queryClient.ensureQueryData(
      context.trpc.frontend.list.queryOptions()
    );
    const item = items.find((entry) => entry.slug === params.slug);
    if (!item) {
      throw notFound();
    }
    return { title: item.title, author: item.authorHandle };
  },
  head: ({ loaderData }) => ({
    meta: loaderData
      ? [
          {
            title: `${loaderData.title} by @${loaderData.author} · ${SITE_NAME}`,
          },
        ]
      : [],
  }),
  component: FrontendRoute,
});
