import { createAuth as createConfiguredAuth } from "@swapui/auth";
import { createDb } from "@swapui/db";
import type { Database } from "@swapui/db";

import { ENV } from "./env.server";

export const getDb = (): Database => createDb(ENV);

export const createAuth = async (database?: Database) =>
  createConfiguredAuth(ENV, database ?? (await getDb()));
