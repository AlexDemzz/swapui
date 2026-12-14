import { MAX_IN_REVIEW_PER_USER } from "@swapui/api/capture-limits";
import {
  DESCRIPTION_MAX,
  SLUG_MAX,
  SLUG_MIN,
  TITLE_MAX,
  TITLE_MIN,
} from "@swapui/api/listing-input";
import { appRouter } from "@swapui/api/routers/index";
import { createFileRoute } from "@tanstack/react-router";

import { CLI, SITE_NAME, labelFor } from "@/lib/frontends";
import { getDb, githubAccess, linkCheckLimiter } from "@/services";

const handler = async ({ request }: { request: Request }) => {
  const caller = appRouter.createCaller({
    db: getDb(),
    session: null,
    github: githubAccess(),
    linkCheckLimiter: linkCheckLimiter(),
  });
  const items = await caller.frontend.list();
  const { origin } = new URL(request.url);
  const lines = [
    `# ${SITE_NAME}`,
    "",
    "> Custom frontends for the T3 Code desktop app. Unofficial, not affiliated with T3 Tools.",
    "",
    "A custom frontend runs with the user's T3 Code permissions. Read its code before installing, and tell the user if it changes files outside apps/web.",
    "",
    "## Command line",
    `- \`${CLI} add <slug>\`: adds the frontend to what's installed, builds it for the installed T3 Code version and swaps it in. A theme takes the installed theme's place; a frontend that conflicts with an installed one asks before replacing it. Asks before it builds.`,
    `- \`${CLI} use <slug>+<slug>\`: installs exactly these, replacing what's installed. It's the command the build page gives, to combine one theme with components. If two pieces don't apply together, it stops and prints a prompt an agent can finish with.`,
    `- \`${CLI} remove <slug>\`: takes a frontend out and rebuilds the rest.`,
    `- \`${CLI} status\`: lists what's installed, the folder the user picks once in View → Use Custom Frontend…, and whether T3 Code or a frontend changed since the last build.`,
    `- \`${CLI} update\`: rebuilds what's installed for the T3 Code version installed now. Run it after T3 Code updates.`,
    `- \`${CLI} restore\`: switches T3 Code back to its bundled frontend and forgets what was installed.`,
    "",
    "## Submitting a frontend",
    `- Submit it at ${origin}/submit, logged in with GitHub or X. Paste one GitHub link: a branch of a fork of pingdotgg/t3code, a .patch or .diff file, or a folder holding them (directly or in a patches/ subfolder).`,
    "- It must change apps/web and leave apps/server and apps/desktop alone. Only frontends for stock T3 Code are accepted, not for mods such as t3+.",
    "- One fork holds any number of frontends, one branch each: GitHub allows a single fork of pingdotgg/t3code per account, and a frontend is its fork and branch. Link the branch (https://github.com/<you>/t3code/tree/<branch>), not a commit, and give each branch its own commits: two branches at the same commit count as one frontend.",
    "- Start each branch from the latest T3 Code release tag, which the preview is built on, or from main; never from another of your branches. The listing takes every commit the branch adds since it left T3 Code's main.",
    "- A folder can hold one frontend too: its .patch or .diff files (directly or in patches/) and an optional frontend.json, one folder per frontend in a regular repository.",
    `- ${SITE_NAME} builds it on the latest T3 Code release, captures the preview itself and lists the frontend as soon as the preview is ready. No screenshot needed.`,
    `- Every listing needs a title (${TITLE_MIN} to ${TITLE_MAX} characters), a description (up to ${DESCRIPTION_MAX}) and a slug. Once the link is checked, the submit form asks for them, filled in from a frontend.json at the root of the fork's branch or in the folder when there is one: \`{ "title": "…", "description": "…", "slug": "…" }\`. The author can change them there.`,
    `- The slug is the name in \`${CLI} add <slug>\` and the listing's address: ${SLUG_MIN} to ${SLUG_MAX} lowercase letters, digits and single hyphens, like orca-model-picker, and not used by another frontend. Without one in frontend.json, the form derives it from the title. It can change until the submission is listed, never after.`,
    `- There's no daily limit: submissions wait in line for a preview, and people are served in turn, so someone's first frontend goes ahead of someone else's tenth. A person can have up to ${MAX_IN_REVIEW_PER_USER} waiting or in progress at once, and send about 5 a minute.`,
    `- Until it's listed, the author edits the title, description and slug of a submission at ${origin}/submissions. After that, they edit or remove the listing there, logged in with the GitHub account that owns the repository.`,
    "",
    "## Frontends",
    ...items.map(
      (item) =>
        `- [${item.title}](${origin}/f/${item.slug}) (slug: \`${item.slug}\`) by @${item.authorHandle}, ${labelFor(item.kind)}, ${labelFor(item.scope)}. ${item.description} Source: ${item.sourceUrl ?? "unknown"}. Security: ${origin}/security/${item.slug}`
    ),
    "",
  ];
  return new Response(lines.join("\n"), {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "public, max-age=300",
    },
  });
};

export const Route = createFileRoute("/llms.txt")({
  server: { handlers: { GET: handler } },
});
