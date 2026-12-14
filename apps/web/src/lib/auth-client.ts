import { createAuthClient } from "better-auth/react";

export const authClient = createAuthClient();

export const accountsQueryKey = ["auth", "accounts"] as const;
