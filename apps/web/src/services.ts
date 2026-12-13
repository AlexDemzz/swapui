import type { CaptureDispatch } from "@swapui/api/capture";
import { createAuth as createConfiguredAuth } from "@swapui/auth";
import type { SendSignInCode } from "@swapui/auth";
import { createDb } from "@swapui/db";
import type { Database } from "@swapui/db";

import { ENV } from "./env.server";

export const getDb = (): Database => createDb(ENV);

export const captureDispatch = (): CaptureDispatch => ({
  token: ENV.CAPTURE_DISPATCH_TOKEN,
  repo: ENV.CAPTURE_REPO,
});

// No email provider yet: the dev server prints the code, production refuses to sign in by email.
const sendSignInCode: SendSignInCode = (email, code) => {
  if (!import.meta.env.DEV) {
    throw new Error("Email delivery isn't configured.");
  }
  console.info(`[auth] sign-in code for ${email}: ${code}`);
};

export const createAuth = async (database?: Database) =>
  createConfiguredAuth(ENV, database ?? (await getDb()), sendSignInCode);
