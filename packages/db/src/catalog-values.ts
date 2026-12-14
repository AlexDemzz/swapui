export const frontendKinds = ["whole-ui", "component"] as const;
export const frontendScopes = ["web-only", "web-and-repo"] as const;
export const frontendAreas = [
  "sidebar",
  "composer",
  "model-picker",
  "thread",
  "thread-details",
  "right-panel",
  "command-palette",
  "home",
  "usage",
  "settings",
  "reskin",
] as const;
export const submissionStatuses = [
  "in-review",
  "selected",
  "not-selected",
] as const;

export type FrontendKind = (typeof frontendKinds)[number];
export type FrontendScope = (typeof frontendScopes)[number];
export type FrontendArea = (typeof frontendAreas)[number];
export type SubmissionStatus = (typeof submissionStatuses)[number];

export const coverStates = [
  "pending",
  "placeholder",
  "generated",
  "failed",
] as const;
export type CoverState = (typeof coverStates)[number];

// A listing only shows once the capture pipeline made its preview.
export const visibleCoverStates = [
  "generated",
] as const satisfies readonly CoverState[];

export const submissionSources = ["fork-branch", "patch", "folder"] as const;
export type SubmissionSource = (typeof submissionSources)[number];

export interface FrontendManifest {
  title: string;
  description?: string;
  slug?: string;
}

export interface SubmissionCheck {
  source: SubmissionSource;
  commit: string;
  // Fork branches: where the fork left T3 Code's main branch. Its diff to commit is the frontend.
  base: string | null;
  // GitHub's numeric id of the repository owner, who owns the listing.
  ownerId: string;
  forkOf: string | null;
  patches: string[];
  files: string[];
  outsideWeb: string[];
  manifest: FrontendManifest | null;
  checkedAt: string;
}
