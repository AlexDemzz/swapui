import { Link, createFileRoute } from "@tanstack/react-router";

import { LegalPage, LegalSection } from "@/components/legal-page";
import { SITE_NAME } from "@/lib/frontends";

const PrivacyPage = () => (
  <LegalPage title="Privacy policy" updated="December 14, 2026">
    <LegalSection title="Browsing">
      <p>
        You can browse and install frontends without an account. {SITE_NAME}{" "}
        runs no analytics or ad trackers and sets no cookies until you log in.
        When the CLI finishes an install, it adds one to that listing&apos;s
        count for the day. The count holds nothing about you.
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
        Delete your account from{" "}
        <Link className="underline underline-offset-4" to="/account">
          Account
        </Link>
        : your logins and submissions are deleted at once. Your daily preview
        counts stay, under an id that no longer leads to you, so the site&apos;s
        daily budget holds. Frontends already in the catalog stay listed, since
        they belong to the GitHub account that owns each repository; remove them
        from Submissions first if you want them gone. You can also revoke{" "}
        {SITE_NAME}&apos;s access at any time from your GitHub or X settings.
      </p>
    </LegalSection>
  </LegalPage>
);

export const Route = createFileRoute("/privacy")({
  head: () => ({ meta: [{ title: `Privacy policy · ${SITE_NAME}` }] }),
  component: PrivacyPage,
});
