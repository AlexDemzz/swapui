import { createAuthClient } from "better-auth/react";

import { SITE_NAME } from "./frontends";

export const authClient = createAuthClient();

export const accountsQueryKey = ["auth", "accounts"] as const;

const linkErrors: Record<string, string> = {
  account_already_linked_to_different_user: `That GitHub account is already linked to another ${SITE_NAME} account. Log in with GitHub to manage its listings.`,
};

// code is what Better Auth adds to the page it sends people back to.
export const githubLinkError = (code: string | null) =>
  linkErrors[code ?? ""] ?? "We couldn't link that GitHub account. Try again.";
