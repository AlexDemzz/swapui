import { appRouter } from "@swapui/api/routers/index";
import { createFileRoute } from "@tanstack/react-router";

import { CLI, SITE_NAME, labelFor } from "@/lib/frontends";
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
