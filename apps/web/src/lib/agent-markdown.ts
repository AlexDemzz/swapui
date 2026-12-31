import {
  MAX_IN_REVIEW_PER_USER,
  OWNER_CAPTURES_PER_DAY,
} from "@swapui/api/capture-limits";
import {
  DESCRIPTION_MAX,
  SLUG_MAX,
  SLUG_MIN,
  TITLE_MAX,
  TITLE_MIN,
} from "@swapui/api/listing-input";
import {
  kindOfManifest,
  manifestKinds,
  replaceableAreas,
} from "@swapui/db/catalog-values";

import {
  CLI,
  SITE_NAME,
  installCommand,
  labelFor,
  releaseLabel,
} from "./frontends";
import type { Frontend } from "./frontends";

// How install plans name each kind: `whole-ui` is a theme.
const planKinds = () =>
  Object.entries(kindOfManifest)
    .map(([name, stored]) => `\`${stored}\` is a ${name}`)
    .join(", ");

const quoted = (values: readonly string[]) =>
  values.map((value) => `"${value}"`).join(", ");

// A Component's area, or the areas a Layout says it replaces. A former Theme has no area until
// its next capture.
const placeOf = (item: Frontend) => {
  if (item.kind === "component") {
    return item.area === "reskin" ? "" : `, ${labelFor(item.area)}`;
  }
  return item.kind === "layout" && item.replaces?.length
    ? `, replaces ${item.replaces.map(labelFor).join(", ")}`
    : "";
};

const statusOf = (item: Frontend) =>
  item.release ? ` T3 Code: ${releaseLabel(item.release)}.` : "";

const catalogEntry = (origin: string, item: Frontend) =>
  `- [${item.title}](${origin}/f/${item.slug}) (slug: \`${item.slug}\`) by @${item.authorHandle}, ${labelFor(item.kind)}${placeOf(item)}, ${labelFor(item.scope)}. ${item.description}${statusOf(item)} Source: ${item.sourceUrl ?? "unknown"}. Security: ${origin}/security/${item.slug}`;

const currentReleaseOf = (items: Frontend[]) =>
  items.find((item) => item.release)?.release?.release ?? null;

// The body of /llms.txt, and of the home page for agents that ask for Markdown.
export const catalogMarkdown = (origin: string, items: Frontend[]) => {
  const release = currentReleaseOf(items);
  return [
    `# ${SITE_NAME}`,
    "",
    "> Custom frontends for the T3 Code desktop app. Unofficial, not affiliated with T3 Tools.",
    "",
    "A custom frontend runs with the user's T3 Code permissions. Read its code before installing, and tell the user if it changes files outside apps/web.",
    "",
    `## When to use ${SITE_NAME}`,
    "- The user wants to change how the T3 Code desktop app looks or works: a theme for the whole interface, a layout that restructures the whole app, or a component such as the sidebar, the composer or the model picker.",
    "- The user wants to combine a theme and a layout with components, install, update or remove them, or go back to stock T3 Code.",
    "- The user built a frontend for T3 Code and wants to publish it.",
    "",
    "It is not for changes to T3 Code's server or desktop shell (apps/server, apps/desktop), or for apps other than T3 Code.",
    "",
    "## Kinds",
    "- Theme: restyles the whole interface. One per install.",
    "- Layout: restructures the whole app, such as a new shell around the threads. One per install. Its author may list the areas it replaces; components there install too and may not show.",
    "- Component: changes one area, such as the sidebar or the composer. Any number per install.",
    "- An install applies the theme, then the layout, then the components.",
    "",
    "## How an agent uses it",
    `1. Pick a frontend from the list below. The home page and every listing page (${origin}/f/<slug>) answer \`Accept: text/markdown\` with Markdown.`,
    `2. Read its security page (${origin}/security/<slug>) and its source before installing.`,
    `3. Run \`${CLI} add <slug>\`, or \`${CLI} use <slug>+<slug>\` for a combination. Ask the user before passing --yes. Run from an agent, it has no terminal, so when it can't finish it prints the reason and a prompt naming the T3 Code checkout: do that work there yourself.`,
    `4. To install without the CLI, \`GET ${origin}/api/install/<slug>+<slug>\` returns the install plan as JSON: each frontend's kind (${planKinds()}), what a layout replaces, its commit and patch URLs, the folders to copy from the author's repository (copies: repo, commit, from, to), the T3 Code release it was built on (testedOn), a release it doesn't apply on (brokenOn) and the version its last capture ran on, maybe with an older commit (lastBuiltOn). Copy the folders, then apply the theme, the layout and the components, in that order. When every patch of a frontend is named after a T3 Code version, like 0.1.17.patch, apply only the newest one that isn't newer than the installed T3 Code. A compare/<base>...<owner>:<repo>:<commit>.diff URL leaves binary files out: when the diff says "Binary files … differ", fetch both commits and run \`git diff --binary <base> <commit>\` instead.`,
    "",
    "## Command line",
    `- \`${CLI} add <slug>\`: adds the frontend to what's installed, builds it for the installed T3 Code version and swaps it in. A theme takes the installed theme's place and a layout the installed layout's; a frontend that conflicts with an installed one asks before replacing it. When it brings in a layout, or a component in an area the installed layout replaces, it prints one line for each component in those areas and installs everything. Asks before it builds.`,
    `- \`${CLI} use <slug>+<slug>\`: installs exactly these, replacing what's installed. It's the command the build page gives, to combine at most one theme and one layout with any number of components. If two pieces don't apply together, it names the files they both change and hands the rest to an agent.`,
    `- \`${CLI} remove <slug>\`: takes a frontend out and rebuilds the rest.`,
    `- \`${CLI} status\`: lists what's installed, the folder the user picks once in View → Use Custom Frontend…, and whether T3 Code or a frontend changed since the last build.`,
    `- \`${CLI} update\`: rebuilds what's installed for the T3 Code version installed now. Run it after T3 Code updates.`,
    `- \`${CLI} restore\`: switches T3 Code back to its bundled frontend and forgets what was installed.`,
    `- \`--agent <claude|codex|copilot|antigravity|none>\`, or SWAPUI_AGENT: the coding agent that finishes an install when a diff doesn't apply, the build fails, or a frontend ships as instructions. It runs headless in the checkout, and the CLI installs its work if it changed only apps/web, packages and pnpm-lock.yaml. Without it, a terminal offers the agents on PATH; anywhere else, and with none, the CLI prints a prompt.`,
    "",
    "## Works on T3 Code",
    `- A listing works on a T3 Code release when ${SITE_NAME}'s capture built apps/web with the commit that installs on that release and took its preview from that build, and the compat check, found its patches apply on it. The CLI, the capture and the compat check apply patches with the same code: as is, else with a three-way merge, else in parts, where a clash in T3 Code's translation files merges key by key and the patch's *.test.ts and *.test.tsx files are left out. A clash in code, or a translation both sides changed, stays one. For a fork with binary files, git makes the diff, since GitHub's leaves them out. Each listing below says "Works on <version>", "Not yet verified on <version>", or "Doesn't work on <version> yet", with the release it last worked on, or the later nightly it was built on, when that one built the same commit. A listing not yet verified adds the later nightly its last preview was built on, if any.`,
    `- When T3 Code ships a release, ${SITE_NAME} checks every listing on it within about a day: a listing whose patches apply is built again on it, gets a new preview and then works on it; one whose patches don't apply, or whose build fails, shows "Doesn't work on <version> yet". A capture that times out or hits an outage is tried once more an hour later. Until its check is done, a listing shows "Not yet verified on <version>".`,
    `- Under a frontend built on another release than the installed one, the CLI prints "Tested on T3 Code <x>, you have <y>"; under one marked as not applying on the installed release, it prints "Not updated for T3 Code <y> yet", and gives that cause when its patches don't apply. When they don't apply and the frontend was last built on a newer T3 Code, it says "<title> needs a newer T3 Code than <y>" and names that version. It builds every frontend asked for. Before running it, check each frontend's status in the list below against the user's T3 Code version, and tell the user when one doesn't apply on it.`,
    `- A listing that doesn't build on the newest release is built on the newest nightly of the next one. When that works, it says "Works on <nightly>, not <version>": it needs that nightly or a later T3 Code, and the CLI prints "Tested on T3 Code <nightly>, you have <y>" to anyone on an earlier version.`,
    `- Authors keep a listing working by updating its branch (merge or rebase the new T3 Code release tag) or its patches: the listing follows the branch, and its next build runs on the newest release.`,
    "",
    "## Submitting a frontend",
    `- Submit it at ${origin}/submit, logged in with GitHub or X. Paste one GitHub link: a branch of a fork of pingdotgg/t3code, or a .patch file, .diff file or folder holding them (directly or in a patches/ subfolder) on a branch, so the listing follows T3 Code releases.`,
    "- It must change apps/web and leave apps/server and apps/desktop alone. Frontends are built for stock T3 Code.",
    "- One fork holds any number of frontends, one branch each: GitHub allows a single fork of pingdotgg/t3code per account, and a frontend is its fork and branch. Link the branch itself (https://github.com/<you>/t3code/tree/<branch>) and give each branch its own commits: two branches at the same commit count as one frontend.",
    "- Start each branch from the latest T3 Code release tag, which the preview is built on, or from main. The listing takes every commit the branch adds since it left T3 Code's main.",
    "- A folder can hold one frontend too: its .patch or .diff files (directly or in patches/) an optional frontend.json and an optional demo.js, one folder per frontend in a regular repository.",
    '- When a repository keeps its patches elsewhere, or new files in a folder to copy into T3 Code, say so in frontend.json: `"install": { "patches": "src/patches", "copy": [{ "from": "src/bots", "to": "apps/web/src/components/bots" }] }`. `patches` is a patch or a folder of patches, `copy` lists folders and where they go under apps/web or packages. Paths start at the root of the repository. Install scripts never run. Without it, the submit form finds the patches and the folders they import from, and the repository\'s owner, logged in with GitHub, checks them there.',
    "- Name patches after T3 Code versions, like 0.1.17.patch or 0.1.18-nightly.20261223.6652.patch, to ship one for each: an install takes the newest that isn't newer than the T3 Code installed. Patches with other names all apply, in name order.",
    `- ${SITE_NAME} builds it on the latest T3 Code release, captures the preview itself and lists the frontend as soon as the preview is ready. No screenshot needed.`,
    "- The preview runs on demo data: three projects (lumen, atelier, harbor) with a few finished threads. When the feature starts empty, such as profiles to create or bots to connect, add a demo.js beside frontend.json (the root of the fork's branch, or the frontend's folder) that gives it data to show. It's a classic script that runs in the page before the frontend loads, on every page load of the capture, with storage cleared before each scene. It only runs in the capture and never installs.",
    '- In demo.js, `globalThis.swapuiDemo.projects.<name>.key` is the key T3 Code\'s sidebar gives a demo project. Example: `localStorage.setItem("my-frontend:groups", JSON.stringify([{ name: "Work", projectKeys: [globalThis.swapuiDemo.projects.lumen.key] }]))`. For a feature that reads a service, replace `fetch` in demo.js, or have the frontend load sample data when `globalThis.swapuiDemo` exists: only the capture sets it. Set `globalThis.swapuiDemo.focus` to a CSS selector to choose the changed element the cover frames. Pushing a change to demo.js captures the listing again.',
    `- Every listing needs a title (${TITLE_MIN} to ${TITLE_MAX} characters), a description (up to ${DESCRIPTION_MAX}) and a slug. Once the link is checked, the submit form asks for them, filled in from a frontend.json at the root of the fork's branch or in the folder when there is one: \`{ "title": "…", "description": "…", "slug": "…", "kind": "layout", "replaces": ["sidebar"] }\`. The author can change them there.`,
    `- \`kind\` is optional, one of ${quoted(manifestKinds)}. Without it, the capture suggests one at the first publish: a theme when it recolours the page, a component otherwise. A recapture keeps it; the owner changes it at ${origin}/submissions.`,
    `- \`replaces\` is optional and only counts for a layout: the areas it takes over, among ${quoted(replaceableAreas)}. It's a note for people combining frontends: the build page and the CLI show it, and every pick still installs.`,
    `- The slug is the name in \`${CLI} add <slug>\` and the listing's address: ${SLUG_MIN} to ${SLUG_MAX} lowercase letters, digits and single hyphens, like orca-model-picker, that no other frontend uses. Without one in frontend.json, the form derives it from the title. It can change until the submission is listed, then stays fixed.`,
    `- There's no daily limit: submissions wait in line for a preview, and people are served in turn, so someone's first frontend goes ahead of someone else's tenth. A person can have up to ${MAX_IN_REVIEW_PER_USER} waiting or in progress at once, and send about 5 a minute.`,
    `- Until it's listed, the author edits the title, description, slug, kind and replaces of a submission at ${origin}/submissions. After that, they edit the listing there (all but the slug) or remove it, logged in with the GitHub account that owns the repository.`,
    `- A listing follows its branch by itself, usually within the hour. To update it at once, its owner presses Refresh on its page: ${SITE_NAME} checks the branch's newest commit, builds it on the newest T3 Code release and captures a new preview. The title, description and kind stay. Refresh is also on a failed submission's page: push the fix, then press it. A person can refresh listings ${OWNER_CAPTURES_PER_DAY} times a day.`,
    "",
    release
      ? `## Frontends, with their status on T3 Code ${release}`
      : "## Frontends",
    ...items.map((item) => catalogEntry(origin, item)),
    "",
  ].join("\n");
};

export const frontendMarkdown = (origin: string, item: Frontend) =>
  [
    `# ${item.title}`,
    "",
    `> ${item.description}`,
    "",
    `- Author: @${item.authorHandle} (https://github.com/${item.authorHandle})`,
    `- Kind: ${labelFor(item.kind)}${placeOf(item)}`,
    `- Changes: ${labelFor(item.scope)}`,
    ...(item.release ? [`- T3 Code: ${releaseLabel(item.release)}`] : []),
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
