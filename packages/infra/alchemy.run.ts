import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Alchemy from "alchemy";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";
import "varlock/auto-load";

const optionalString = (name: string) =>
  Config.String(name).pipe(Config.withDefault(""));
const optionalSecret = (name: string) =>
  Config.Redacted(name).pipe(Config.withDefault(Redacted.make("")));

export const db = Cloudflare.D1.Database("database", {
  migrations: "../../packages/db/src/migrations",
});

export const covers = Cloudflare.R2.Bucket("covers");

// The repo's star count shown in the header, refreshed from GitHub in the background.
export const repoStars = Cloudflare.KV.Namespace("repo-stars");

// Each link check makes about 15 GitHub calls on SWAPUI_GITHUB_TOKEN (5,000 an hour), and a
// submission checks twice (inspect, then create), so a user gets 10 a minute. Unique to swapui
// within the Cloudflare account: a shared id shares counters.
export const linkChecks = Cloudflare.RateLimit("LINK_CHECKS", {
  namespaceId: 7001,
  simple: { limit: 10, period: 60 },
});

export const web = Cloudflare.Website.Vite("web", {
  rootDir: "../../apps/web",
  domain: process.env.ALCHEMY_LOCAL ? undefined : "swapui.com",
  // apps/web/src/server.ts: every five minutes drains the capture queue; the hourly one is the
  // refresh, REFRESH_CRON in apps/web/src/lib/refresh.ts.
  crons: ["*/5 * * * *", "17 * * * *"],
  compatibility: {
    flags: ["nodejs_compat", "global_fetch_strictly_public"],
  },
  env: {
    DB: db,
    COVERS: covers,
    REPO_STARS: repoStars,
    LINK_CHECKS: linkChecks,
    BETTER_AUTH_SECRET: Config.Redacted("BETTER_AUTH_SECRET"),
    BETTER_AUTH_URL: Cloudflare.Worker.URL,
    BETTER_AUTH_TRUSTED_ORIGINS: Config.String(
      "BETTER_AUTH_TRUSTED_ORIGINS"
    ).pipe(Config.withDefault("")),
    GITHUB_CLIENT_ID: optionalString("GITHUB_CLIENT_ID"),
    GITHUB_CLIENT_SECRET: optionalSecret("GITHUB_CLIENT_SECRET"),
    TWITTER_CLIENT_ID: optionalString("TWITTER_CLIENT_ID"),
    TWITTER_CLIENT_SECRET: optionalSecret("TWITTER_CLIENT_SECRET"),
    CAPTURE_TOKEN: optionalSecret("CAPTURE_TOKEN"),
    SWAPUI_GITHUB_TOKEN: optionalSecret("SWAPUI_GITHUB_TOKEN"),
    CAPTURE_REPO: Config.String("CAPTURE_REPO").pipe(
      Config.withDefault("AlexDemzz/swapui")
    ),
  },
  dev: {
    port: 3001,
  },
});

export type WebEnv = Cloudflare.InferEnv<typeof web>;

export default Alchemy.Stack(
  "swapui",
  {
    providers: Cloudflare.providers(),
    // Deploy state lives in swapui's own state store Worker, shared by CI and every machine that
    // deploys. Not the account's default store: Named Answer and Your Brand Deals use that one on an
    // older Alchemy whose store API differs. Local dev keeps its own state on disk.
    state: process.env.ALCHEMY_LOCAL
      ? Alchemy.localState()
      : Cloudflare.state({ workerName: "alchemy-state-store-swapui" }),
  },
  Effect.gen(function* stack() {
    const webWorker = yield* web;

    return {
      web: webWorker.url,
    };
  })
);
