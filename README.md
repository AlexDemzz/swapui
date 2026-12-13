# swapui

This project was created with [Better-T-Stack](https://github.com/AmanVarshney01/create-better-t-stack), a modern TypeScript stack that combines React, TanStack Start, Self, TRPC, and more.

## Features

- **TypeScript** - For type safety and improved developer experience
- **TanStack Start** - SSR framework with TanStack Router
- **TailwindCSS** - Utility-first CSS for rapid UI development
- **Shared UI package** - shadcn/ui primitives live in `packages/ui`
- **tRPC** - End-to-end type-safe APIs
- **Drizzle** - TypeScript-first ORM
- **Cloudflare D1** - Database engine
- **Authentication** - Better-Auth
- **Oxlint** - Oxlint + Oxfmt (linting & formatting)

## Getting Started

First, install the dependencies:

```bash
pnpm install
```

## Database Setup

This project uses Cloudflare D1 (SQLite) with Drizzle ORM.

Runtime database access uses the Cloudflare `DB` binding from `packages/infra/alchemy.run.ts`. If a local `DATABASE_URL` is present, it is only for database tooling.

Alchemy provisions the D1 database and applies migrations during `deploy`.

1. Generate migration files:

```bash
pnpm run db:generate
```

Then, run the development server:

```bash
pnpm run dev
```

Open [http://localhost:3001](http://localhost:3001) in your browser to see the fullstack application.

To run without a Cloudflare account, use local state and a local D1 database:

```bash
pnpm run dev:local
```

The first run applies the migrations in `packages/db/src/migrations`, including the seed of 19 frontends with public code on GitHub, collected on 2026-12-13 from T3 Swap (MIT) and t3f. The screenshots in `apps/web/public/seed` come from T3 Swap and t3f: replace them before a public launch.

Feed images are generated, never supplied by authors, and a listing without one never shows. Each submission queues a capture: the server dispatches `.github/workflows/capture.yml` (a macOS GitHub Actions job running `packages/capture`) with `CAPTURE_DISPATCH_TOKEN`, at most 2 at a time. The job reads its source from `/api/capture/<id>` and posts the PNG back with `CAPTURE_TOKEN`; the server stores it in the `COVERS` R2 bucket, serves it at `/covers/<id>.png` and publishes the listing. A failure or a timeout marks the submission failed with the reason. Captures are capped at 3 per user and 20 in total per UTC day (`packages/api/src/capture-limits.ts`). The workflow needs the repo secrets `CAPTURE_TOKEN` and `SWAPUI_URL`. Every image is shown through `CoverFrame` (fixed 4:3 frame, gradient by area, rounded window).

Submissions only take GitHub links: a branch of a pingdotgg/t3code fork, a `.patch` or `.diff` file, or a folder that holds one (with an optional `frontend.json` and `preview.png`). Zod checks that the change touches `apps/web` and never `apps/server` or `apps/desktop`. The GitHub check runs without a token, so it shares the 60 requests per hour GitHub allows each IP.

## Installing frontends: the swapui CLI

`packages/cli` is the only install path the site shows. It needs Node 22.18 or newer, git and npx.

```bash
SWAPUI_URL=http://localhost:3001 node packages/cli/src/index.ts use quiet+recent-models
```

1. It reads the install plan from `GET /api/install/<slug>+<slug>` (pinned patches or the author's installer, from `packages/api/src/install-plan.ts`), checks its slugs, commits and URLs, and reads the installed T3 Code version from its `Info.plist`.
2. It shows what will run, including each requirement's check command, and asks before building. `--yes` accepts everything.
3. It installs missing npm packages a frontend needs, after asking.
4. It clones T3 Code at the matching `v<version>` tag into `~/.swapui` (or the author's full copy of T3 Code, for glide-and-graphite and owo-ui), applies the patches with `git apply`, runs overlay installers, and builds `apps/web` with T3 Code's own pnpm and Vite+.
5. It copies the build into `~/.swapui/active`: new files, then `index.html`, then it removes the old ones. The user picks that folder once in View → Use Custom Frontend… and chooses Trust and Use. Later installs reload T3 Code by themselves, as the desktop app watches the folder. swapui never writes T3 Code's settings: T3 Code's SECURITY.md only trusts a frontend chosen in its own dialog.
6. It reports the install with `POST /api/install/<spec>`, which is what the install counts show.

Whatever swapui doesn't handle ends with a prompt for the user's agent: a missing tool that isn't an npm package, a patch that doesn't apply on the installed version, or a frontend whose setup is the author's own (t3plus, dio-mode).

## UI Customization

React web apps in this stack share shadcn/ui primitives through `packages/ui`.

- Change design tokens and global styles in `packages/ui/src/styles/globals.css`
- Update shared primitives in `packages/ui/src/components/*`
- Adjust shadcn aliases or style config in `packages/ui/components.json` and `apps/web/components.json`

### Add more shared components

Run this from the project root to add more primitives to the shared UI package:

```bash
npx shadcn@latest add accordion dialog popover sheet table -c packages/ui
```

Import shared components like this:

```tsx
import { Button } from "@swapui/ui/components/button";
```

### Add app-specific blocks

If you want to add app-specific blocks instead of shared primitives, run the shadcn CLI from `apps/web`.

## Environment Configuration

Each app owns its environment schema in `.env.schema`. Varlock generates `src/env.ts` during installation; run `pnpm run env:generate` after changing a schema. Commit schemas, and keep secrets in ignored env files or your deployment platform.

Import the generated `ENV` accessor in application code. Shared database and auth packages receive configuration or initialized clients from the application. See [Varlock's monorepo guide](https://varlock.dev/guides/monorepos/).

For Cloudflare, Alchemy loads and validates deployment inputs with `varlock/auto-load` in its Node/Bun deployment process. Worker code reads native bindings; web clients use the framework's public env API through `src/env.public.ts` where needed. Alchemy supplies resource URLs and managed database credentials. In-Worker Varlock protections are deferred until an official Alchemy integration is available; see [the non-Wrangler deployment guidance](https://varlock.dev/integrations/cloudflare/#non-wrangler-deploy-tools-alchemy-sst-pulumi).

Bun's automatic env loading is disabled in `bunfig.toml`; the framework integration or server bootstrap loads Varlock. Node deployments must include Varlock and its dependencies alongside the app schema.

Run standalone Node/Bun tools that use Varlock from the owning app directory so they load that app's schema and env files. `env:generate` only generates TypeScript files; it does not initialize environment values in a subsequent command.

## Deployment

### Alchemy

- Target: web on Cloudflare
- Configure provider accounts: `cd packages/infra && pnpm exec alchemy profile edit`
- Dev: pnpm run dev
- Deploy: pnpm run deploy
- Destroy: pnpm run destroy

`alchemy profile edit` stores the selected Axiom, Cloudflare, Neon, PlanetScale, and/or Prisma provider profiles under `~/.alchemy`; no provider-specific setup command is required by this scaffold.

Deploys are staged and default to a personal `dev_<username>` stage. For production, run the deploy with an explicit stage from `packages/infra`:

```bash
cd packages/infra && pnpm exec alchemy deploy --stage production
```

## Git Hooks and Formatting

- Run checks: `pnpm run check`

## Project Structure

```
swapui/
├── apps/
│   └── web/         # Fullstack application (React + TanStack Start)
├── packages/
│   ├── ui/          # Shared shadcn/ui components and styles
│   ├── api/         # API layer / business logic
│   ├── auth/        # Authentication configuration & logic
│   └── db/          # Database schema & queries
```

## Available Scripts

- `pnpm run dev`: Start all applications in development mode
- `pnpm run build`: Build all applications
- `pnpm run dev:web`: Start only the web application
- `pnpm run check-types`: Check TypeScript types across all apps
- `pnpm run db:generate`: Generate database client/types
- `pnpm run check`: Run Oxlint and Oxfmt
