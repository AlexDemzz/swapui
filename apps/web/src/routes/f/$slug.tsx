import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, notFound } from "@tanstack/react-router";

import { FrontendPage } from "@/components/frontend-detail";
import { SITE_URL } from "@/lib/frontends";
import {
  OG_HEIGHT,
  OG_WIDTH,
  itemMetaDescription,
  itemOgImageAlt,
  itemOgImageUrl,
  itemPageTitle,
  itemSocialTitle,
  itemStructuredData,
} from "@/lib/og-meta";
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
    return {
      pageTitle: itemPageTitle(item),
      socialTitle: itemSocialTitle(item),
      description: itemMetaDescription(item),
      url: `${SITE_URL}/f/${item.slug}`,
      ogImage: itemOgImageUrl(item),
      ogImageAlt: itemOgImageAlt(item),
      structuredData: itemStructuredData(item),
    };
  },
  head: ({ loaderData }) => ({
    meta: loaderData
      ? [
          { title: loaderData.pageTitle },
          { name: "description", content: loaderData.description },
          { property: "og:url", content: loaderData.url },
          { property: "og:title", content: loaderData.socialTitle },
          { property: "og:description", content: loaderData.description },
          { property: "og:image", content: loaderData.ogImage },
          { property: "og:image:width", content: String(OG_WIDTH) },
          { property: "og:image:height", content: String(OG_HEIGHT) },
          { property: "og:image:type", content: "image/png" },
          { property: "og:image:alt", content: loaderData.ogImageAlt },
          { name: "twitter:card", content: "summary_large_image" },
          { name: "twitter:title", content: loaderData.socialTitle },
          { name: "twitter:description", content: loaderData.description },
          { name: "twitter:image", content: loaderData.ogImage },
          { name: "twitter:image:alt", content: loaderData.ogImageAlt },
        ]
      : [],
    scripts: loaderData
      ? [
          {
            type: "application/ld+json",
            children: JSON.stringify(loaderData.structuredData),
          },
        ]
      : [],
  }),
  component: FrontendRoute,
});
