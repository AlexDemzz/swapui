import { CLI } from "./frontends";
import type { Frontend } from "./frontends";

export const isMixable = (item: Frontend) => item.changedFiles !== null;
export const isTheme = (item: Frontend) => item.kind === "whole-ui";
export const isLayout = (item: Frontend) => item.kind === "layout";

export const buildCommand = (items: Frontend[]) =>
  `${CLI} use ${items.map((item) => item.slug).join("+")}`;
