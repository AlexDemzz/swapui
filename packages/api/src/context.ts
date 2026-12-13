import type { Session } from "@swapui/auth";
import type { Database } from "@swapui/db";

export interface Context {
  session: Session | null;
  db: Database;
}
