import type { FrontendArea } from "@swapui/db/catalog-values";

import { componentAreas, labelFor } from "./frontends";
import type { Frontend } from "./frontends";
import { isMixable, isTheme } from "./mix";

export const THEME_STEP = "theme";

export type BuildStep =
  | { id: typeof THEME_STEP; label: string; options: Frontend[] }
  | { id: FrontendArea; label: string; options: Frontend[] };

// A theme first, then one step per area, even one with nothing listed yet.
export const buildSteps = (items: Frontend[]): BuildStep[] => {
  const mixable = items.filter(isMixable);
  const components = mixable.filter((item) => !isTheme(item));
  return [
    { id: THEME_STEP, label: "Theme", options: mixable.filter(isTheme) },
    ...componentAreas.map((area) => ({
      id: area,
      label: labelFor(area),
      options: components.filter((item) => item.area === area),
    })),
  ];
};

export const stepOf = (item: Frontend) =>
  isTheme(item) ? THEME_STEP : item.area;
