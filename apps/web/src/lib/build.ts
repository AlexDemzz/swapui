import { useSyncExternalStore } from "react";

import type { Frontend } from "./frontends";
import { isLayout, isTheme } from "./mix";

// The Theme, the Layout, and the Components on top of them.
export interface Build {
  base: string | null;
  layout: string | null;
  add: string[];
}

const STORAGE_KEY = "swapui.build";
const EMPTY: Build = { base: null, layout: null, add: [] };

let current: Build = EMPTY;
let loaded = false;
const listeners = new Set<() => void>();

const isSlug = (value: unknown) => value === null || typeof value === "string";

// A build saved before Layouts has no layout yet.
const isStoredBuild = (
  value: unknown
): value is Omit<Build, "layout"> & { layout?: string | null } =>
  typeof value === "object" &&
  value !== null &&
  "add" in value &&
  Array.isArray(value.add) &&
  "base" in value &&
  isSlug(value.base) &&
  (!("layout" in value) || isSlug(value.layout));

const read = (): Build => {
  try {
    const parsed: unknown = JSON.parse(
      localStorage.getItem(STORAGE_KEY) ?? "null"
    );
    return isStoredBuild(parsed)
      ? { ...parsed, layout: parsed.layout ?? null }
      : EMPTY;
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
  setLayout: (slug: string | null) => write({ ...getSnapshot(), layout: slug }),
  toggle: (slug: string) => {
    const build = getSnapshot();
    const { add } = build;
    write({
      ...build,
      add: add.includes(slug)
        ? add.filter((entry) => entry !== slug)
        : [...add, slug],
    });
  },
  remove: (slug: string) => {
    const { base, layout, add } = getSnapshot();
    write({
      base: base === slug ? null : base,
      layout: layout === slug ? null : layout,
      add: add.filter((entry) => entry !== slug),
    });
  },
  replace: (next: Build) => write(next),
  clear: () => write(EMPTY),
};

// Each listing goes to the slot of its kind, wherever the build held it: a build saved before a
// listing changed kind still makes a command with one Theme and one Layout at most.
export const resolveBuild = (build: Build, items: Frontend[]) => {
  const bySlug = new Map(items.map((item) => [item.slug, item]));
  const listed = (slugs: (string | null)[]) =>
    [...new Set(slugs)]
      .map((slug) => (slug ? bySlug.get(slug) : undefined))
      .filter((item): item is Frontend => item !== undefined);
  const base =
    listed([build.base, build.layout, ...build.add]).find(isTheme) ?? null;
  const layout =
    listed([build.layout, build.base, ...build.add]).find(isLayout) ?? null;
  const add = listed([...build.add, build.base, build.layout]).filter(
    (item) => item.kind === "component"
  );
  const slots = [base, layout].filter(
    (item): item is Frontend => item !== null
  );
  return { base, layout, add, all: [...slots, ...add] };
};

export const toBuild = ({
  base,
  layout,
  add,
}: ReturnType<typeof resolveBuild>): Build => ({
  base: base?.slug ?? null,
  layout: layout?.slug ?? null,
  add: add.map((item) => item.slug),
});

export const parseSpec = (spec: string, items: Frontend[]): Build => {
  const bySlug = new Map(items.map((item) => [item.slug, item]));
  const picked = spec
    .split("+")
    .map((slug) => bySlug.get(slug.trim()))
    .filter((item): item is Frontend => item !== undefined);
  return {
    base: picked.find(isTheme)?.slug ?? null,
    layout: picked.find(isLayout)?.slug ?? null,
    add: picked
      .filter((item) => item.kind === "component")
      .map((item) => item.slug),
  };
};

// Puts a listing in the build: as the Theme, as the Layout, or next to the other Components.
export const pickForBuild = (item: Frontend) => {
  const build = getSnapshot();
  if (isTheme(item)) {
    write({ ...build, base: item.slug });
  } else if (isLayout(item)) {
    write({ ...build, layout: item.slug });
  } else if (!build.add.includes(item.slug)) {
    write({ ...build, add: [...build.add, item.slug] });
  }
};
