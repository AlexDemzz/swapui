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

export const web = Cloudflare.Website.Vite("web", {
  rootDir: "../../apps/web",
  domain: process.env.ALCHEMY_LOCAL ? undefined : "swapui.com",
  compatibility: {
    flags: ["nodejs_compat", "global_fetch_strictly_public"],
  },
  env: {
    DB: db,
    COVERS: covers,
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
    CAPTURE_DISPATCH_TOKEN: optionalSecret("CAPTURE_DISPATCH_TOKEN"),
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
    // Deploy state lives in packages/infra/.alchemy on the machine that deploys.
    state: Alchemy.localState(),
  },
  Effect.gen(function* stack() {
    const webWorker = yield* web;

    return {
      web: webWorker.url,
    };
  })
);
