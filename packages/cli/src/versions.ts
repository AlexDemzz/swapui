const VERSION_NAME =
  /^v?(?<release>\d+\.\d+\.\d+)(?:-nightly\.(?<nightly>\d+\.\d+))?(?:\.(?:patch|diff))?$/iu;

// Numbers to compare in order; a release comes after its own nightlies.
export const versionParts = (name: string) => {
  const { release, nightly } = VERSION_NAME.exec(name)?.groups ?? {};
  return release
    ? [
        ...release.split(".").map(Number),
        nightly ? 0 : 1,
        ...(nightly ?? "0.0").split(".").map(Number),
      ]
    : null;
};

export const compareParts = (a: number[], b: number[]) => {
  const at = a.findIndex((part, index) => part !== b[index]);
  return at === -1 ? 0 : (a[at] ?? 0) - (b[at] ?? 0);
};

// False when either isn't a T3 Code release or nightly.
export const isNewerVersion = (version: string, than: string) => {
  const parts = versionParts(version);
  const others = versionParts(than);
  return parts !== null && others !== null && compareParts(parts, others) > 0;
};
