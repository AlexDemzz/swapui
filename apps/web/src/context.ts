import type { Context as ApiContext } from "@swapui/api/context";

import { captureDispatch, createAuth, getDb } from "./services";

export const createContext = async ({
  req,
}: {
  req: Request;
}): Promise<ApiContext> => {
  const db = await getDb();
  const auth = await createAuth(db);
  const session = await auth.api.getSession({ headers: req.headers });
  return {
    db,
    session,
    capture: captureDispatch(),
  };
};

export type Context = Awaited<ReturnType<typeof createContext>>;
