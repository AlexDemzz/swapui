import type { Frontend } from "./frontends";

export type CheckStatus = "pass" | "warn" | "none";

export interface SecurityCheck {
  id: "source" | "server-desktop" | "build";
  name: string;
  status: CheckStatus;
  finding: string;
  href?: string;
}

export const statusLabel: Record<CheckStatus, string> = {
  pass: "Pass",
  warn: "Warn",
  none: "N/A",
};

export const overallLabel: Record<CheckStatus, string> = {
  pass: "No flags",
  warn: "Flagged",
  none: "Not checked",
};

// What `npx swapui add` and `use` apply; git apply drops every other file of the diff.
const INSTALLED = /^(?:apps\/web\/|packages\/|pnpm-lock\.yaml$)/u;
const SERVER_OR_DESKTOP = /^apps\/(?:server|desktop)\//iu;
// What decides the packages installed and how apps/web builds. Case-insensitive like macOS, where
// Vite finds Vite.config.js too. Its own source still runs at build time, so this can't prove more.
const BUILD_SETUP =
  /(?:^|\/)(?:package\.json|pnpm-lock\.yaml)$|^apps\/web\/(?:[^/]*\.config\.[^/]+|\.postcssrc[^/]*|\.npmrc|scripts\/|vite\/|deps\/)/iu;
const RAW_PATCH =
  /^https:\/\/raw\.githubusercontent\.com\/(?<repo>[^/]+\/[^/]+)\/(?<sha>[0-9a-f]{40})\/(?<path>.+)$/u;
const FORK_DIFF =
  /^(?<compare>https:\/\/github\.com\/[^/]+\/[^/]+\/compare\/[0-9a-f]{40}\.\.\.[^:]+:[^:]+:(?<sha>[0-9a-f]{40}))\.diff$/u;

// The folder that holds every patch, so a link to it hides none of them.
const commonFolder = (paths: string[]) => {
  const [first = [], ...rest] = paths.map((file) =>
    file.split("/").slice(0, -1)
  );
  const split = first.findIndex((segment, index) =>
    rest.some((parts) => parts[index] !== segment)
  );
  return first.slice(0, split === -1 ? undefined : split).join("/");
};

const rawFolderUrl = (urls: string[], commit: string, copied: string[]) => {
  const patches = urls.map((url) => RAW_PATCH.exec(url)?.groups);
  const [first] = patches;
  const pinned = patches.every(
    (patch) => patch && patch.repo === first?.repo && patch.sha === commit
  );
  if (!(first && pinned)) {
    return null;
  }
  if (patches.length === 1 && copied.length === 0) {
    return `https://github.com/${first.repo}/blob/${commit}/${first.path}`;
  }
  const folder = commonFolder([
    ...patches.map((patch) => patch?.path ?? ""),
    ...copied.map((from) => `${from}/`),
  ]);
  return `https://github.com/${first.repo}/tree/${commit}${folder ? `/${folder}` : ""}`;
};

// The GitHub page of exactly what installs: the patches at their commit, or the fork's pinned compare.
export const installedCodeUrl = (item: Frontend) => {
  const urls = item.patchUrls ?? [];
  if (!(urls.length > 0 && item.commitSha)) {
    return null;
  }
  const fork = FORK_DIFF.exec(urls[0] ?? "")?.groups;
  if (fork) {
    return urls.length === 1 && fork.sha === item.commitSha
      ? fork.compare
      : null;
  }
  return rawFolderUrl(
    urls,
    item.commitSha,
    item.install?.copy.map(({ from }) => from) ?? []
  );
};

export const installedFiles = (item: Frontend) =>
  item.changedFiles?.filter((file) => INSTALLED.test(file)) ?? null;

const buildCheck = (item: Frontend): SecurityCheck => {
  const name = "Same packages and build setup";
  const installed = installedFiles(item);
  if (!installed) {
    return {
      id: "build",
      name,
      status: "none",
      finding: "swapUI doesn't know which files it changes.",
    };
  }
  const buildFiles = installed.filter((file) => BUILD_SETUP.test(file));
  if (buildFiles.length > 0) {
    return {
      id: "build",
      name,
      status: "warn",
      finding: `It changes what installing pulls in or runs: ${buildFiles.join(", ")}. Read those files before you install it.`,
    };
  }
  return {
    id: "build",
    name,
    status: "pass",
    finding:
      "It leaves the package.json files, the lockfile and apps/web's build setup alone, so installing adds no packages. Its own code still runs while apps/web builds.",
  };
};

const serverDesktopCheck = (item: Frontend): SecurityCheck => {
  const name = "Server and desktop untouched";
  if (!item.changedFiles) {
    return {
      id: "server-desktop",
      name,
      status: "none",
      finding: "swapUI doesn't know which files it changes.",
    };
  }
  const changed = item.changedFiles.filter((file) =>
    SERVER_OR_DESKTOP.test(file)
  );
  return changed.length > 0
    ? {
        id: "server-desktop",
        name,
        status: "warn",
        finding: `It changes ${changed.join(", ")}.`,
      }
    : {
        id: "server-desktop",
        name,
        status: "pass",
        finding:
          "Nothing under apps/server or apps/desktop changes, and swapUI only builds apps/web: the server stays the one in your T3 Code app.",
      };
};

export const securityChecks = (item: Frontend): SecurityCheck[] => {
  const codeUrl = installedCodeUrl(item);
  return [
    {
      id: "source",
      name: "Checked, readable code",
      status: codeUrl ? "pass" : "warn",
      finding: codeUrl
        ? `It installs commit ${item.commitSha?.slice(0, 10)}, the newest one that passed swapUI's checks. A later push installs only once it passes them too.`
        : "swapUI can't point to the exact code this installs.",
      href: codeUrl ?? undefined,
    },
    serverDesktopCheck(item),
    buildCheck(item),
  ];
};

export const overallStatus = (checks: SecurityCheck[]): CheckStatus => {
  if (checks.some((check) => check.status === "warn")) {
    return "warn";
  }
  return checks.some((check) => check.status === "none") ? "none" : "pass";
};
