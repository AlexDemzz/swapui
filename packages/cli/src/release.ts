// The catalog sends `brokenOn`: a T3 Code release the listing's patches don't apply on yet.
export interface ReleaseMarked {
  title: string;
  brokenOn?: string | null;
}

const notUpdatedFor = (item: ReleaseMarked, version: string) =>
  item.brokenOn === version;

export const notUpdatedNote = (item: ReleaseMarked, version: string) =>
  notUpdatedFor(item, version)
    ? `  Not updated for T3 Code ${version} yet: the author's branch needs an update. Swapui will give your agent a prompt to finish it.`
    : null;

export const applyStopReason = (item: ReleaseMarked, version: string) =>
  notUpdatedFor(item, version)
    ? `${item.title} doesn't apply cleanly: it isn't updated for T3 Code ${version} yet.`
    : `${item.title} doesn't apply cleanly.`;
