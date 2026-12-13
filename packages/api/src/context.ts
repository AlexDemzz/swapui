import type { Session } from "@swapui/auth";
import type { Database } from "@swapui/db";

import type { CaptureDispatch } from "./capture";

export interface Context {
  session: Session | null;
  db: Database;
  capture: CaptureDispatch;
}
