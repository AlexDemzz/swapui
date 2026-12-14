import type { Session } from "@swapui/auth";
import type { Database } from "@swapui/db";

import type { GithubAccess } from "./github";

export interface Context {
  session: Session | null;
  db: Database;
  github: GithubAccess;
}
