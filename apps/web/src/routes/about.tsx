import { SITE_REPO_URL } from "@swapui/api/site-repo";
import { Link, createFileRoute } from "@tanstack/react-router";

import { LegalPage, LegalSection } from "@/components/legal-page";
import { CLI, SITE_NAME } from "@/lib/frontends";

const AboutPage = () => (
  <LegalPage title={`About ${SITE_NAME}`} updated="December 14, 2026">
    <LegalSection title="What it is">
      <p>
        {SITE_NAME} is a community catalog of custom frontends for the T3 Code
        desktop app: themes that restyle the whole interface, and components
        that change one part of it, such as the sidebar, the composer or the
        model picker. It is an independent, open-source project, not affiliated
        with or endorsed by T3 Tools Inc. or the T3 Code team.
      </p>
    </LegalSection>
    <LegalSection title="How a frontend gets listed">
      <p>
        An author submits a link to a branch of their fork of T3 Code, or to
        .patch files. {SITE_NAME} builds it on the latest T3 Code release,
        captures the preview itself, runs automated checks on the code it
        changes and lists it once the preview is ready. Each listing has a
        security page showing those checks. No one reads the code for you, so
        read it before you install.
      </p>
    </LegalSection>
    <LegalSection title="How you install one">
      <p>
        <code>{CLI} add &lt;slug&gt;</code> builds the frontend for the T3 Code
        version you have and swaps it in. The{" "}
        <Link to="/build">build page</Link> combines one theme with components
        into a single <code>{CLI} use</code> command, and{" "}
        <code>{CLI} restore</code> puts the stock frontend back.
      </p>
    </LegalSection>
    <LegalSection title="Open source">
      <p>
        The site, the command line and the checks are open source on{" "}
        <a href={SITE_REPO_URL} rel="noopener noreferrer" target="_blank">
          GitHub
        </a>
        . Agents can read the whole catalog and the command line at{" "}
        <a href="/llms.txt">/llms.txt</a>. To ask a question or report a
        listing, see <Link to="/contact">Contact</Link>.
      </p>
    </LegalSection>
  </LegalPage>
);

export const Route = createFileRoute("/about")({
  head: () => ({ meta: [{ title: `About · ${SITE_NAME}` }] }),
  component: AboutPage,
});
