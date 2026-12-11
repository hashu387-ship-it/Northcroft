// When the Liquid Glass UI kit draws its glass, and in which tone.
//
// Glass is on unless "Reduce transparency" is on, in Settings > Appearance (data-solid on <html>)
// or on the phone or computer itself. Then the app's own plain controls come back instead.
// Dark follows Settings > Appearance (data-theme), or the phone when it's on Automatic.
import { useSyncExternalStore } from "react";

const media = (q: string) => (typeof window !== "undefined" && "matchMedia" in window ? window.matchMedia(q) : null);
const DARK = "(prefers-color-scheme: dark)";
const SOLID = "(prefers-reduced-transparency: reduce)";

function subscribe(fn: () => void) {
  const queries = [media(DARK), media(SOLID)].filter((q): q is MediaQueryList => !!q);
  window.addEventListener("nc-appearance", fn);
  queries.forEach((q) => q.addEventListener("change", fn));
  return () => {
    window.removeEventListener("nc-appearance", fn);
    queries.forEach((q) => q.removeEventListener("change", fn));
  };
}

/** True while the glass controls should show (Reduce transparency is off everywhere). */
export function glassOn() {
  return document.documentElement.dataset.solid !== "true" && !media(SOLID)?.matches;
}

/** True when the app is showing in dark. */
export function isDark() {
  const t = document.documentElement.dataset.theme;
  return t === "dark" || (t !== "light" && !!media(DARK)?.matches);
}

export const useGlassOn = () => useSyncExternalStore(subscribe, glassOn, () => true);
export const useDark = () => useSyncExternalStore(subscribe, isDark, () => true);
export const useGlassTheme = (): "light" | "dark" => (useDark() ? "dark" : "light");
