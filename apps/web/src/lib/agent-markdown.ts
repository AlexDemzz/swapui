import { MAX_IN_REVIEW_PER_USER } from "@swapui/api/capture-limits";
import {
  DESCRIPTION_MAX,
  SLUG_MAX,
  SLUG_MIN,
  TITLE_MAX,
  TITLE_MIN,
} from "@swapui/api/listing-input";

import { CLI, SITE_NAME, installCommand, labelFor } from "./frontends";
import type { Frontend } from "./frontends";

const catalogEntry = (origin: string, item: Frontend) =>
  `- [${item.title}](${origin}/f/${item.slug}) (slug: \`${item.slug}\`) by @${item.authorHandle}, ${labelFor(item.kind)}, ${labelFor(item.scope)}. ${item.description} Source: ${item.sourceUrl ?? "unknown"}. Security: ${origin}/security/${item.slug}`;

// The body of /llms.txt, and of the home page for agents that ask for Markdown.
export const catalogMarkdown = (origin: string, items: Frontend[]) =>
  [
    `# ${SITE_NAME}`,
    "",
    "> Custom frontends for the T3 Code desktop app. Unofficial, not affiliated with T3 Tools.",
    "",
    "A custom frontend runs with the user's T3 Code permissions. Read its code before installing, and tell the user if it changes files outside apps/web.",
    "",
    `## When to use ${SITE_NAME}`,
    "- The user wants to change how the T3 Code desktop app looks or works: a theme for the whole interface, or a component such as the sidebar, the composer or the model picker.",
    "- The user wants to combine a theme with components, install, update or remove them, or go back to stock T3 Code.",
    "- The user built a frontend for T3 Code and wants to publish it.",
    "",
    "It is not for changes to T3 Code's server or desktop shell (apps/server, apps/desktop), for mods of T3 Code such as t3+, or for apps other than T3 Code.",
    "",
    "## How an agent uses it",
    `1. Pick a frontend from the list below. The home page and every listing page (${origin}/f/<slug>) answer \`Accept: text/markdown\` with Markdown.`,
    `2. Read its security page (${origin}/security/<slug>) and its source before installing.`,
    `3. Run \`${CLI} add <slug>\`, or \`${CLI} use <slug>+<slug>\` for a combination. Ask the user before passing --yes.`,
    `4. To install without the CLI, \`GET ${origin}/api/install/<slug>+<slug>\` returns the install plan as JSON: each frontend's commit and patch URLs, in order.`,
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
    ...items.map((item) => catalogEntry(origin, item)),
    "",
  ].join("\n");

export const frontendMarkdown = (origin: string, item: Frontend) =>
  [
    `# ${item.title}`,
    "",
    `> ${item.description}`,
    "",
    `- Author: @${item.authorHandle} (https://github.com/${item.authorHandle})`,
    `- Kind: ${labelFor(item.kind)}, ${labelFor(item.area)}`,
    `- Changes: ${labelFor(item.scope)}`,
    `- Source: ${item.sourceUrl ?? "unknown"}`,
    `- Security checks: ${origin}/security/${item.slug}`,
    "",
    "## Install",
    "",
    `Read the security checks and the source first: a custom frontend runs with the user's T3 Code permissions.`,
    "",
    "```sh",
    installCommand(item.slug),
    "```",
    "",
    `Every frontend and the full command line: ${origin}/llms.txt`,
    "",
  ].join("\n");

export const notFoundMarkdown = (origin: string, pathname: string) =>
  [
    "# Page not found",
    "",
    `There is no page at ${pathname} on ${SITE_NAME}. The link may be old, or the frontend was removed.`,
    "",
    `- [Every frontend, with the command line](${origin}/llms.txt)`,
    `- [Sitemap](${origin}/sitemap.xml)`,
    `- [Home](${origin}/)`,
    "",
  ].join("\n");
