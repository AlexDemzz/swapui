import { SITE_REPO_URL } from "@swapui/api/site-repo";
import { createFileRoute } from "@tanstack/react-router";

import { CONTACT_URL } from "@/components/legal-page";
import { SITE_NAME, SITE_TAGLINE, SITE_URL } from "@/lib/frontends";

const HOME_URL = `${SITE_URL}/`;
const ORGANIZATION_ID = `${SITE_URL}/#organization`;
const NPM_URL = "https://www.npmjs.com/package/swapui";
const DESCRIPTION =
  "A catalog of custom frontends for the T3 Code desktop app: themes and components you install with one command.";

const STRUCTURED_DATA = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": ORGANIZATION_ID,
      name: SITE_NAME,
      url: HOME_URL,
      logo: `${SITE_URL}/favicon.svg`,
      description: DESCRIPTION,
      sameAs: [SITE_REPO_URL, CONTACT_URL, NPM_URL],
      contactPoint: {
        "@type": "ContactPoint",
        contactType: "customer support",
        url: CONTACT_URL,
      },
    },
    {
      "@type": "WebSite",
      name: SITE_NAME,
      url: HOME_URL,
      description: DESCRIPTION,
      publisher: { "@id": ORGANIZATION_ID },
    },
    {
      "@type": "SoftwareApplication",
      name: SITE_NAME,
      alternateName: `${SITE_NAME} CLI`,
      url: HOME_URL,
      description: DESCRIPTION,
      applicationCategory: "DeveloperApplication",
      operatingSystem: "macOS, Windows, Linux",
      downloadUrl: NPM_URL,
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      keywords: `${SITE_TAGLINE}, T3 Code themes, T3 Code components`,
      publisher: { "@id": ORGANIZATION_ID },
    },
  ],
};

export const Route = createFileRoute("/_feed/")({
  head: () => ({
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify(STRUCTURED_DATA),
      },
    ],
  }),
  component: () => null,
});
