# Swapui

Swapui is a catalog of custom frontends for the [T3 Code](https://github.com/pingdotgg/t3code) desktop app, served at [swapui.com](https://swapui.com). People browse themes, layouts and components, combine them in the builder, and install them with one command. Swapui is unofficial and not affiliated with T3 Tools.

## Kinds

Every listing is one of three kinds:

- **Theme** restyles the whole interface. Stored, and sent in install plans, as `whole-ui`, with the area `reskin`.
- **Layout** restructures the whole app, such as a new shell around the threads. Stored as `layout`, with the area where the capture found its change, and the areas it replaces when its author lists them.
- **Component** changes one area, such as the sidebar or the composer. Stored as `component`, with that area.

An install holds at most one Theme and one Layout, and any number of Components. Patches apply in that order: Theme, then Layout, then Components.

## From submission to listing

1. **Submit.** An author signed in with GitHub or X pastes one GitHub link at `/submit`: a branch of a `pingdotgg/t3code` fork, or a `.patch` file, `.diff` file or folder holding them on a branch, so the listing follows T3 Code releases. Once the server has read the link, the form asks for the listing's title, description and slug, filled in from a `frontend.json` at the branch root or in the folder when there is one. The author can edit them until the submission is listed.
2. **Validate.** The server reads the change from GitHub and accepts a change that touches `apps/web` and leaves `apps/server` and `apps/desktop` alone.
3. **Capture.** Swapui dispatches `.github/workflows/capture.yml`, which runs `packages/capture` on a GitHub Actions Linux runner: it builds exactly the commit or patches the server validated on T3 Code and screenshots it with demo data. Authors never supply images; a [demo script](#demo-scripts) gives a feature the data it needs to show. Submissions wait in a queue with no daily limit per person. It serves people in turn: the next capture goes to whoever was served longest ago, people before recaptures, oldest submission first. The caps live in `packages/api/src/capture-limits.ts`: 6 captures running at once, of which at most 4 recaptures so people's submissions always find a free slot, 500 starts per UTC day as a safety net, 25 submissions waiting or in progress per person against spam, 25 minutes per job, 10 MB per cover. Checking a link costs about 15 to 25 GitHub calls and a submission checks twice, so the `LINK_CHECKS` rate limit allows 10 checks a minute per person. The queue moves when a submission is sent, when a capture reports back and every 5 minutes on a Worker Cron Trigger (`apps/web/src/server.ts`), never on page loads.
4. **Store.** The runner posts the PNG back to `/api/capture/<id>`, authenticated with `CAPTURE_TOKEN`. The server stores it in the `COVERS` R2 bucket and serves it at `/covers/<id>.png`.
5. **Publish.** A successful capture publishes the listing right away. A failure or a timeout marks the submission failed with its reason, shown at `/submissions`.
6. **Check conflicts.** Right after it publishes, the capture workflow runs `.github/workflows/compat.yml`: `packages/capture/src/compat.mjs` applies the listing with every other listing that touches one of its files onto the same T3 Code release (or onto the nightly one of them was built on, when it needs the next release), in install order (theme, then layout, then components either way round), the way `npx swapui` applies patches, and posts the pairs that don't apply together to `/api/compat`, authenticated with `CAPTURE_TOKEN`. The builder hides a listing that conflicts with a pick, and `npx swapui add` asks before replacing it. When GitHub marks a new T3 Code release as latest, the hourly refresh starts the same check on every pair, and the stored conflicts move to that release. Each listing keeps when its conflicts were last checked, so a report only changes the pairs of listings no later run has tested, and the builder and the CLI read the conflicts of the newest release a run reported on.
7. **Follow the source.** A listing tracks its branch or patches. Installs and an hourly refresh (the Worker's Cron Trigger, `apps/web/src/lib/refresh.ts`; `.github/workflows/refresh.yml` runs it now through `/api/refresh`) ask GitHub for the source's head commit at most every 10 minutes. Its date is the "Last update" on cards and listing pages, stored in `source_committed_at` and left out while unknown. Only a new head runs the submission checks again, and a passing one that changes what installs becomes the listing's commit. Anything else keeps the last good one. The refresh then recaptures listings whose cover shows an older commit, one at a time per listing, once per commit, up to 30 a day from a budget of their own. A new commit is "Not yet verified" on the newest release until its recapture succeeds; when the recapture finds that its patches don't apply or its build fails there, it "Doesn't work on" it "yet".
8. **Follow T3 Code releases.** A listing works on a T3 Code release when a capture built apps/web with the commit that installs on that release, and the compat check of step 6, found its patches apply on it. The CLI, the capture and the compat check all apply them with `packages/cli/src/assemble.ts`: as is, else with a three-way merge, else in parts, where T3 Code's translation files merge key by key and the patch's tests are left out. A clash in code, or a translation both sides changed, stays one. GitHub's diff of a fork leaves binary files out, so git makes it instead when it has some; the capture always does. The listing page and its security page say "Works on" the newest release, "Not yet verified on" it, or "Doesn't work on" it "yet", adding the release it last worked on when that release built the same commit; the listing page shortens that case to "Works on <last> · not <newest> yet". When a nightly of a later release built the same commit, they add that nightly instead, and the listing page says "Built for a <next> test version (nightly) · doesn't work on <newest> yet". A listing not yet verified whose last capture ran on such a nightly says "Last built for a <next> test version (nightly) · not yet verified on <newest>". When the compat sweep of a new release reports, Swapui stores the release in `t3_release`, marks each listing whose patches don't apply on it with `brokenOn`, and queues a recapture on it for every other listing not built on it yet, most installed first. A listing whose patches or fork base couldn't be downloaded, even on a second try, is reported as `unreachable`: it isn't marked and gets its recapture. Release recaptures draw from their own budget of 300 a day (`RELEASE_CAPTURES_PER_DAY`), queued up to 100 at a time, so the catalog is verified within a day of a release while the refresh's 30 stay for sources that moved; the hourly refresh queues any left over. A successful one sets `builtFor` to the release and replaces the cover. One whose patches don't apply or whose build fails marks the listing `brokenOn` the release it built on, with the reason shown to its author at `/submissions`; one that times out or hits an outage is queued once more after an hour, and only a second failure marks it. Either way the listing and its cover stay as they were. Authors keep a listing working by updating its branch from the new release tag, or its patches: the listing follows the source, and the new commit is built on the newest release.

A listing whose patches don't apply or whose build fails on the newest release is built again, in the same capture, on the newest nightly of the next release (`vX.Y.Z-nightly.…`). When that build works, the listing publishes with that nightly as `builtFor`. Its page says "Needs a <next> test version (nightly) · doesn't work on <newest> yet", and its security page "Works on <nightly>, not <newest>". The install plan's `testedOn` is then the nightly, so the CLI prints "Tested on T3 Code <nightly>, you have <y>" to anyone on an earlier version. Its compat check runs on that nightly, and marks it `brokenOn` the newest release when its patches don't apply there. Release recaptures skip it until the next release ships, then verify it on that one. When the nightly build fails too, the capture reports the failure on the newest release.

One fork holds any number of frontends, one branch each. GitHub allows a single fork of `pingdotgg/t3code` per account, and a frontend is its fork and branch, so each branch with its own commit is listed on its own; two branches at the same commit count as one frontend. Authors link the branch itself. Start each branch from the latest T3 Code release tag, which the preview is built on, or from `main`: the listing takes every commit the branch adds since it left T3 Code's `main`. A regular repository can instead hold one folder per frontend, each with its patches, an optional `frontend.json` and an optional `demo.js`.

### Assembled frontends

Some repositories keep their patches in another folder, or new files in a folder their own script copies into T3 Code. `install` in `frontend.json` says which files make the frontend, so nothing has to move and no script runs:

```json
{
  "install": {
    "patches": "src/patches",
    "copy": [{ "from": "src/bots", "to": "apps/web/src/components/bots" }]
  }
}
```

- `patches`: a `.patch` or `.diff` file, or a folder holding them.
- `copy`, optional: up to 5 folders of plain files and where each goes, under `apps/web` or `packages`, where nothing is yet. A push that changes one updates the listing like a change to its patches.
- Paths start at the root of the repository.

Without `install`, `/submit` works it out: it finds the repository's patches, and reads their added imports to tell which folders they need and where. The repository's owner, logged in with GitHub, checks the result and can change it; an organization's repository says it in `frontend.json`. Swapui stores it in the listing's `source_check`, so a maintainer can also seed one. The author's `frontend.json` always wins, also after the listing is up.

When a push can't install, such as a copied folder that was renamed, the listing keeps its last commit and its author reads why at `/submissions`.

Patches all named after a T3 Code version, such as `0.1.17.patch` and `0.1.18-nightly.20261223.6652.patch`, are the same frontend for each version: an install takes the newest one that isn't newer than the T3 Code it builds, or else the oldest. Swapui keeps the 3 newest releases and the 2 newest nightlies.

A `frontend.json` holds the same fields as the form: a title of 2 to 80 characters, a description of up to 280 and a slug. The slug is the name in `npx swapui add <slug>` and the listing's address, like an npm package name: 3 to 40 lowercase letters, digits and single hyphens, one that no other frontend uses or used. Without one, the form derives it from the title. It can change until the submission is listed, then stays fixed so installs and links keep working.

It can also declare the kind, and a Layout what it replaces, with these values:

- `kind`, optional: `"theme"`, `"layout"` or `"component"` (`manifestKinds` in `packages/db/src/catalog-values.ts`). Without it, the capture suggests one at the first publish: a Theme when it recolours the page, a Component otherwise. A recapture keeps it; the owner changes it at `/submissions`.
- `replaces`, optional, Layouts only: the areas the Layout takes over, among `"sidebar"`, `"composer"`, `"model-picker"`, `"thread"`, `"thread-details"`, `"right-panel"`, `"command-palette"`, `"home"`, `"usage"` and `"settings"` (`replaceableAreas`, every area but `reskin`). Only a Layout keeps it. It's a note for people combining frontends: the builder shows it on those areas' steps, the CLI prints it, and every pick still installs.

```json
{
  "title": "Workspace shell",
  "description": "Replaces the thread sidebar with project groups, tabs and Mission Control.",
  "slug": "workspace-shell",
  "kind": "layout",
  "replaces": ["sidebar"]
}
```

### Demo scripts

The preview runs on demo data: three projects, `lumen`, `atelier` and `harbor`, with a few finished threads. A feature that starts empty, such as profiles to create or bots to connect, gets its data from a `demo.js` beside `frontend.json`: at the root of the fork's branch, or in the frontend's folder.

```js
const { atelier, harbor, lumen } = globalThis.swapuiDemo.projects;

localStorage.setItem(
  "my-frontend:groups",
  JSON.stringify([
    { name: "Work", projectKeys: [lumen.key, harbor.key] },
    { name: "Design", projectKeys: [atelier.key] },
  ])
);
```

- It's a classic script that runs in the page before the frontend loads, on every page load of the capture. Storage is cleared before each scene, so write everything the feature reads.
- `globalThis.swapuiDemo.projects` holds each demo project's `key`, the one T3 Code's sidebar gives it.
- A feature that reads a service gets its data from the script too: replace `fetch` there, or have the frontend load sample data when `globalThis.swapuiDemo` exists. Only the capture sets it.
- `globalThis.swapuiDemo.focus`, optional: a CSS selector of the element the cover frames, such as `"[data-my-groups]"`. It counts in the scenes where the frontend changed something there.
- It only runs in the capture and never installs. When it throws, the capture goes on without the rest of it.
- Pushing a change to it captures the listing again, like any change to the frontend.

Swapui's maintainers can add one for a listing whose author has none: `packages/capture/demos/<slug>.js`. The author's `demo.js` always goes first. Pushing one to `main` captures the listing again once that push is deployed: `deploy.yml` then calls `.github/workflows/recapture.yml`, which goes through `/api/recapture/<slug>`, authenticated with `CAPTURE_TOKEN`. A deploy that fails, is cancelled or is skipped recaptures nothing. Run `recapture.yml` by hand with a slug to capture any listing again.

Authors follow their submissions at `/submissions`. They edit the title, description, slug, kind and replaces until a submission is listed, then edit the listing (all but the slug) or remove it there, signed in with the GitHub account that owns the repository. **Refresh**, on a listing's page or a failed submission's, runs everything again at once from the branch's newest commit: the submission checks, the capture on the newest T3 Code release and the conflict check. The title, description and kind stay as the author set them. A person can refresh listings 20 times a day (`OWNER_CAPTURES_PER_DAY`), one update at a time per listing, and the queue serves those before the refresh's own recaptures. `/listings` redirects to it.

## CLI

`packages/cli` is the `swapui` npm package and the only install path the site shows. It needs Node 22.18 or newer, git and npx. It reads the installed T3 Code version on macOS; elsewhere, pass `--t3 <version>`.

| Command | What it does |
| --- | --- |
| `npx swapui add <slug>…` | Adds frontends to what's installed, then rebuilds. A Theme takes the installed Theme's place and a Layout the installed Layout's; a frontend that conflicts with an installed one asks before replacing it; with `--yes` it keeps the installed one and prints the commands that swap them. When an install brings in a Layout, or a Component in an area the installed Layout replaces, it prints one line for each Component in those areas and installs everything. Listing pages show this command. |
| `npx swapui use <slug>…` | Installs exactly these, replacing what's installed: at most one Theme and one Layout, any number of Components. The build page shows this command. |
| `npx swapui remove <slug>…` | Takes frontends out, then rebuilds the rest; removing the last one restores the bundled frontend. |
| `npx swapui status` | Lists what's installed and the folder to pick once in T3 Code's View → Use Custom Frontend…, and tells whether T3 Code or a frontend changed since the last build. |
| `npx swapui update` | Rebuilds what's installed for the T3 Code version installed now. |
| `npx swapui restore` | Switches T3 Code back to its bundled frontend and forgets what was installed. |

Every build reads the install plan from `/api/install/<spec>`, shows what will run and asks, clones T3 Code at the installed version's tag into `~/.swapui`, applies the patches (Theme, then Layout, then Components), builds `apps/web` and copies it to `~/.swapui/active`. What's installed is kept in `~/.swapui/swapui-lock.json`. Slugs go space- or `+`-separated.

The plan gives each frontend the T3 Code release its commit was built on (`testedOn`), a release it doesn't apply on (`brokenOn`, null when none is known), and the version its last capture ran on (`lastBuiltOn`), which stays when the listing moves to a commit no capture has built yet. When `testedOn` isn't the installed T3 Code version, the CLI prints "Tested on T3 Code <x>, you have <y>" under that frontend. When `brokenOn` is the installed version, it also prints "Not updated for T3 Code <y> yet" and, if that frontend's patches then don't apply, gives that cause when it hands the install to an agent. When they don't apply on their own and `lastBuiltOn` is newer than the installed version, the cause names that version instead: "<title> needs a newer T3 Code than <y>". It builds every frontend asked for.

The CLI only downloads patches from `github.com` and `raw.githubusercontent.com`, only copies folders of a GitHub repository at a pinned commit into `apps/web` or `packages`, and runs a plan when its slugs are the ones asked. A plan that copies folders needs swapui 0.6 or newer, and older ones are told so. Point it at another catalog with `SWAPUI_URL`, for example `SWAPUI_URL=http://localhost:3001 node packages/cli/src/index.ts add quiet`.

When a diff doesn't apply, the build fails, or a frontend ships as instructions rather than a diff, the CLI says why: the release the diff wasn't written for, the files two frontends both change, or the build errors. It then hands the rest to a coding agent, named with `--agent claude`, `codex`, `copilot` or `antigravity`, or with `SWAPUI_AGENT`. Without either, a terminal offers the agents found on `PATH`; anywhere else, and with `--agent none`, the CLI prints a prompt to paste into an agent. The agent runs headless in the checkout, with the diffs still to apply in `.swapui-handoff/`. It can edit files there and run pnpm, npx and git, and anything else it would need to ask for is denied. Claude Code, Codex and Copilot run without the user's MCP servers or the checkout's own agent config, and Codex runs in its workspace-write sandbox. When the agent exits, the CLI installs its work if it changed only `apps/web`, `packages` and `pnpm-lock.yaml`, rebuilding `apps/web` itself first.

## Local development

```bash
pnpm install
pnpm dev:local
```

`dev:local` runs the Worker under Alchemy with local state and a local D1 database, so it needs no Cloudflare account. The app is at [http://localhost:3001](http://localhost:3001). The first run applies the migrations. Sign-in needs the GitHub or X OAuth values in `apps/web/.env`; `apps/web/.env.schema` lists every variable.

## Tests

With `pnpm dev:local` running:

```bash
pnpm --filter web test:e2e
```

The end-to-end suite in `apps/web/e2e` drives Chromium against the dev server and writes fixtures straight into the local D1 database. Lint and format with `pnpm check`, typecheck with `pnpm check-types`.

## Deploy

```bash
pnpm deploy
```

This runs `packages/infra/alchemy.run.ts`, which provisions the D1 database (and applies its migrations), the `COVERS` R2 bucket and the Worker on `swapui.com`. Pick the Cloudflare account once with `cd packages/infra && pnpm exec alchemy profile edit`.

The deploy reads these variables (see `packages/infra/.env.schema` and `apps/web/.env.schema`):

| Variable | Purpose |
| --- | --- |
| `ALCHEMY_PASSWORD` | Encrypts secrets in the Alchemy state. |
| `BETTER_AUTH_SECRET` | Signs sessions; at least 32 characters. |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | GitHub sign-in. |
| `TWITTER_CLIENT_ID`, `TWITTER_CLIENT_SECRET` | X sign-in. |
| `SWAPUI_GITHUB_TOKEN` | Dispatches the capture workflow and authenticates every GitHub API read. |
| `CAPTURE_TOKEN` | Shared with the capture runner; store the same value as the repo secret `CAPTURE_TOKEN`. |
| `CAPTURE_REPO` | Repository that runs `capture.yml`. |
| `BETTER_AUTH_TRUSTED_ORIGINS` | Optional extra sign-in origins. |

The capture workflow also needs the repo secret `SWAPUI_URL`.

Deploy state lives in `packages/infra/.alchemy` on the machine that deploys. Keep it: it is the only record of the deployed resources. `pnpm destroy` removes them.

## Layout

```
apps/web          TanStack Start app on a Cloudflare Worker: pages, tRPC, install and capture APIs
packages/api      tRPC routers, submission checks, install plans, capture limits
packages/auth     Better Auth with GitHub and X
packages/db       Drizzle schema and D1 migrations
packages/capture  Builds a submission and captures its cover on the Linux runner
packages/cli      The swapui CLI
packages/infra    Alchemy stack
packages/ui       Shared shadcn/ui components and styles
```
