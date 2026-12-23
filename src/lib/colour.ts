// The colourful look: coloured icons in the side menu and tab bar, coloured card icons and numbers.
// It's a preview on the accounts below until it's approved for the whole team. On those accounts it is
// on by default and can be switched off in Settings > Appearance (saved on the device).
// Everything it changes is in styles/colour.css, under :root[data-colour="on"].
const PREVIEW = new Set<string>(); // nobody now: it gave way to the new app (src/next)
const KEY = "nc-colour";

export function hasColourPreview(userId: string | null | undefined): boolean {
  return !!userId && PREVIEW.has(userId);
}

export function colourPref(): boolean {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}

export function applyColour(userId: string | null | undefined) {
  const root = document.documentElement;
  if (hasColourPreview(userId) && colourPref()) root.dataset.colour = "on";
  else delete root.dataset.colour;
}

export function setColourPref(on: boolean, userId: string) {
  try {
    if (on) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, "off");
  } catch {
    /* private mode: it still applies for this visit */
  }
  applyColour(userId);
}

/** Each place in the menus has its colour (iOS Settings colours, as on the Account page). */
const NAV_COLOUR: Record<string, string> = {
  "/": "#007AFF",
  "/my-tasks": "#5856D6",
  "/projects": "#FF9500",
  "/vo-log": "#30B0C7",
  "/submissions": "#FF2D55",
  "/updates": "#AF52DE",
  "/team": "#3DA9DB",
  "/chats": "#34C759",
  "/calls": "#30D158",
  "/announcements": "#FF3B30",
  "/calendar": "#FF9F0A",
  "/inbox": "#32ADE6",
  "/attendance": "#00C7BE",
  "/week": "#5E5CE6",
  "/workload": "#D9A800",
  "/time": "#3FB0E0",
  "/settings": "#8E8E93",
};
export function navColour(to: string): string {
  return NAV_COLOUR[to] ?? "#8E8E93";
}

/* The same colours made deep enough that white words on them hold 5:1 (page headers, main buttons,
   the chosen tab). Orange and yellow go to burnt orange and amber rather than brown. */
const DEEP: Record<string, string> = {
  "/": "#026be0",
  "/my-tasks": "#5856d6",
  "/projects": "#c2410c",
  "/vo-log": "#237891",
  "/submissions": "#d3294e",
  "/updates": "#9a4ac7",
  "/team": "#2b759f",
  "/chats": "#237e48",
  "/calls": "#207e46",
  "/announcements": "#ce3330",
  "/calendar": "#b45309",
  "/inbox": "#2475a3",
  "/attendance": "#057a81",
  "/week": "#5e5ce6",
  "/workload": "#a16207",
  "/time": "#2b759d",
  "/settings": "#6c6f79",
};
const ALIAS: [RegExp, string][] = [
  [/^\/tasks\//, "/my-tasks"],
  [/^\/trackers\//, "/projects"],
  [/^\/people\//, "/team"],
  [/^\/chats?(\/|$)/, "/chats"],
  [/^\/call\//, "/calls"],
];

/** The page's colour and its deep shade, from the address (a project page takes the Projects colour). */
export function pageColour(path: string): { base: string; deep: string } {
  let key = "/";
  for (const [re, k] of ALIAS) if (re.test(path)) key = k;
  if (key === "/") for (const k of Object.keys(NAV_COLOUR)) if (k !== "/" && (path === k || path.startsWith(k + "/"))) key = k;
  return { base: NAV_COLOUR[key], deep: DEEP[key] };
}

/** Puts the page colour on the page (read only by styles/colour.css, so nobody else sees a change). */
export function applyPageColour(path: string) {
  const { base, deep } = pageColour(path);
  const st = document.documentElement.style;
  st.setProperty("--page-c", base);
  st.setProperty("--page-deep", deep);
}
