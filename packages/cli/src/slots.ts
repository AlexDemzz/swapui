// An install holds at most one Theme and one Layout, and any number of Components.

export type Kind = "whole-ui" | "layout" | "component";

export const KINDS: ReadonlySet<string> = new Set<Kind>([
  "whole-ui",
  "layout",
  "component",
]);

export interface Slotted {
  slug: string;
  title: string;
  kind: Kind;
  area: string;
  replaces: string[] | null;
}

// The single-pick kinds, by the name people know them by.
const SLOTS = [
  { kind: "whole-ui", name: "theme" },
  { kind: "layout", name: "layout" },
] as const;

// A Theme restyles everything and a Layout restructures it, so they apply first, in that order,
// and the Components land on top.
const APPLY_ORDER: Record<Kind, number> = {
  "whole-ui": 0,
  layout: 1,
  component: 2,
};

export const inApplyOrder = <T extends Slotted>(plan: T[]) =>
  plan.toSorted((a, b) => APPLY_ORDER[a.kind] - APPLY_ORDER[b.kind]);

// Why a set can't be installed together, if it can't.
export const slotClash = (plan: Slotted[]) => {
  for (const { kind, name } of SLOTS) {
    const taken = plan.filter((item) => item.kind === kind);
    if (taken.length > 1) {
      return `Pick one ${name}: ${taken.map((item) => item.slug).join(" and ")} are both ${name}s.`;
    }
  }
  return null;
};

// A new Theme or Layout takes the installed one's place.
export const takeSlots = <T extends Slotted>(installed: T[], added: T[]) => {
  let kept = installed;
  const swapped: { old: T; by: T; name: string }[] = [];
  for (const { kind, name } of SLOTS) {
    const by = added.find((item) => item.kind === kind);
    if (!by) {
      continue;
    }
    for (const old of kept.filter((item) => item.kind === kind)) {
      swapped.push({ old, by, name });
    }
    kept = kept.filter((item) => item.kind !== kind);
  }
  return { kept, swapped };
};

const areaName = (area: string) => area.replaceAll("-", " ");

// The Layout's author says it takes over these areas, so Components there may not show. One line
// per such Component, when this install brings in it or the Layout.
export const replacedAreaNotes = (plan: Slotted[], fresh: string[]) => {
  const layout = plan.find((item) => item.kind === "layout");
  if (!layout?.replaces) {
    return [];
  }
  const replaced = new Set(layout.replaces);
  return plan
    .filter(
      (item) =>
        item.kind === "component" &&
        replaced.has(item.area) &&
        (fresh.includes(item.slug) || fresh.includes(layout.slug))
    )
    .map(
      (item) =>
        `${layout.title} replaces the ${areaName(item.area)}; ${item.title} may not show.`
    );
};
