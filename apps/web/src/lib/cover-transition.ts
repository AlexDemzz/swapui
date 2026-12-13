import { useSyncExternalStore } from "react";
import { flushSync } from "react-dom";

// Only the card being opened or closed may carry a view-transition-name:
// every named element is lifted above the page, dialogs included, for the whole transition.
let activeSlug: string | null = null;
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const useCoverTransitionSlug = () =>
  useSyncExternalStore(
    subscribe,
    () => activeSlug,
    () => null
  );

export const markCoverTransition = (slug: string) => {
  if (activeSlug === slug) {
    return;
  }
  // The browser snapshots the old page as soon as navigation starts, so the name must be in the DOM first.
  flushSync(() => {
    activeSlug = slug;
    for (const listener of listeners) {
      listener();
    }
  });
};
