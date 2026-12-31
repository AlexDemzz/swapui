import { isNewerVersion } from "./versions.ts";

// The catalog sends `brokenOn`, a T3 Code release the listing's patches don't apply on yet, and
// `lastBuiltOn`, the version its last capture ran on, maybe with an older commit.
export interface ReleaseMarked {
  title: string;
  brokenOn?: string | null;
  lastBuiltOn?: string | null;
}

const newerBuild = ({ lastBuiltOn }: ReleaseMarked, version: string) =>
  lastBuiltOn && isNewerVersion(lastBuiltOn, version) ? lastBuiltOn : null;

export const lastBuiltNote = (item: ReleaseMarked, version: string) => {
  const built = newerBuild(item, version);
  return built ? `  Last built on T3 Code ${built}, you have ${version}` : null;
};

// Only for a listing whose own diff doesn't apply to the installed version.
export const needsNewerReason = (item: ReleaseMarked, version: string) => {
  const built = newerBuild(item, version);
  if (!built) {
    return null;
  }
  const kind = built.includes("-nightly.") ? ", a test version (nightly)" : "";
  return `${item.title} needs a newer T3 Code than ${version}: its last checked commit was built on ${built}${kind}.`;
};

export const notUpdatedFor = (item: ReleaseMarked, version: string) =>
  item.brokenOn === version;

export const notUpdatedNote = (item: ReleaseMarked, version: string) =>
  notUpdatedFor(item, version)
    ? `  Not updated for T3 Code ${version} yet: the author's branch needs an update. An agent can finish the install.`
    : null;
