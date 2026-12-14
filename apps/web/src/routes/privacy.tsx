import { createFileRoute } from "@tanstack/react-router";

import { CONTACT_URL, LegalPage, LegalSection } from "@/components/legal-page";
import { SITE_NAME } from "@/lib/frontends";

const PrivacyPage = () => (
  <LegalPage title="Privacy policy" updated="December 14, 2026">
    <LegalSection title="Browsing">
      <p>
        You can browse and install frontends without an account. {SITE_NAME}{" "}
        runs no analytics or ad trackers and sets no cookies until you log in.
      </p>
    </LegalSection>
    <LegalSection title="What we keep when you log in">
      <p>
        You log in with GitHub or X. From that account we keep the following:
      </p>
      <ul>
        <li>Your name, email address and profile picture.</li>
        <li>
          The access tokens GitHub or X give us, so your account stays linked.
          We only use them to read your profile and email, never to post.
        </li>
        <li>
          A session cookie that keeps you logged in, with the IP address and
          browser it was created from.
        </li>
        <li>
          The frontends you submit, their review status, and how many previews
          you generate each day, which we use to enforce rate limits.
        </li>
      </ul>
    </LegalSection>
    <LegalSection title="What is public">
      <p>
        A published listing shows your GitHub or X handle, profile picture, and
        the source link you submitted. Nothing else about your account is
        public.
      </p>
    </LegalSection>
    <LegalSection title="Where it lives">
      <p>
        Data is stored on Cloudflare, which hosts {SITE_NAME}. We don&apos;t
        sell it or share it with anyone else.
      </p>
    </LegalSection>
    <LegalSection title="Deleting your data">
      <p>
        To delete your account and everything linked to it,{" "}
        <a href={CONTACT_URL} rel="noopener noreferrer" target="_blank">
          message us on X
        </a>
        . You can also revoke {SITE_NAME}&apos;s access at any time from your
        GitHub or X settings.
      </p>
    </LegalSection>
  </LegalPage>
);

export const Route = createFileRoute("/privacy")({
  head: () => ({ meta: [{ title: `Privacy policy · ${SITE_NAME}` }] }),
  component: PrivacyPage,
});
