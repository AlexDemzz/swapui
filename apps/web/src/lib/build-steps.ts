import type { FrontendArea } from "@swapui/db/catalog-values";

import { componentAreas, labelFor } from "./frontends";
import type { Frontend } from "./frontends";
import { isLayout, isMixable, isTheme } from "./mix";

export const THEME_STEP = "theme";
export const LAYOUT_STEP = "layout";

type SlotStep = typeof THEME_STEP | typeof LAYOUT_STEP;

export type BuildStep =
  | { id: SlotStep; label: string; options: Frontend[] }
  | { id: FrontendArea; label: string; options: Frontend[] };

export const isSlotStep = (id: BuildStep["id"]): id is SlotStep =>
  id === THEME_STEP || id === LAYOUT_STEP;

// A Theme, then a Layout, then one step per area, even one with nothing listed yet.
export const buildSteps = (items: Frontend[]): BuildStep[] => {
  const mixable = items.filter(isMixable);
  const components = mixable.filter((item) => item.kind === "component");
  return [
    { id: THEME_STEP, label: "Theme", options: mixable.filter(isTheme) },
    { id: LAYOUT_STEP, label: "Layout", options: mixable.filter(isLayout) },
    ...componentAreas.map((area) => ({
      id: area,
      label: labelFor(area),
      options: components.filter((item) => item.area === area),
    })),
  ];
};

export const stepOf = (item: Frontend) => {
  if (isTheme(item)) {
    return THEME_STEP;
  }
  return isLayout(item) ? LAYOUT_STEP : item.area;
};
