import { CAPTURES_PER_USER_PER_DAY } from "@swapui/api/capture-limits";
import { appRouter } from "@swapui/api/routers/index";
import { MAX_IN_REVIEW } from "@swapui/api/submission-input";
import { createFileRoute } from "@tanstack/react-router";

import { CLI, SITE_NAME, labelFor } from "@/lib/frontends";
import { PREVIEW_T3_VERSION } from "@/lib/submit-rules";
import { captureDispatch, getDb } from "@/services";

const handler = async ({ request }: { request: Request }) => {
  const caller = appRouter.createCaller({
    db: getDb(),
    session: null,
    capture: captureDispatch(),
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
    `- \`${CLI} use <slug>\`: builds the frontend for the installed T3 Code version and swaps it in. Asks before it builds.`,
    `- \`${CLI} use <slug>+<slug>\`: combines a theme with components. If two pieces conflict, it stops and prints a prompt an agent can finish with.`,
    `- \`${CLI} check\`: tells whether T3 Code or one of the installed frontends changed since the last build.`,
    `- \`${CLI} update\`: rebuilds what was installed for the T3 Code version installed now. Run it after T3 Code updates.`,
    `- \`${CLI} where\`: prints the folder the user picks once in View → Use Custom Frontend…`,
    "",
    "## Sharing a frontend",
    `- Share it at ${origin}/submit, logged in with GitHub or X. Paste one GitHub link: a branch of a fork of pingdotgg/t3code, a .patch or .diff file, or a folder holding them (directly or in a patches/ subfolder).`,
    "- It must change apps/web and leave apps/server and apps/desktop alone. Only frontends for stock T3 Code are accepted, not for mods such as t3+.",
    `- ${SITE_NAME} builds it on T3 Code ${PREVIEW_T3_VERSION}, captures the preview itself and lists the frontend as soon as the preview is ready. No screenshot needed.`,
    "- A frontend.json in the folder can set `title` (2 to 80 characters) and `description` (up to 300).",
    `- Each person can send ${CAPTURES_PER_USER_PER_DAY} frontends a day (UTC), with at most ${MAX_IN_REVIEW} previews in progress at once.`,
    `- Authors edit or remove their listings at ${origin}/listings, logged in with the GitHub account that owns the repository.`,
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
