// A Theme ("whole-ui") restyles everything, a Layout restructures the whole app, a Component
// changes one area. An install holds at most one Theme and one Layout.
export const frontendKinds = ["whole-ui", "layout", "component"] as const;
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

// What authors write in frontend.json, and the stored kind each one maps to.
export const manifestKinds = ["theme", "layout", "component"] as const;
export type ManifestKind = (typeof manifestKinds)[number];
export const kindOfManifest: Record<ManifestKind, FrontendKind> = {
  theme: "whole-ui",
  layout: "layout",
  component: "component",
};

// The areas a Layout can say it takes over; a reskin isn't a place in the app.
export const replaceableAreas = frontendAreas.filter(
  (area): area is Exclude<FrontendArea, "reskin"> => area !== "reskin"
);
export type ReplaceableArea = (typeof replaceableAreas)[number];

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

// Which files of the author's repository make the frontend, when its link isn't enough to tell:
// a patch, or a folder of them, and folders to copy into T3 Code. Paths start at the repository's
// root on one side and at T3 Code's on the other.
export interface InstallFiles {
  patches: string;
  copy: { from: string; to: string }[];
}

export interface FrontendManifest {
  title: string;
  description?: string;
  slug?: string;
  kind?: ManifestKind;
  replaces?: ReplaceableArea[];
  install?: InstallFiles;
}

export interface SubmissionCheck {
  source: SubmissionSource;
  commit: string;
  // When commit was committed. Checks from before listings showed their last update have none.
  committedAt?: string | null;
  // Fork branches: where the fork left T3 Code's main branch. Its diff to commit is the frontend.
  base: string | null;
  // GitHub's numeric id of the repository owner, who owns the listing.
  ownerId: string;
  forkOf: string | null;
  patches: string[];
  files: string[];
  outsideWeb: string[];
  manifest: FrontendManifest | null;
  // The author's demo.js, which only the capture runs. Checks from before demo scripts have none.
  demo?: string | null;
  // Set when the frontend is assembled from several places of its repository.
  install?: InstallFiles | null;
  checkedAt: string;
}
