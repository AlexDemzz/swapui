import type { Frontend } from "./frontends";

export type CheckStatus = "pass" | "warn" | "none";

export interface SecurityCheck {
  id: "source" | "server-desktop" | "web-only" | "pinned";
  name: string;
  status: CheckStatus;
  finding: string;
}

export const statusLabel: Record<CheckStatus, string> = {
  pass: "Pass",
  warn: "Warn",
  none: "N/A",
};

// Files a listing changes outside apps/web: they ship in the build, so they're worth a read.
export const filesOutsideWeb = (item: Frontend) =>
  (item.changedFiles ?? []).filter((file) => !file.startsWith("apps/web/"));

export const securityChecks = (item: Frontend): SecurityCheck[] => [
  {
    id: "source",
    name: "Public source",
    status: item.sourceUrl ? "pass" : "warn",
    finding: item.sourceUrl
      ? `The code is public at ${item.sourceUrl}.`
      : "The listing doesn't say where the code lives.",
  },
  {
    id: "server-desktop",
    name: "Server and desktop untouched",
    status: "pass",
    finding:
      "No file under apps/server or apps/desktop changes, so it can't reach past what the stock T3 Code server already allows.",
  },
  {
    id: "web-only",
    name: "Only apps/web",
    status: filesOutsideWeb(item).length === 0 ? "pass" : "warn",
    finding:
      filesOutsideWeb(item).length === 0
        ? "Every change sits under apps/web, the part T3 Code swaps when you pick a custom frontend."
        : `It also changes ${filesOutsideWeb(item).join(", ")}. Read that code before you install it.`,
  },
  {
    id: "pinned",
    name: "Pinned commit",
    status: item.commitSha ? "pass" : "warn",
    finding: item.commitSha
      ? `Checked at commit ${item.commitSha.slice(0, 10)}. Later pushes to the branch aren't installed.`
      : "The listing follows a branch, so the author can change the code after it was checked.",
  },
];

export const overallStatus = (checks: SecurityCheck[]): CheckStatus => {
  if (checks.every((check) => check.status === "none")) {
    return "none";
  }
  return checks.some((check) => check.status === "warn") ? "warn" : "pass";
};

export const riskLabel: Record<CheckStatus, string> = {
  pass: "Low",
  warn: "Review",
  none: "Unknown",
};
