import { Link, createFileRoute } from "@tanstack/react-router";

import { CONTACT_URL, LegalPage, LegalSection } from "@/components/legal-page";
import { SITE_NAME } from "@/lib/frontends";

const TermsPage = () => (
  <LegalPage title="Terms of service" updated="December 14, 2026">
    <LegalSection title="What this site is">
      <p>
        {SITE_NAME} is a community catalog of custom frontends for T3 Code. It
        is an independent project, not affiliated with or endorsed by T3 Tools
        Inc. or the T3 Code team.
      </p>
    </LegalSection>
    <LegalSection title="Installing a frontend">
      <p>
        Frontends are written by their authors, not by us. A custom frontend
        runs inside T3 Code with full access: it can read your conversations and
        run commands. We check each submission automatically, and it&apos;s
        listed once it builds: no one reads its code for you, and we can&apos;t
        guarantee that any frontend is safe or works. Read its security report
        and source before you install it. You install it at your own risk.
      </p>
    </LegalSection>
    <LegalSection title="Submitting a frontend">
      <ul>
        <li>Only submit code you wrote or have the right to share.</li>
        <li>
          Don&apos;t submit code that collects data without telling users, hides
          what it does, or harms their machine.
        </li>
        <li>
          By submitting, you let us build it, generate previews of it, and show
          it on {SITE_NAME}.
        </li>
        <li>
          We can decline or remove any listing, and suspend accounts that break
          these rules.
        </li>
      </ul>
    </LegalSection>
    <LegalSection title="No warranty">
      <p>
        {SITE_NAME} is provided as is, without warranty of any kind. We&apos;re
        not liable for any damage caused by using the site or a frontend listed
        on it.
      </p>
    </LegalSection>
    <LegalSection title="Changes and contact">
      <p>
        We may update these terms; the date above shows the latest version. How
        we handle your data is described in the{" "}
        <Link to="/privacy">privacy policy</Link>. Questions or a listing to
        report?{" "}
        <a href={CONTACT_URL} rel="noopener noreferrer" target="_blank">
          Message us on X
        </a>
        .
      </p>
    </LegalSection>
  </LegalPage>
);

export const Route = createFileRoute("/terms")({
  head: () => ({ meta: [{ title: `Terms of service · ${SITE_NAME}` }] }),
  component: TermsPage,
});
