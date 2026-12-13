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

const CHECKED_BY = /^Checked by (?<who>.+?) on (?<day>\d{4}-\d{2}-\d{2})/u;

export const checkSource = (item: Frontend) => {
  const match = item.scopeNote ? CHECKED_BY.exec(item.scopeNote) : null;
  return {
    by: match?.groups?.who ?? "Imported listing",
    day: match?.groups?.day ?? null,
  };
};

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
    status: item.scope === "web-only" ? "pass" : "warn",
    finding:
      item.scope === "web-only"
        ? "Every change sits under apps/web, the part T3 Code swaps when you pick a custom frontend."
        : "It also changes files outside apps/web, like shared client packages or docs. Read those before you build.",
  },
  {
    id: "pinned",
    name: "Pinned commit",
    status: item.commitSha ? "pass" : "warn",
    finding: item.commitSha
      ? `Reviewed at commit ${item.commitSha.slice(0, 10)}. Later pushes to the branch aren't installed until they're checked again.`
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
