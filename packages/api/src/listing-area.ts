import type { FrontendArea, FrontendKind } from "@swapui/db/catalog-values";
import { frontend } from "@swapui/db/schema/catalog";
import { sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";

// A Theme restyles everything, so its area is "reskin". A Layout or a Component has a place in
// T3 Code, where the capture found its change.
const THEME_AREA = "reskin" satisfies FrontendArea;

export const areaFor = (kind: FrontendKind, place: FrontendArea) =>
  kind === "whole-ui" ? THEME_AREA : place;

// The area once the owner set the kind. A former Theme keeps "reskin", which no builder step or
// feed area lists, until its next capture finds its place.
export const areaForKind = (kind: FrontendKind): SQL =>
  kind === "whole-ui" ? sql`${THEME_AREA}` : sql`${frontend.area}`;

// A recapture's area, for the kind the listing has: a recapture never changes the kind.
export const recapturedArea = (place: FrontendArea): SQL =>
  sql`case when ${frontend.kind} = 'whole-ui' then ${THEME_AREA} else ${place} end`;
