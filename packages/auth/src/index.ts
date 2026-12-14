import { drizzleAdapter } from "@better-auth/drizzle-adapter/relations-v2";
import type { Database } from "@swapui/db";
import * as schema from "@swapui/db/schema/auth";
import { betterAuth } from "better-auth";
import { tanstackStartCookies } from "better-auth/tanstack-start";

export interface AuthConfig {
  BETTER_AUTH_URL: string;
  BETTER_AUTH_SECRET: string;
  BETTER_AUTH_TRUSTED_ORIGINS?: string;
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
  TWITTER_CLIENT_ID?: string;
  TWITTER_CLIENT_SECRET?: string;
}

const extraOrigins = (list: string | undefined) =>
  (list ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

const provider = (clientId?: string, clientSecret?: string) =>
  clientId && clientSecret ? { clientId, clientSecret } : undefined;

export const createAuth = (env: AuthConfig, database: Database) =>
  betterAuth({
    database: drizzleAdapter(database, {
      provider: "sqlite",
      schema,
    }),
    trustedOrigins: [
      env.BETTER_AUTH_URL,
      ...extraOrigins(env.BETTER_AUTH_TRUSTED_ORIGINS),
    ],

    socialProviders: {
      github: provider(env.GITHUB_CLIENT_ID, env.GITHUB_CLIENT_SECRET),
      twitter: provider(env.TWITTER_CLIENT_ID, env.TWITTER_CLIENT_SECRET),
    },
    // Listings belong to GitHub accounts, so someone who signed in with X links GitHub to manage theirs.
    // A sign-in also joins the existing user with the same email, but only when the provider reports
    // that email as verified (GitHub and X both do); otherwise better-auth refuses with account_not_linked.
    account: {
      accountLinking: {
        enabled: true,
        allowDifferentEmails: true,
      },
    },
    // Deleting needs a session under a day old (Better Auth's freshAge); older ones log in again first.
    user: { deleteUser: { enabled: true } },
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    plugins: [tanstackStartCookies()],
  });

export type Session = ReturnType<typeof createAuth>["$Infer"]["Session"];
