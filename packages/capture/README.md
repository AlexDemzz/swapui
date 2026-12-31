# @swapui/capture

Generates a listing's cover from its GitHub link, the same way for every listing. No step knows which listing it's running; only its demo script is its own. Authors never supply covers, and a listing without a generated cover isn't shown.

## Run it

```sh
pnpm install --filter @swapui/capture
node packages/capture/src/cli.mjs --source <github-url> --out <dir>
node packages/capture/src/cli.mjs --plan <plan.json> --out <dir>
node packages/capture/src/cli.mjs --source <github-url> --demo <demo.js> --out <dir>
```

`--plan` builds exactly what Swapui validated, without calling the GitHub API. `GET /api/capture/<id>` returns it:

- `{ "kind": "fork", "repo": "<owner>/<repo>", "commit": "<sha>", "base": "<sha>" }`: the fork's diff from `base` (where it left T3 Code's `main`) to `commit`.
- `{ "kind": "patches", "urls": ["https://raw.githubusercontent.com/…", …], "copies": [{ "repo", "commit", "from", "to" }] }`: patches at the validated commit, applied in that order, or only the one for the T3 Code it builds on when they're all named after versions, and the folders to copy in first.

Both also take `demo`, the raw URL of the author's `demo.js` or null, and `slug`, the listing's slug or null.

On success it exits 0 and writes:

- `<dir>/cover.png`: the cover, 16:10, captured at 2x.
- `<dir>/result.json`: `{ "scene": string, "fullFrame": boolean, "reskin": boolean, "region": string | null, "sceneArea": string, "changedFiles": number, "builtFor": string }`. `region` is the part of T3 Code around the change (`sidebar`, `composer`, `model-picker`, `thread-details`, `right-panel`, `command-palette` or `settings`), `fullFrame` says the cover shows the whole page, `reskin` that the page was recoloured, which suggests a Theme when the author declared no kind (a change as wide as the page can be a Layout or a sidebar, so width alone suggests nothing), `sceneArea` the area of the scene that changed most, used when no region holds the change, and `builtFor` the T3 Code release it was built on.

On failure it exits non-zero, and the last line of stderr is the reason in one line, such as `patch doesn't apply to T3 Code v1.2.3: …` or `nothing visible changed in any demo scene`. Progress goes to stdout.

Options:

- `--demo <file>`: the demo script to use, to try one out before pushing it. Otherwise it's the author's `demo.js`, or else `demos/<slug>.js` here (with `--plan`, which names the slug).
- `--work <dir>`: the work dir shared between runs. It defaults to `$SWAPUI_CAPTURE_HOME`, else `~/.cache/swapui-capture`. It holds the T3 Code checkout with its dependencies, the cached stock build, the pinned Chrome, the demo's Claude Code and Codex CLIs and one folder per run. One run at a time per work dir.
- `--keep`: keeps the run folder (stock and listing screenshots of every scene, logs) and prints where it is.

With `--source`, set `GITHUB_TOKEN` to avoid GitHub's anonymous API rate limit.

Needs Node 26.14.0 (T3 Code's own engine) with npm, git and curl, on macOS (arm64 or x64) or Linux x64. Everything else is pinned in this package: pnpm and vite-plus to install T3 Code (each release is built with the vite-plus it pins itself), agent-browser, and Chrome for Testing 146.0.7680.80, which is downloaded into the work dir. The Claude Code and Codex CLIs aren't pinned: each capture installs their newest release, as it builds the newest T3 Code, so T3 Code never asks the demo to update them. On a GitHub Actions runner, cache the work dir between runs: the first run clones T3 Code, installs its dependencies and builds stock, which takes several minutes.

## Accepted links

- `https://github.com/<owner>/<repo>/blob/<ref>/<file>.patch` (or `.diff`): one patch.
- `https://github.com/<owner>/<repo>/tree/<ref>/<folder>`: every `.patch`/`.diff` in the folder or its `patches/` subfolder, applied in name order.
- `https://github.com/<owner>/<repo>[/tree/<ref>]`: the same at the repository root. If the repository is a fork of `pingdotgg/t3code`, the branch is used instead: its own commits since it left T3 Code's `main` are applied onto the release with a three-way merge. A link inside the fork's `apps/web` stands for the same branch.

`<ref>` may be a branch (slashes included), a tag or a commit; a 40-character commit always wins over a branch of the same name. Pass the commit to capture exactly what was reviewed.

V1 only takes classic frontends: the change has to touch `apps/web`, and a patch that touches `apps/server` or `apps/desktop` (either side of a rename or copy, in any letter case) is refused before anything is installed or built. Swapui checks the same on submission; this is the second line.

The capture builds submitted code, so run it where no secret is reachable: in `.github/workflows/capture.yml` it runs in its own job, without tokens.

## How it works

1. **Source.** The link, or the plan, becomes a list of patches or a fork commit and its base (`src/source.mjs`).
2. **Build.** The patches are applied to the newest stable T3 Code release (its newest `vX.Y.Z` tag) and `apps/web` is built (`src/t3code.mjs`). When they don't apply or the build fails, the run tries once more on the newest nightly of a newer release (`vX.Y.Z-nightly.YYYYMMDD.N`), and `builtFor` in `result.json` is then that nightly. When the nightly fails too, the run fails with the stable release's reason. The checkout is shallow and lives in the work dir; dependencies are installed once, and again only for a listing that changes them. The checkout is reset after every build.
3. **Demo environment.** An isolated T3 Code server is seeded with the demo world (`src/demo-server.mjs`, `src/demo-world.mjs`, `src/environment.mjs`). It runs with a clean environment and its own HOME: the real Claude Code and Codex CLIs talk to a local fake LLM backend that also serves a fake quota hub (`src/fake-llm.mjs`), and fake usage logs give the usage views months of history (`src/fake-usage.mjs`). A local proxy serves the web build from a symlink, so stock and listing run against the same server and the same threads.
4. **Demo script.** The listing's demo script, when it has one, is added to its build's `index.html`, before every other script, with `globalThis.swapuiDemo` (`src/demo-script.mjs`). Stock never gets it, so what it brings counts as the listing's change. The root README says how to write one.
5. **Capture.** agent-browser drives a pinned Chrome for Testing, so a cover renders the same on a Mac and on a CI runner (`src/browser.mjs`). The clock is frozen, the page is dark with reduced motion, and the same scenes are captured for stock and for the listing (`src/scenes.mjs`): the hero thread, one thread per other provider, the new-thread page, the Usage page, Settings, the command palette, the model picker (and its Favorites tab), the diff panel (the hero's project has an uncommitted change) and the thread details panel.
6. **Crop.** Every scene is pixel-diffed against stock in 32px cells, and the scene that changed most becomes the cover (`src/crop.mjs`). A change inside an open popover or a floating panel shows that whole element, centred on the page background. Anything else is cropped to 16:10 around the change and the element that holds it, and a tall, narrow change (a restyled sidebar) shows its top rather than the whole page. A change across most of the page keeps the full frame. A demo script's `focus` goes before all of this, except for a listing that recolours the page: the scene that changed most among those showing it, cropped closer around it.

## Resource use and cleanup

Builds run under `nice` with 2 workers (`RAYON_NUM_THREADS`, `UV_THREADPOOL_SIZE`, pnpm `--child-concurrency=2`). Every long-lived process the run starts, and every process those start, is stopped by PID when the run ends, fails or is interrupted. Nothing is ever stopped by matching a name. The browser daemon runs in its own session and socket folder, so other agent-browser users on the machine aren't affected. The run never reads or writes `~/.t3`, and never sets `VITE_HTTP_URL` or `VITE_WS_URL`.

## Compatibility between listings

`node packages/capture/src/compat.mjs [--only <slug>] [--out <file>] [--work <dir>] [catalog-origin]` applies every pair of catalog listings that share a file onto the same release and reports the pairs that don't apply together. It applies them with the code `npx swapui` uses (`packages/cli/src/assemble.ts`): the theme first, then the layout, then components, whose order isn't fixed, so two of the same rank are tried both ways. Two themes are never paired, and a listing that doesn't apply on its own is reported in `broken` instead of paired. Each download and fork base fetch gets a second try; a listing whose patches or base still can't be downloaded is reported in `unreachable`, which Swapui treats as not checked. It prints `{ t3Version, checkedAt, only, tested, broken, unreachable, conflicts: [{ a, b }] }` (`unreachable` only when it isn't empty), which `.github/workflows/compat.yml` posts to `/api/compat`.
