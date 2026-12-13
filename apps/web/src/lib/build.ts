import { useSyncExternalStore } from "react";

import type { Frontend } from "./frontends";

export interface Build {
  base: string | null;
  add: string[];
}

const STORAGE_KEY = "swapui.build";
const EMPTY: Build = { base: null, add: [] };

let current: Build = EMPTY;
let loaded = false;
const listeners = new Set<() => void>();

const isBuild = (value: unknown): value is Build =>
  typeof value === "object" &&
  value !== null &&
  "add" in value &&
  Array.isArray(value.add) &&
  "base" in value &&
  (value.base === null || typeof value.base === "string");

const read = (): Build => {
  try {
    const parsed: unknown = JSON.parse(
      localStorage.getItem(STORAGE_KEY) ?? "null"
    );
    return isBuild(parsed) ? parsed : EMPTY;
  } catch {
    return EMPTY;
  }
};

const write = (next: Build) => {
  current = next;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Private windows can refuse storage; the build still lives for this visit.
  }
  for (const listener of listeners) {
    listener();
  }
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

const getSnapshot = () => {
  if (!loaded) {
    loaded = true;
    current = read();
  }
  return current;
};

const getServerSnapshot = () => EMPTY;

export const useBuild = () =>
  useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

export const buildActions = {
  setBase: (slug: string | null) => write({ ...getSnapshot(), base: slug }),
  toggle: (slug: string) => {
    const { base, add } = getSnapshot();
    write({
      base,
      add: add.includes(slug)
        ? add.filter((entry) => entry !== slug)
        : [...add, slug],
    });
  },
  remove: (slug: string) => {
    const { base, add } = getSnapshot();
    write({
      base: base === slug ? null : base,
      add: add.filter((entry) => entry !== slug),
    });
  },
  replace: (next: Build) => write(next),
  clear: () => write(EMPTY),
};

export const resolveBuild = (build: Build, items: Frontend[]) => {
  const bySlug = new Map(items.map((item) => [item.slug, item]));
  const base = build.base ? (bySlug.get(build.base) ?? null) : null;
  const add = build.add
    .map((slug) => bySlug.get(slug))
    .filter((item): item is Frontend => item !== undefined);
  return { base, add, all: base ? [base, ...add] : add };
};

export const parseSpec = (spec: string, items: Frontend[]): Build => {
  const bySlug = new Map(items.map((item) => [item.slug, item]));
  const picked = spec
    .split("+")
    .map((slug) => bySlug.get(slug.trim()))
    .filter((item): item is Frontend => item !== undefined);
  const base = picked.find((item) => item.kind === "whole-ui") ?? null;
  return {
    base: base?.slug ?? null,
    add: picked
      .filter((item) => item.kind !== "whole-ui")
      .map((item) => item.slug),
  };
};

// Puts a listing in the build: as the theme, or next to the other components.
export const pickForBuild = (item: Frontend) => {
  const { base, add } = getSnapshot();
  if (item.kind === "whole-ui") {
    write({ base: item.slug, add });
  } else if (!add.includes(item.slug)) {
    write({ base, add: [...add, item.slug] });
  }
};
