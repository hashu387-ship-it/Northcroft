// Settings > Appearance, saved on this device and applied to <html> before the app draws:
//   theme     Automatic (follows the phone or computer), Light or Dark       data-theme
//   glass     how see-through the Liquid Glass bars are: Clear, Default, Tinted (iOS 27's slider)
//                                                                            data-glass
//   text      text size: Small, Default, Large, Larger                       data-text
//   density   list rows: Compact, Standard, Roomy                            data-density
//   solid     Reduce transparency: the glass turns solid                      data-solid
//   accent    Northcroft navy (standard) or Apple blue                          data-accent="apple"
// The look is always Liquid Glass (data-look="liquid", styles/liquid.css): a soft colour wallpaper,
// coloured icon tiles and glass bars and buttons. It replaced the Calm look in December 2026.
// The styles that read these are in styles/core.css.
export type ThemePref = "system" | "light" | "dark";
export type GlassPref = "clear" | "default" | "tinted";
export type TextPref = "s" | "m" | "l" | "xl";
export type DensityPref = "compact" | "standard" | "roomy";
export type AccentPref = "northcroft" | "apple";

export interface Appearance {
  theme: ThemePref;
  glass: GlassPref;
  text: TextPref;
  density: DensityPref;
  solid: boolean;
  accent: AccentPref;
}

const KEYS = {
  theme: "nc-theme",
  glass: "nc-glass",
  text: "nc-text",
  density: "nc-density",
  solid: "nc-solid-v2",
  accent: "nc-accent",
} as const;

function get(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function put(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* private mode: it still applies for this visit */
  }
}

export function readAppearance(): Appearance {
  const t = get(KEYS.theme);
  const g = get(KEYS.glass);
  const x = get(KEYS.text);
  const d = get(KEYS.density);
  return {
    // The old looks (navy, onyx, aurora, liquid, ...) all become Automatic in the new design.
    theme: t === "light" || t === "dark" ? t : "system",
    glass: g === "clear" || g === "tinted" ? g : "default",
    text: x === "s" || x === "l" || x === "xl" ? x : "m",
    density: d === "compact" || d === "roomy" ? d : "standard",
    solid: get(KEYS.solid) === "true",
    accent: get(KEYS.accent) === "apple" ? "apple" : "northcroft",
  };
}

export function applyAppearance(a: Appearance = readAppearance()) {
  const root = document.documentElement;
  delete root.dataset.palette;
  if (a.theme === "system") delete root.dataset.theme;
  else root.dataset.theme = a.theme;
  if (a.glass === "default") delete root.dataset.glass;
  else root.dataset.glass = a.glass;
  if (a.text === "m") delete root.dataset.text;
  else root.dataset.text = a.text;
  if (a.density === "standard") delete root.dataset.density;
  else root.dataset.density = a.density;
  if (a.solid) root.dataset.solid = "true";
  else delete root.dataset.solid;
  // Buttons and links are the QS Team Glass navy for everyone now (the Apple blue choice is gone).
  delete root.dataset.accent;
  root.dataset.look = "liquid";
  // The colour background is gone: nothing left over from a phone that had it switched off.
  delete root.dataset.wash;
  window.dispatchEvent(new Event("nc-appearance"));
}

export function saveAppearance(patch: Partial<Appearance>) {
  const next = { ...readAppearance(), ...patch };
  put(KEYS.theme, next.theme);
  put(KEYS.glass, next.glass === "default" ? null : next.glass);
  put(KEYS.text, next.text === "m" ? null : next.text);
  put(KEYS.density, next.density === "standard" ? null : next.density);
  put(KEYS.solid, next.solid ? "true" : null);
  put(KEYS.accent, next.accent === "apple" ? "apple" : null);
  put("nc-wash", null);
  applyAppearance(next);
  return next;
}

/** Once, when the new design arrives: every device starts with the default glass. */
export function migrateAppearance() {
  if (!get("nc-look-apple")) {
    put("nc-look-apple", "1");
    put(KEYS.theme, "system");
    put(KEYS.solid, null);
    for (const old of ["nc-look-navy", "nc-look-onyx", "nc-look-liquid", "nc-solid"]) put(old, null);
  }
  // Dark became the team's standard look (3 Dec 2026): every device, new or old, switches to Dark
  // once. Anyone can then pick Light or Automatic in Settings > Appearance and it stays.
  if (!get("nc-dark-standard")) {
    put("nc-dark-standard", "1");
    put(KEYS.theme, "dark");
  }
}
