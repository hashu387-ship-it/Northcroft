// Saved views: a screen's filters, remembered between visits and kept under a name.
// They live on this device (like recent searches and the list or board choice), per person.
import { useCallback, useSyncExternalStore } from "react";

export type ViewState = Record<string, string>;
export interface SavedView {
  id: string;
  name: string;
  state: ViewState;
}
interface ScreenStore {
  last?: ViewState;
  views: SavedView[];
}

const KEY = "nc-views";
const listeners = new Set<() => void>();
let cache: { raw: string | null; data: Record<string, Record<string, ScreenStore>> } | null = null;

function readAll(): Record<string, Record<string, ScreenStore>> {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    raw = null;
  }
  if (cache && cache.raw === raw) return cache.data;
  let data: Record<string, Record<string, ScreenStore>> = {};
  try {
    const parsed = raw ? JSON.parse(raw) : {};
    if (parsed && typeof parsed === "object") data = parsed;
  } catch {
    data = {};
  }
  cache = { raw, data };
  return data;
}

function writeAll(data: Record<string, Record<string, ScreenStore>>) {
  try {
    const raw = JSON.stringify(data);
    localStorage.setItem(KEY, raw);
    cache = { raw, data };
  } catch {
    // Private browsing or storage full: views just aren't kept.
    cache = { raw: cache?.raw ?? null, data };
  }
  listeners.forEach((fn) => fn());
}

const EMPTY: ScreenStore = { views: [] };
function screenOf(userId: string, screen: string): ScreenStore {
  const s = readAll()[userId]?.[screen];
  return s && Array.isArray(s.views) ? s : EMPTY;
}

function update(userId: string, screen: string, change: (s: ScreenStore) => ScreenStore) {
  const all = readAll();
  const next = change(screenOf(userId, screen));
  writeAll({ ...all, [userId]: { ...(all[userId] ?? {}), [screen]: next } });
}

/** Two filter states are the same view when every filter that is set matches. */
export function sameView(a: ViewState, b: ViewState): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) if ((a[k] ?? "") !== (b[k] ?? "")) return false;
  return true;
}

const clean = (state: ViewState): ViewState => Object.fromEntries(Object.entries(state).filter(([, v]) => v !== "" && v != null));

/** The filters this person last used on a screen (read once, when the screen opens). */
export function lastView(userId: string, screen: string): ViewState | null {
  return screenOf(userId, screen).last ?? null;
}

export function rememberView(userId: string, screen: string, state: ViewState) {
  const next = clean(state);
  const cur = screenOf(userId, screen).last ?? {};
  if (sameView(cur, next)) return;
  update(userId, screen, (s) => ({ ...s, last: next }));
}

export function useSavedViews(userId: string, screen: string) {
  const views = useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      window.addEventListener("storage", fn);
      return () => {
        listeners.delete(fn);
        window.removeEventListener("storage", fn);
      };
    },
    () => screenOf(userId, screen).views,
  );
  const save = useCallback(
    (name: string, state: ViewState) => {
      const view: SavedView = { id: Math.random().toString(36).slice(2, 10), name: name.trim().slice(0, 40), state: clean(state) };
      // A name used again replaces that view.
      update(userId, screen, (s) => ({ ...s, views: [...s.views.filter((v) => v.name.toLowerCase() !== view.name.toLowerCase()), view].slice(-12) }));
    },
    [userId, screen],
  );
  const remove = useCallback((id: string) => update(userId, screen, (s) => ({ ...s, views: s.views.filter((v) => v.id !== id) })), [userId, screen]);
  return { views, save, remove };
}
