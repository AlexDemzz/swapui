import type { Context as ApiContext } from "@swapui/api/context";

import { createAuth, getDb, githubAccess } from "./services";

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
    github: githubAccess(),
  };
};

export type Context = Awaited<ReturnType<typeof createContext>>;
