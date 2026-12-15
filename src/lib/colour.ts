// The colourful look: coloured icons in the side menu and tab bar, coloured card icons and numbers.
// It's a preview on the accounts below until it's approved for the whole team. On those accounts it is
// on by default and can be switched off in Settings > Appearance (saved on the device).
// Everything it changes is in styles/colour.css, under :root[data-colour="on"].
const PREVIEW = new Set(["3b537d99-9b94-4d26-9485-8c373605b55d"]); // Hassan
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
  "/team": "#5AC8FA",
  "/chats": "#34C759",
  "/calls": "#30D158",
  "/announcements": "#FF3B30",
  "/calendar": "#FF9F0A",
  "/inbox": "#32ADE6",
  "/attendance": "#00C7BE",
  "/week": "#5E5CE6",
  "/workload": "#FFCC00",
  "/time": "#64D2FF",
  "/settings": "#8E8E93",
};
export function navColour(to: string): string {
  return NAV_COLOUR[to] ?? "#8E8E93";
}
