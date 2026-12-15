import { SITE_REPO_URL } from "@swapui/api/site-repo";
import { Link, createFileRoute } from "@tanstack/react-router";

import { CONTACT_URL, LegalPage, LegalSection } from "@/components/legal-page";
import { SITE_NAME } from "@/lib/frontends";

const ContactPage = () => (
  <LegalPage title="Contact" updated="December 14, 2026">
    <LegalSection title="Questions and feedback">
      <p>
        {SITE_NAME} is run in the open.{" "}
        <a href={CONTACT_URL} rel="noopener noreferrer" target="_blank">
          Message me on X
        </a>{" "}
        for questions, ideas or anything about the site, the catalog or the
        command line.
      </p>
    </LegalSection>
    <LegalSection title="Bugs and requests">
      <p>
        If the site or the command line does something wrong, open an issue on{" "}
        <a
          href={`${SITE_REPO_URL}/issues`}
          rel="noopener noreferrer"
          target="_blank"
        >
          GitHub
        </a>{" "}
        with what you ran, what you expected and what happened. The T3 Code
        version and your operating system help.
      </p>
    </LegalSection>
    <LegalSection title="Reporting a listing">
      <p>
        If a frontend is broken, misleading or does something harmful, send its
        link on X or in a GitHub issue. Listings that break the{" "}
        <Link to="/terms">terms</Link> are removed. For a security problem,
        message me on X rather than in a public issue.
      </p>
    </LegalSection>
    <LegalSection title="Your listings and account">
      <p>
        Authors edit or remove their listings from{" "}
        <Link to="/submissions">Submissions</Link>, logged in with the GitHub
        account that owns the repository. Delete your account and its data from{" "}
        <Link to="/account">Account</Link>; the{" "}
        <Link to="/privacy">privacy policy</Link> says what is kept.
      </p>
    </LegalSection>
  </LegalPage>
);

export const Route = createFileRoute("/contact")({
  head: () => ({ meta: [{ title: `Contact · ${SITE_NAME}` }] }),
  component: ContactPage,
});
