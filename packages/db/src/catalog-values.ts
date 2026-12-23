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

export interface FrontendManifest {
  title: string;
  description?: string;
  slug?: string;
  kind?: ManifestKind;
  replaces?: ReplaceableArea[];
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
  // The author's demo.js, which only the capture runs. Checks from before demo scripts have none.
  demo?: string | null;
  checkedAt: string;
}
