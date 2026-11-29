import { flushSync } from "react-dom";

/** Changes the screen with the browser's view transition, so an element with the same view-transition-name glides to its
 * new place. Without support, or with motion turned off, the change simply happens. */
export function morph(update: () => void) {
  if (!document.startViewTransition || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return update();
  document.startViewTransition(() => flushSync(update));
}
