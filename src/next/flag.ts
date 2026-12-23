// Who gets the new app, and how it looks on this device.
//   profiles.new_app (0067) decides for the person: the screens and the quiet reminders go together.
//   "nx-app" = "off" puts this device back on the current screens (Settings > Appearance).
//   "nx-move" = "off" turns the movement off, as the phone's own Reduce Motion does.
import { useSyncExternalStore } from "react";
import { useMe } from "@/lib/auth";
import { glassOn, isDark } from "@/glass/useGlass";

const APP = "nx-app";
const MOVE = "nx-move";
const CHANGED = "nx-changed";
const STILL = "(prefers-reduced-motion: reduce)";
const CONTRAST = "(prefers-contrast: more)";

const off = (key: string) => {
  try {
    return localStorage.getItem(key) === "off";
  } catch {
    return false;
  }
};
function put(key: string, on: boolean) {
  try {
    if (on) localStorage.removeItem(key);
    else localStorage.setItem(key, "off");
  } catch {
    /* private mode: it can't be kept */
  }
  window.dispatchEvent(new Event(CHANGED));
}

const media = (q: string) => (typeof window !== "undefined" && "matchMedia" in window ? window.matchMedia(q) : null);
/** Old phones without the colour maths the new look needs keep the current screens. */
const able = typeof CSS !== "undefined" && CSS.supports("color", "color-mix(in srgb, red 50%, blue)");

function listen(fn: () => void) {
  const queries = ["(prefers-color-scheme: dark)", "(prefers-reduced-transparency: reduce)", STILL, CONTRAST].map(media).filter((q): q is MediaQueryList => !!q);
  window.addEventListener(CHANGED, fn);
  window.addEventListener("nc-appearance", fn);
  window.addEventListener("storage", fn);
  queries.forEach((q) => q.addEventListener("change", fn));
  return () => {
    window.removeEventListener(CHANGED, fn);
    window.removeEventListener("nc-appearance", fn);
    window.removeEventListener("storage", fn);
    queries.forEach((q) => q.removeEventListener("change", fn));
  };
}

export const setAppHere = (on: boolean) => put(APP, on);
export const useAppHere = () => useSyncExternalStore(listen, () => !off(APP), () => true);
export const setMovement = (on: boolean) => put(MOVE, on);
export const useMovementPref = () => useSyncExternalStore(listen, () => !off(MOVE), () => true);
/** Things may move: the switch is on and the phone doesn't ask for less motion. */
export const moves = () => !off(MOVE) && !media(STILL)?.matches;

export function useNewApp(): boolean {
  const me = useMe();
  const here = useAppHere();
  return able && me.new_app === true && here;
}

export interface Look {
  night: boolean;
  glass: "clear" | "frosted" | "solid";
  move: boolean;
}
const readLook = () => {
  const root = document.documentElement;
  const glass = !glassOn() || media(CONTRAST)?.matches ? "solid" : root.dataset.glass === "tinted" ? "frosted" : "clear";
  return `${isDark() ? "night" : "day"} ${glass} ${moves() ? "on" : "off"}`;
};
/** Day or night, how clear the glass is and whether things move, from Settings > Appearance and the phone. */
export function useLook(): Look {
  const [day, glass, move] = useSyncExternalStore(listen, readLook, () => "day clear on").split(" ");
  return { night: day === "night", glass: glass as Look["glass"], move: move === "on" };
}
