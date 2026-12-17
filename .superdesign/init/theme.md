# Theme: "QS Team Glass" (Liquid Glass look)

Stack: Vite + React 19 + TypeScript, **plain global CSS** (no CSS modules, no CSS-in-JS). Tailwind v4 is installed but compiled ONLY for the vendored Liquid Glass UI kit (`src/components/liquid-glass`, `src/glass`) via `src/styles/glass-kit.css` (no preflight, `source(none)`); app markup never uses Tailwind classes.

Global CSS load order (`src/main.tsx`): `core.css` → `index.css` → `polish.css` → `feel.css` → `motion.css` → `depth.css` → `calm.css` → `liquid.css` → `glass-kit.css` → `colour.css`. Page-level sheets (`comms.css`, `tasks.css`, `chats.css`, ...) are imported by the pages themselves.

**What is live:** `src/lib/appearance.ts` always sets `<html data-look="liquid">`, so every value below is resolved under `:root[data-look="liquid"]` in `src/styles/liquid.css`, which overrides the older token layers (core / depth / calm). Header comments in `core.css`, `depth.css`, `calm.css` and `feel.css` describe superseded looks (Apple blue accent, solid white cards, "no glass"): ignore them. Theme switch = `data-theme="light|dark"` on `<html>` (absent = follow OS). **Dark is the team default** (every device is migrated to Dark once). Other `<html>` attributes: `data-glass="clear|tinted"` (glass strength), `data-text="s|l|xl"` (zooms `.main-inner`), `data-density="compact|roomy"`, `data-solid="true"` (Reduce transparency: glass becomes solid `--qg-glass-solid` / `--qg-glass-navy-solid`).

> **Experimental, NOT the design direction:** `src/styles/colour.css` + `src/lib/colour.ts` ("colourful look"). It only applies when `<html data-colour="on">`, which `applyColour()` sets for a single hard-coded preview account (the requester's own account, so their phone probably shows it). It adds iOS-rainbow icon tiles in sidebar/tab bar (`--nav-c` from `navColour()`), solid blue/red/purple gradient tiles on the Home number strip, colour washes on cards, a blue/violet/pink/teal stage and per-page coloured headers (`--page-c`, `--page-deep`). The user dislikes it and it will be replaced. Design against the baseline (no `data-colour`). Its raw source is intentionally not reproduced here.

---

## PART 1 — Compact token summary (resolved values)

### Fonts
| Token | Value |
|---|---|
| `--font` (body) | `-apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro", "Inter", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif` → SF Pro on iPhone/Mac, **Inter** elsewhere (Inter opsz 14..32, wght 400..700 loaded from Google Fonts in `index.html`) |
| `--font-display` (h1, brand word) | same stack with `"SF Pro Display"` first |
| `--font-rounded` (numbers in `.stat .value`, avatar initials) | `ui-rounded, "SF Pro Rounded", -apple-system, ...` |
| Report-only | `Saira Semi Condensed` (headings) + Inter, only inside the PDF/print report (`report.css`, `.rp-doc`). Not used in the app UI. |
| Icons | `lucide-react`, global `stroke-width: 1.75` (liquid); tab bar icons 25px, sidebar 19px, card-head 19px, buttons 17px |

### Type scale (liquid overrides core; same at every width)
| Token | px | Use |
|---|---|---|
| `--t-large` | 34 (line-height 41, -0.01em, weight 700) | page `h1` in `.page-head`, Home greeting `h1` |
| `--t-title1` | 28 | |
| `--t-title2` / `--t-title3` | 22 / 20 (core) | |
| `--t-headline` | 17 | card titles (`.card-head h2` 17px/600), sheet titles |
| `--t-body` | 17 | task-row titles, list titles, group rows |
| `--t-sub` | 15 | **default body text** (`body { font-size: var(--t-sub) }`, line-height 1.42, letter-spacing -0.006em) |
| `--t-foot` | 13 | meta lines, small links, date eyebrow (uppercase, 600, 0.04em) |
| `--t-cap` / `--t-cap2` | 12 / 12 | pills (12px/500, liquid), tab-bar labels (12px/500, active 700) |
Weights used: 400 body, 500 labels, 600 buttons/titles, 650 Home card headlines, 700 h1 and big numbers. Big numbers: `.hc-strip b` 26px/700 tabular-nums; `.stat .value` 28px rounded.

### Colours — light vs dark (liquid tokens)
| Role | Token | Light | Dark |
|---|---|---|---|
| Canvas (behind stage) | `--qg-canvas` = `--bg` | `#7f8fae` (blue-grey; no white canvas) | `#0d1320` |
| Stage navy field | `--qg-backdrop-navy` | `#374865` | `#2e4570` |
| Stage red accent field | `--qg-backdrop-red` | `#9b1c22` | `#741419` |
| Stage mist | `--qg-backdrop-mist` | `#a9b8d4` | `#1f2d4a` |
| File-tool desk | `--qg-desk` | `#c3cbdb` | = canvas |
| **Card glass ("thick")** | `--qg-glass-thick` | `#ffffff8c` (white 55%) | `#141c2d4d` (navy-black 30%) |
| Glass filter | `--qg-glass-filter` | `blur(16px) saturate(190%)` | same |
| Glass sheen | `--qg-sheen` | `linear-gradient(180deg, #ffffff73 0%, transparent 46%)` | sheen `#ffffff1f` |
| Card-inside-card tint | `--qg-inner` | `rgba(255,255,255,.34)` + `inset 0 0 0 1px var(--qg-glass-stroke)` | `rgba(255,255,255,.05)` |
| Menus / sheets glass | `--qg-glass-deep` + `--qg-blur-deep` | `#ffffffa6`, `blur(30px) saturate(190%)` | `#141c2db8` |
| Solid glass (tables, chat pane, Reduce transparency) | `--qg-glass-solid` | `#f7f8fb` | `#182032` |
| **Navy hero glass** (one per screen) | `--qg-glass-navy` | `#2f3e5ac7` | `#2b416a99` |
| Navy hero solid | `--qg-glass-navy-solid` | `#2f3e5a` | `#2b416a` |
| Glass stroke / hairline | `--qg-glass-stroke` = `--separator` | `#1f2a3d1f` | `#ffffff1f` |
| Ink (text) | `--qg-ink` = `--text` | `#1a2232` | `#f3f5f9` |
| Muted ink | `--qg-ink-muted` = `--text-2` = `--text-3` | `#232a39` | `#cdd3df` |
| Faint ink | `--text-4` | `rgba(26,34,50,.4)` | `rgba(243,245,249,.38)` |
| Text on navy hero | `--qg-on-glass-navy` / `-muted` | `#ffffff` / `#e1e6f0` | `#ffffff` / `#c9d3e6` |
| **Primary (accent navy)** | `--qg-primary` = `--accent-fill` = `--brand` | `#374865` | `#b3c4e6` (pale periwinkle) |
| Primary ink (links, card icons) | `--qg-primary-ink` = `--accent` | `#283550` | `#bccbea` |
| Primary soft | `--qg-primary-soft` | `#dde4f0` | `#25334f` |
| Main button / selected tab / active nav fill | `--qg-glass-primary` | `#2f3e5ae6` + white text | `#b3c4e6e0` + **dark text `#121a2a`** (dark mode inverts) |
| Text on primary | `--qg-on-primary` = `--on-accent` | `#ffffff` | `#121a2a` |
| Red accent (selected `.tabs`, unread counts, overdue) | `--qg-accent` | `#9b1c22` | `#d03530` |
| Red ink / soft | `--qg-accent-ink` / `--qg-accent-soft` | `#9b1c22` / `#f8dcdc` | `#ff7a70` / `#3f1416` |
| Overdue/late as words | `--red` | `#5e0b10` | `#ff9a92` |
| Success (done = teal) | `--qg-success` / `-ink` / `-soft` | `#0a6170` / `#07525f` / `#d7eeef` | `#6fd0da` / `#6fd0da` / `#12333a` |
| Warning (due soon = amber) | `--qg-warning` / `-soft` | `#7a5800` / `#f7ecc9` | `#f2c14e` / `#3a2f10` |
| Danger (orange) | `--qg-danger` / `-soft` | `#922f00` / `#fde4d2` | `#ff8c42` / `#42200d` |
| Purple (in review) | `--purple` | `#4a2361` | `#e2b8fa` |
| Fills (hover, tracks) | `--fill` / `--fill-2` / `--fill-3` | `rgba(31,42,61,.07/.11/.16)` | `rgba(255,255,255,.08/.12/.18)` |
| Field fill / stroke | `--qg-field-fill` / `--qg-field-stroke` | `rgba(255,255,255,.55)` / `#66738c` | `rgba(20,28,45,.55)` / `#8794ab` |
| Hero main button | `--qg-hero-btn` / `-ink` | `rgba(255,255,255,.92)` / `#283550` | `#b3c4e6e0` / `#121a2a` |
| Focus ring | `--qg-focus-dark` | `#1a2232` (2px outline, offset 2) | `#f3f5f9` |

**Brand colours (not the UI navy):** logo navy `#012061` and Northcroft red `#e8343e` (`--navy`, `--northcroft-red` in core.css); boot screen / PWA `theme-color` `#0b1a33` with `#1b3566` glow; sign-in sweep `#012061 → #d70015 → #5b80c9 → #e3ebfa`; QsMark tile background `#041234`. Home check-in icon tile tones: `#1B3570` (not checked in), `#5B74A8` (weekend/checked out), `#30D158` (checked in). People and projects carry their own `color` (avatars, project tiles, dot swatches).

**Stage (wallpaper):** `.wallpaper` is a fixed full-screen layer: canvas colour + two drifting radial-gradient layers (`--qg-stage-a` navy fields from top-left and bottom, 38s drift; `--qg-stage-b` small red fields in top-right and bottom-left corners, 52s drift). Nothing reads directly on the stage: titles and section labels sit on glass too.

### Radii
| Token | Value | Used by |
|---|---|---|
| `--r-xl` | 34px | `.page-head` glass panel, navy hero (`.home-title`, `.project-hero`), sheets (34 on phone) |
| `--r-lg` | 26px | `.glass` cards, `.group`, `.banner`, `.empty` panels, sidebar (26) |
| `--r` | 18px | textareas, `.group-foot`, table wrap |
| `--r-sm` | 12px | task rows / list rows hover shape, ctx-menu items |
| `--r-xs` | 8px | small tiles (`.group-row .tile`), event date |
| capsule | `999px` | `.btn`, `.input`, `.select`, `.search-field`, `.tabs`, `.segmented`, `.tabbar` + its items, sidebar `.nav a`, `.pill`, `.section-title` labels |
| hardcoded | 16px | Home `.hc-strip`, `.hc-note`, `.fold` (calm.css) |
| hardcoded | 9px | Home `.checkin-card .ic` icon tile, `.team-snap .person` |
| circles | 50% | avatars, `.icon-btn`, `.bar-btn`, `.tab-search`, `.status-ring` |

### Spacing & layout
`--pad` 16px (card padding; 13 compact / 18 roomy), `--row-y` 11px (row vertical padding), Home column gap 18px, `.card-head` margin-bottom 10px. Phone (`max-width: 899px`): top bar `--topbar-h` 52px + safe area, floating tab bar `--tabbar-h` 64px inset 14px from the sides and 6px above the safe area, main padding `safe-top + 54px` / `16px` sides / `tabbar + safe-bottom + 34px` bottom. Computer (`min-width: 900px`): floating sidebar `--sidebar-w` 264px, 10px from the edges; content margin-left 284px; `.page` max-width 1120px.
Breakpoints: **899/900** (phone shell vs sidebar), 1000 (Home goes two columns), 1100/1050, 699 (page help text hidden), 599/600 (forms one column), 520 (check-in card wraps, button full width), 359 (smallest phones).

### Shadows & glass recipe
- Card ("thick glass"): `background-color: var(--qg-glass-thick); background-image: var(--qg-sheen); backdrop-filter: var(--qg-glass-filter); box-shadow: var(--qg-rim), var(--qg-glass-highlight), var(--qg-shadow-glass); border: transparent; radius 26px`.
- `--qg-rim` (light): `inset 2.5px 2.5px 1px -1.5px #fffffff2, inset -2.5px -2.5px 1px -1.5px #ffffff8c, inset 0 0 0 1px rgba(255,255,255,.5), inset 0 0 7px 2px rgba(255,255,255,.3), inset 0 -24px 30px -26px rgba(255,255,255,.85), inset 0 22px 26px -26px rgba(15,25,45,.22)`; dark uses .12/.06/.22 whites and a .5 black top shade.
- `--qg-shadow-glass`: light `0 1px 2px #1f2a3d14, 0 8px 24px #1f2a3d1f, (0 1px 3px rgba(0,0,0,.16) x3)`; dark `0 1px 2px #00000059, 0 10px 28px #00000073`.
- `--qg-shadow-float` (tab bar, sidebar, toasts, menus): light `0 2px 6px #1f2a3d1a, 0 18px 40px #1f2a3d33, ...`; dark `0 2px 6px #00000066, 0 18px 44px #0000008c`.
- `--qg-glass-volume` (puffy buttons, selected tab): `inset 0 2px 1px #ffffffe6, inset 0 -10px 16px #ffffff4d, inset 0 -2px 4px #1f2a3d40, inset 8px 0 14px #ffffff1a, 0 12px 24px #1f2a3d40, 0 3px 6px #1f2a3d2e` (dark: whites .4/.12, blacks .45/.55).
- `--qg-fill-volume` (filled navy/red selections): same without the bottom glow.
- `--qg-halo` / `--qg-halo-navy`: `none` (no text glow).

### Component look in one line each
- **Buttons**: capsules, 44px tall on touch (36 small, 50 large), 38px with a mouse; default = clear thick glass + volume shadow + ink text 600; `.primary` = navy glass (`--qg-glass-primary`) with on-primary text; `.danger` = red-soft bg + red ink; `.success` = teal; `.ghost/.plain` = transparent with primary ink. Press = squash `scale(1.04, .94)`.
- **Icon buttons / top-bar buttons**: 36–44px circles of clear glass with volume.
- **Tab bar (phone)**: floating capsule of glass (64px), 4 items (Home, Tasks, Chats, Inbox) icon-over-label 12px/500 muted; active item = navy glass pill (`--qg-glass-primary`, on-primary text, 700); separate round Search glass button; red unread dots.
- **Sidebar (computer)**: floating glass pane; active link = navy glass capsule.
- **Segmented control**: while glass is on (the default) `Segmented` renders the kit's `GlassTabs`: track `bg-black/5` (dark `white/8`), selected = white pill (dark `neutral-700`) with a travelling glass lens, 32px tall, 13px semibold. With Reduce transparency the plain `.segmented` shows (liquid.css paints its selected item **red** `--qg-accent`). In-page `.tabs` (project section tabs) are always plain CSS: thick glass track, selected item **red glass** with white text.
- **Fields**: capsule (`.input`, `.select`, `.search-field` 44px), translucent field fill, 1.5px inset stroke `--qg-field-stroke`; textareas radius 18.
- **Pills**: 24px, 12px/500, soft background + ink (gray/blue → primary-soft, green/teal → success, orange/yellow → warning, red → accent).
- **Sheets & menus**: deepest glass (`--qg-glass-deep`, blur 30px), radius 34 (sheets) / 22 (menus); phone sheets rise from the bottom, inset 8px, with a grabber.
- **Hero**: one navy glass panel per screen (Home greeting, project header, person header); text tokens re-point to white inside it; its primary button flips to light glass.

---

## PART 2 — Raw token sources

### `src/styles/liquid.css` — header, light tokens and dark tokens (lines 1–242)
The `@media (prefers-color-scheme: dark) { :root[data-look="liquid"]:not([data-theme="light"]) { ... } }` block at lines 243–320 is a **byte-for-byte copy** of the `[data-theme="dark"]` block below (for "Automatic" on a dark OS), so it is not repeated.
```css
/* src/styles/liquid.css lines 1-242 */
/* QS Team Glass (December 2026): the app's only look, built to the team's own design system
 * ("QS Team Glass", the zip of the design-system artifact). Three layers on every screen:
 *
 *   Stage     navy, red and mist colour fields on a light canvas, drifting slowly (still with Reduce
 *             Motion). Colour only: no text sits straight on it.
 *   Glass     very clear thick glass (about 50% in light, 40% in dark) for everything people read and
 *             tap; text on it carries a soft frost halo so it reads over any part of the stage.
 *   Navy      one navy glass hero per screen (the Home header, a project or person header).
 *
 * Buttons are puffy clay-soft glass capsules (navy for the main action), the selected tab is navy,
 * the selected segment red; red is also unread counts and, by the team's choice, overdue and late.
 * Done is teal and due soon amber. Menus and sheets use the deepest glass.
 *
 * Scoped to :root[data-look="liquid"], which appearance.ts always sets. Loaded after calm.css; the
 * :root[data-look] prefix also outranks the page styles that load later. Reduce Transparency (the
 * app's switch or the device's) turns every glass surface solid.
 */

/* ================================================================ tokens (from tokens.css) */
:root[data-look="liquid"] {
  /* Light mode has no white canvas (the team's choice, 3 Dec): navy fills the screen over a
     blue-grey ground, with red only as a small accent in two corners (navy leads, in both modes). */
  --qg-canvas: #7f8fae;
  --qg-desk: #c3cbdb;
  --qg-backdrop-navy: #374865;
  --qg-backdrop-red: #9b1c22;
  --qg-backdrop-mist: #a9b8d4;
  --qg-stage-a: radial-gradient(85% 95% at 12% 20%, var(--qg-backdrop-navy) 0 55%, transparent 92%), radial-gradient(85% 70% at 60% 108%, var(--qg-backdrop-navy) 0 45%, transparent 88%);
  --qg-stage-b: radial-gradient(32% 40% at 90% 12%, var(--qg-backdrop-red) 0 26%, transparent 76%), radial-gradient(20% 24% at 12% 90%, var(--qg-backdrop-red) 0 18%, transparent 72%);
  /* Frosted enough that text reads at 4.5:1 over navy and red without any glow behind it (3 Dec). */
  --qg-glass-thick: #ffffff8c;
  /* What the glass does to the stage behind it: blur and colour lift. */
  --qg-glass-filter: blur(16px) saturate(190%);
  --qg-glass-regular: #ffffff40;
  --qg-glass-thin: #ffffff26;
  --qg-glass-navy: #2f3e5ac7;
  --qg-glass-solid: #f7f8fb;
  --qg-glass-navy-solid: #2f3e5a;
  --qg-glass-edge: #ffffffe6;
  --qg-glass-stroke: #1f2a3d1f;
  --qg-glass-rim: #fffffff2;
  --qg-glass-rim-low: #ffffff8c;
  --qg-glass-sheen: #ffffff73;
  --qg-glass-frost: #fffffff2;
  --qg-glass-frost-navy: #1f2a3dd9;
  --qg-glass-primary: #2f3e5ae6;
  --qg-glass-accent: #9b1c22d9;
  --qg-ink: #1a2232;
  /* A step darker than the system's #2f3647: on the clearer glass it holds 4.5:1 over the red. */
  --qg-ink-muted: #232a39;
  --qg-on-glass-navy: #ffffff;
  --qg-on-glass-navy-muted: #e1e6f0;
  --qg-primary: #374865;
  --qg-on-primary: #ffffff;
  --qg-primary-ink: #283550;
  --qg-primary-soft: #dde4f0;
  --qg-accent: #9b1c22;
  --qg-on-accent: #ffffff;
  --qg-accent-ink: #9b1c22;
  --qg-accent-soft: #f8dcdc;
  --qg-success: #0a6170;
  --qg-success-ink: #07525f;
  --qg-success-soft: #d7eeef;
  --qg-warning: #7a5800;
  --qg-warning-soft: #f7ecc9;
  --qg-danger: #922f00;
  --qg-danger-soft: #fde4d2;
  --qg-field-stroke: #66738c;
  --qg-shadow-glass: 0 1px 2px #1f2a3d14, 0 8px 24px #1f2a3d1f, 0 1px 3px rgba(0, 0, 0, 0.16), 0 1px 3px rgba(0, 0, 0, 0.16), 0 1px 3px rgba(0, 0, 0, 0.16);
  --qg-shadow-float: 0 2px 6px #1f2a3d1a, 0 18px 40px #1f2a3d33, 0 1px 3px rgba(0, 0, 0, 0.16), 0 1px 3px rgba(0, 0, 0, 0.16), 0 1px 3px rgba(0, 0, 0, 0.16), 0 1px 3px rgba(0, 0, 0, 0.16);
  --qg-glass-highlight: inset 0 1px 0 #ffffffe6, inset 0 0 0 1px #ffffff59, 0 1px 3px rgba(0, 0, 0, 0.16), 0 1px 3px rgba(0, 0, 0, 0.16), 0 1px 3px rgba(0, 0, 0, 0.16), 0 1px 3px rgba(0, 0, 0, 0.16), 0 1px 3px rgba(0, 0, 0, 0.16), 0 1px 3px rgba(0, 0, 0, 0.16);
  --qg-focus-dark: #1a2232;
  --qg-focus-light: #ffffff;
  --qg-glass-volume: inset 0 2px 1px #ffffffe6, inset 0 -10px 16px #ffffff4d, inset 0 -2px 4px #1f2a3d40, inset 8px 0 14px #ffffff1a, 0 12px 24px #1f2a3d40, 0 3px 6px #1f2a3d2e;
  /* The same volume for filled glass (red and navy selections): its bottom glow is left out, so white words stay above 4.5:1. */
  --qg-fill-volume: inset 0 2px 1px #ffffff99, inset 0 -2px 4px #1f2a3d40, 0 12px 24px #1f2a3d40, 0 3px 6px #1f2a3d2e;
  /* Built from the tokens. The rim is thick glass (the team asked for thicker): a bright edge top-left, a
     softer reflection bottom-right, a glow inside the thickness, light pooling along the bottom and a
     shade under the top edge. Then the frost halo and the sheen. */
  --qg-rim:
    inset 2.5px 2.5px 1px -1.5px var(--qg-glass-rim),
    inset -2.5px -2.5px 1px -1.5px var(--qg-glass-rim-low),
    inset 0 0 0 1px rgba(255, 255, 255, 0.5),
    inset 0 0 7px 2px rgba(255, 255, 255, 0.3),
    inset 0 -24px 30px -26px rgba(255, 255, 255, 0.85),
    inset 0 22px 26px -26px rgba(15, 25, 45, 0.22);
  /* Two tighter layers than the system's halo: the clearer glass needs them to keep words at 4.5:1. */
  /* No glow behind text (the team found it heavy, 3 Dec): the glass itself is frosted enough that
     text reads at 4.5:1 on its own. */
  --qg-halo: none;
  --qg-halo-navy: none;
  --qg-sheen: linear-gradient(180deg, var(--qg-glass-sheen) 0%, transparent 46%);
  /* The deepest glass, for menus and sheets: a little more frost and a much stronger blur. */
  --qg-glass-deep: #ffffffa6;
  --qg-blur-deep: blur(30px) saturate(190%);
  --qg-field-fill: rgba(255, 255, 255, 0.55);
  --qg-inner: rgba(255, 255, 255, 0.34);
  --qg-hero-btn: rgba(255, 255, 255, 0.92);
  --qg-hero-btn-ink: #283550;
  --qg-on-success: #ffffff;

  /* The app's own names, pointed at the system. */
  --bg: var(--qg-canvas);
  --solid: var(--qg-glass-solid);
  --solid-2: #eef1f7;
  --text: var(--qg-ink);
  --text-2: var(--qg-ink-muted);
  --text-3: var(--qg-ink-muted);
  --text-4: rgba(26, 34, 50, 0.4);
  --separator: var(--qg-glass-stroke);
  --fill: rgba(31, 42, 61, 0.07);
  --fill-2: rgba(31, 42, 61, 0.11);
  --fill-3: rgba(31, 42, 61, 0.16);
  --accent: var(--qg-primary-ink);
  --accent-ink: var(--qg-primary-ink);
  --accent-press: #1f2a40;
  --accent-soft: var(--qg-primary-soft);
  --accent-fill: var(--qg-primary);
  --accent-fill-press: #2b3a55;
  --on-accent: var(--qg-on-primary);
  --brand: var(--qg-primary);
  --brand-ink: var(--qg-primary-ink);
  --brand-soft: var(--qg-primary-soft);
  --nav-active: var(--qg-primary);
  /* Overdue and late stay red (the team's choice). As words they are a step deeper than the brand red,
     so they hold 4.5:1 where the glass sits over the red part of the stage. */
  --red: #5e0b10;
  --red-fill: var(--qg-accent);
  --red-soft: var(--qg-accent-soft);
  --brand-red: var(--qg-accent);
  --brand-red-2: var(--qg-accent);
  --brand-red-soft: var(--qg-accent-soft);
  /* Teal and amber as words are a step deeper than their fills, so they hold 4.5:1 on glass over the
     red part of the stage. */
  --green: var(--qg-success-ink);
  --green-fill: var(--qg-success);
  --green-soft: var(--qg-success-soft);
  --teal: var(--qg-success-ink);
  --teal-soft: var(--qg-success-soft);
  --orange: #533c00;
  --orange-fill: #b07c00;
  --orange-soft: var(--qg-warning-soft);
  --yellow: #533c00;
  --purple: #4a2361;
  --yellow-soft: var(--qg-warning-soft);
  --calm-card: var(--qg-glass-thick);
  --calm-edge: var(--qg-glass-stroke);
  --field-edge: var(--qg-field-stroke);
  /* Shape: capsules and soft panels, concentric corners. */
  --r-xl: 34px;
  --r-lg: 26px;
  --r: 18px;
  --r-sm: 12px;
  --r-xs: 8px;
  /* Type: the system's sizes (tables on a computer stay compact, below). */
  --t-large: 34px;
  --t-title1: 28px;
  --t-headline: 17px;
  --t-body: 17px;
  --t-sub: 15px;
  --t-foot: 13px;
  --t-cap: 12px;
  --t-cap2: 12px;
}

/* ---- dark: the same names, the dark column of tokens.css */
:root[data-look="liquid"][data-theme="dark"] {
  --qg-canvas: #0d1320;
  --qg-desk: var(--qg-canvas);
  --qg-backdrop-navy: #2e4570;
  --qg-backdrop-red: #741419;
  --qg-backdrop-mist: #1f2d4a;
  --qg-stage-a: radial-gradient(70% 80% at 15% 15%, var(--qg-backdrop-navy) 0 50%, transparent 88%), radial-gradient(60% 55% at 64% 98%, var(--qg-backdrop-navy) 0 38%, transparent 82%);
  --qg-stage-b: radial-gradient(30% 38% at 90% 12%, var(--qg-backdrop-red) 0 24%, transparent 74%), radial-gradient(18% 22% at 12% 90%, var(--qg-backdrop-red) 0 16%, transparent 70%);
  --qg-glass-thick: #141c2d4d;
  --qg-rim: inset 2.5px 2.5px 1px -1.5px var(--qg-glass-rim), inset -2.5px -2.5px 1px -1.5px var(--qg-glass-rim-low), inset 0 0 0 1px rgba(255, 255, 255, 0.12), inset 0 0 7px 2px rgba(255, 255, 255, 0.06), inset 0 -24px 30px -26px rgba(255, 255, 255, 0.22), inset 0 22px 26px -26px rgba(0, 0, 0, 0.5);
  --qg-glass-regular: #141c2d4d;
  --qg-glass-thin: #ffffff0f;
  --qg-glass-navy: #2b416a99;
  --qg-glass-solid: #182032;
  --qg-glass-navy-solid: #2b416a;
  --qg-glass-edge: #ffffff33;
  --qg-glass-stroke: #ffffff1f;
  --qg-glass-rim: #ffffff99;
  --qg-glass-rim-low: #ffffff33;
  --qg-glass-sheen: #ffffff1f;
  --qg-glass-frost: #0d1320e0;
  --qg-glass-frost-navy: #141e33d9;
  --qg-glass-primary: #b3c4e6e0;
  --qg-glass-accent: #d03530e0;
  --qg-ink: #f3f5f9;
  --qg-ink-muted: #cdd3df;
  --qg-on-glass-navy-muted: #c9d3e6;
  --qg-primary: #b3c4e6;
  --qg-on-primary: #121a2a;
  --qg-primary-ink: #bccbea;
  --qg-primary-soft: #25334f;
  --qg-accent: #d03530;
  --qg-accent-ink: #ff7a70;
  --qg-accent-soft: #3f1416;
  --qg-success: #6fd0da;
  --qg-success-ink: var(--qg-success);
  --qg-success-soft: #12333a;
  --qg-warning: #f2c14e;
  --qg-warning-soft: #3a2f10;
  --qg-danger: #ff8c42;
  --qg-danger-soft: #42200d;
  --qg-field-stroke: #8794ab;
  --qg-shadow-glass: 0 1px 2px #00000059, 0 10px 28px #00000073;
  --qg-shadow-float: 0 2px 6px #00000066, 0 18px 44px #0000008c;
  --qg-glass-highlight: inset 0 1px 0 #ffffff33, inset 0 0 0 1px #ffffff14;
  --qg-focus-dark: #f3f5f9;
  --qg-focus-light: #0d1320;
  --qg-glass-volume: inset 0 2px 1px #ffffff66, inset 0 -10px 16px #ffffff1f, inset 0 -2px 4px #00000073, inset 8px 0 14px #ffffff0d, 0 12px 26px #0000008c, 0 3px 6px #00000066;
  --qg-fill-volume: inset 0 2px 1px #ffffff4d, inset 0 -2px 4px #00000073, 0 12px 26px #0000008c, 0 3px 6px #00000066;
  --qg-glass-deep: #141c2db8;
  --qg-field-fill: rgba(20, 28, 45, 0.55);
  --qg-inner: rgba(255, 255, 255, 0.05);
  --qg-hero-btn: #b3c4e6e0;
  --qg-hero-btn-ink: #121a2a;
  --qg-on-success: #0d1320;
  --solid-2: #1f2a40;
  --text-4: rgba(243, 245, 249, 0.38);
  --fill: rgba(255, 255, 255, 0.08);
  --fill-2: rgba(255, 255, 255, 0.12);
  --fill-3: rgba(255, 255, 255, 0.18);
  --accent-press: #c9d6f0;
  --accent-fill-press: #c9d6f0;
  --accent: #bccbea;
  --accent-ink: #bccbea;
  --accent-soft: var(--qg-primary-soft);
  --accent-fill: var(--qg-primary);
  --on-accent: var(--qg-on-primary);
  --brand: var(--qg-primary);
  --brand-ink: #bccbea;
  --brand-soft: var(--qg-primary-soft);
  --orange-fill: #f2c14e;
  --red: #ff9a92; /* overdue and late as words: holds 4.5:1 on dark glass over the red */
  --orange: var(--qg-warning);
  --yellow: var(--qg-warning);
  --purple: #e2b8fa;
}
```

### `src/styles/liquid.css` — glass strength (lines 322–332)
```css
/* src/styles/liquid.css lines 322-332 */
/* Settings > Appearance > Glass: Clear lets more colour through, Tinted is frostier. */
/* Clear is truly clear (the team's choice, 3 Dec): more colour through, some small grey text reads
   less easily. Default and Tinted keep every text at 4.5:1. */
:root[data-look="liquid"][data-glass="clear"] { --qg-glass-thick: #ffffff59; }
:root[data-look="liquid"][data-glass="tinted"] { --qg-glass-thick: #ffffffb8; }
:root[data-look="liquid"][data-theme="dark"][data-glass="clear"] { --qg-glass-thick: #141c2d33; }
:root[data-look="liquid"][data-theme="dark"][data-glass="tinted"] { --qg-glass-thick: #141c2d73; }
@media (prefers-color-scheme: dark) {
  :root[data-look="liquid"]:not([data-theme="light"])[data-glass="clear"] { --qg-glass-thick: #141c2d33; }
  :root[data-look="liquid"]:not([data-theme="light"])[data-glass="tinted"] { --qg-glass-thick: #141c2d73; }
}
```

### `src/styles/liquid.css` — stage, thick glass cards, page-head glass, navy hero (lines 334–455)
```css
/* src/styles/liquid.css lines 334-455 */
/* ================================================================ the stage */
:root[data-look="liquid"] { background: var(--qg-canvas); }
:root[data-look="liquid"] body { background: transparent; }
:root[data-look="liquid"] .wallpaper { background: var(--qg-canvas); overflow: hidden; }
:root[data-look="liquid"] :is(.wallpaper, .auth-photo)::before,
:root[data-look="liquid"] :is(.wallpaper, .auth-photo)::after {
  content: "";
  position: absolute;
  inset: -15%;
  pointer-events: none;
  will-change: transform;
}
:root[data-look="liquid"] :is(.wallpaper, .auth-photo)::before {
  background: var(--qg-stage-a);
  animation: qg-drift-a 38s ease-in-out infinite alternate;
}
:root[data-look="liquid"] :is(.wallpaper, .auth-photo)::after {
  background: var(--qg-stage-b);
  animation: qg-drift-b 52s ease-in-out infinite alternate;
}
@keyframes qg-drift-a {
  0% { transform: translate3d(0, 0, 0) rotate(0deg) scale(1); }
  50% { transform: translate3d(5%, 4%, 0) rotate(7deg) scale(1.07); }
  100% { transform: translate3d(-4%, 6%, 0) rotate(-5deg) scale(1.03); }
}
@keyframes qg-drift-b {
  0% { transform: translate3d(0, 0, 0) rotate(0deg) scale(1); }
  50% { transform: translate3d(-6%, -3%, 0) rotate(-9deg) scale(1.08); }
  100% { transform: translate3d(4%, -5%, 0) rotate(6deg) scale(1.02); }
}
@media (prefers-reduced-motion: reduce) {
  :root[data-look="liquid"] :is(.wallpaper, .auth-photo)::before,
  :root[data-look="liquid"] :is(.wallpaper, .auth-photo)::after { animation: none; }
}
/* The sign-in screen stands on the same stage: the system keeps photos off it. */
:root[data-look="liquid"] .auth-photo { background: var(--qg-canvas); }
:root[data-look="liquid"] .auth-photo :is(.img, .shade) { display: none; }

/* ================================================================ thick glass: everything people read */
:root[data-look="liquid"] :is(.glass, .glass-strong, .solid, .group, .banner, .board-card, .files, .dl-card, .hs-tile, .vo-card, .boq-card, .du-task, .trk-home-link, .reg-cat, .tb-card, .page-head, .section-title, .chat-day, .page > .empty, .fold, .td-crumb, .group-title, .du-section-head, .page .du-none, .group-foot, .vl-pkg-h, .view-head > .faint, .empty:not(:is(.glass, .glass-strong, .solid, .group, .sheet, .ctx-menu, .card, .page-head) .empty)):not(.lg, .sheet, .ctx-menu, .chat-pane, .table-wrap, .tabbar, .topbar-glass, .composer, .home-title, .pp-hero, .project-hero) {
  background-color: var(--qg-glass-thick);
  background-image: var(--qg-sheen);
  -webkit-backdrop-filter: var(--qg-glass-filter);
  backdrop-filter: var(--qg-glass-filter);
  box-shadow: var(--qg-rim), var(--qg-glass-highlight), var(--qg-shadow-glass);
  border-color: transparent;
  color: var(--qg-ink);
  text-shadow: var(--qg-halo);
}
/* Never glass on glass: a panel inside a card is a quiet tint of the card. */
:root[data-look="liquid"] :is(.glass, .glass-strong, .solid, .group, .sheet, .ctx-menu, .page-head) :is(.glass, .glass-strong, .solid, .group, .banner, .board-card, .files, .dl-card, .hs-tile, .vo-card, .boq-card, .du-task, .tb-card, .fold):not(.chat-pane, .table-wrap, .composer) {
  background-color: var(--qg-inner);
  background-image: none;
  -webkit-backdrop-filter: none;
  backdrop-filter: none;
  box-shadow: inset 0 0 0 1px var(--qg-glass-stroke);
}
/* Long tables and the chat pane stay on solid glass: faster to scroll, and the figures stay crisp. */
:root[data-look="liquid"] :is(.chat-pane, .table-wrap) { background-color: var(--qg-glass-solid); text-shadow: none; }
/* The open chat on a phone fills the screen: solid glass there too, not the stage colour. */
:root[data-look="liquid"] .chats-page.chat-open .chat-pane { background: var(--qg-glass-solid); }
/* Full-screen file tools keep a quiet blue-grey desk under the pages, so drawings and loading
   messages read clearly; the stage colours stay behind the app. */
:root[data-look="liquid"] :is(.file-screen, .dwg-cover) { background: var(--qg-desk); }
:root[data-look="liquid"] :is(.pdf-editor, .img-editor) { background: color-mix(in srgb, var(--qg-desk) 82%, #8a96ad 18%); }

/* Page titles and the labels between cards sit on glass too, never straight on the stage. */
:root[data-look="liquid"] .page-head { padding: 14px 16px; border-radius: var(--r-xl); margin: 2px 0 16px; }
:root[data-look="liquid"] .section-title { width: fit-content; padding: 4px 12px; border-radius: 999px; margin-left: 4px; color: var(--qg-ink-muted); }
:root[data-look="liquid"] .chat-day { border-radius: 999px; color: var(--qg-ink-muted); }
:root[data-look="liquid"] .group-title { width: fit-content; padding: 4px 12px; border-radius: 999px; color: var(--qg-ink-muted); }
:root[data-look="liquid"] .vl-pkg-h { width: fit-content; padding: 4px 12px; border-radius: 999px; color: var(--qg-ink-muted); }
:root[data-look="liquid"] .view-head > .faint { padding: 4px 12px; border-radius: 999px; color: var(--qg-ink-muted); }
:root[data-look="liquid"] .group-foot { padding: 8px 14px; border-radius: var(--r); color: var(--qg-ink-muted); }
/* Settings > Appearance: the glass preview shows the same navy and red stage. */
:root[data-look="liquid"] .ap-glass-art {
  background:
    radial-gradient(35% 70% at 100% 0%, var(--qg-backdrop-red) 0 28%, transparent 76%),
    radial-gradient(90% 140% at 15% 15%, var(--qg-backdrop-navy) 0 50%, transparent 88%),
    radial-gradient(80% 100% at 55% 115%, var(--qg-backdrop-navy) 0 35%, transparent 80%),
    var(--qg-canvas);
}
:root[data-look="liquid"] .ap-glass-art::after { content: "QS Team · Northcroft"; color: rgba(255, 255, 255, 0.92); text-shadow: 0 1px 8px rgba(13, 19, 32, 0.45); }
:root[data-look="liquid"] .du-section-head { padding: 8px 14px; border-radius: var(--r); }
:root[data-look="liquid"] .page .du-none { width: fit-content; padding: 6px 12px; border-radius: 999px; }
:root[data-look="liquid"] .td-crumb { padding: 4px 12px; border-radius: 999px; color: var(--qg-ink-muted); width: fit-content; }
:root[data-look="liquid"] .empty:not(:is(.glass, .glass-strong, .solid, .group, .sheet, .ctx-menu, .card, .page-head) .empty) { border-radius: var(--r-lg); }
:root[data-look="liquid"] .page-head :is(p, .sub, .muted) { color: var(--qg-ink-muted); }

/* ================================================================ the navy hero: one per screen */
/* :not(.qg-x) lifts it level with the card rules in calm.css and depth.css (it comes later, so it wins). */
:root[data-look="liquid"] :is(.home-title, .pp-hero, .project-hero):not(.qg-x) {
  background-color: var(--qg-glass-navy);
  background-image: linear-gradient(180deg, rgba(255, 255, 255, 0.16) 0%, transparent 46%);
  -webkit-backdrop-filter: var(--qg-glass-filter);
  backdrop-filter: var(--qg-glass-filter);
  box-shadow: var(--qg-rim), var(--qg-glass-highlight), var(--qg-shadow-glass);
  color: var(--qg-on-glass-navy);
  text-shadow: var(--qg-halo-navy);
  border-radius: var(--r-xl);
}
:root[data-look="liquid"] .home-title { padding: 18px 18px 18px 20px; }
/* Inside the hero the app's text tokens point at the navy-glass colours, so every word follows. */
:root[data-look="liquid"] :is(.home-title, .pp-hero, .project-hero) {
  --text: var(--qg-on-glass-navy);
  --text-2: var(--qg-on-glass-navy-muted);
  --text-3: var(--qg-on-glass-navy-muted);
  --accent: var(--qg-on-glass-navy);
  --accent-ink: var(--qg-on-glass-navy);
}
:root[data-look="liquid"] :is(.home-title, .pp-hero, .project-hero) :is(h1, h2, h3, .hc-date) { color: var(--qg-on-glass-navy); }
:root[data-look="liquid"] :is(.home-title, .pp-hero, .project-hero) :is(.hc-line, .pp-who > p, .pp-who > span, .facts) { color: var(--qg-on-glass-navy-muted); }
/* WhatsApp keeps its own green with dark words. */
:root[data-look="liquid"] :is(.home-title, .pp-hero, .project-hero) .wa.button,
:root[data-look="liquid"] :is(.home-title, .pp-hero, .project-hero) .wa.button * { color: #062b1d; text-shadow: none; }
:root[data-look="liquid"] :is(.home-title, .pp-hero, .project-hero) :is(.pill, .btn, .icon-btn, .avatar, img) { text-shadow: none; }
/* On the navy hero the main button is light glass, so it still stands out from the navy. */
:root[data-look="liquid"] :is(.home-title, .pp-hero, .project-hero) .btn.primary { background-color: var(--qg-hero-btn); color: var(--qg-hero-btn-ink); }
:root[data-look="liquid"] :is(.home-title, .pp-hero, .project-hero) .btn.primary :is(svg, span) { color: var(--qg-hero-btn-ink); }
:root[data-look="liquid"] :is(.home-title, .pp-hero, .project-hero) :is(.btn:not(.primary), .icon-btn) { background-color: rgba(8, 14, 28, 0.34); color: #fff; box-shadow: var(--qg-fill-volume); }
:root[data-look="liquid"] :is(.home-title, .pp-hero, .project-hero) :is(.btn:not(.primary), .icon-btn) :is(svg, span) { color: #fff; }

```

### `src/styles/liquid.css` — floating glass bars, menus and sheets (lines 468–490)
```css
/* src/styles/liquid.css lines 468-490 */
/* ================================================================ floating glass: bars */
:root[data-look="liquid"]:not([data-solid="true"]) :is(.sidebar, .tabbar, .tab-search, .topbar-glass, .toast, .update-bar, .mention-menu, .search-panel, .lg) {
  background-color: var(--qg-glass-thick);
  background-image: var(--qg-sheen);
  -webkit-backdrop-filter: var(--qg-glass-filter);
  backdrop-filter: var(--qg-glass-filter);
  box-shadow: var(--qg-rim), var(--qg-glass-highlight), var(--qg-shadow-float);
  border-color: transparent;
  text-shadow: var(--qg-halo);
}
/* ---- menus and sheets: the deepest glass */
:root[data-look="liquid"]:not([data-solid="true"]) :is(.ctx-menu, .sheet) {
  background-color: var(--qg-glass-deep);
  background-image: var(--qg-sheen);
  -webkit-backdrop-filter: var(--qg-blur-deep);
  backdrop-filter: var(--qg-blur-deep);
  box-shadow: inset 2px 2px 1px -1px var(--qg-glass-rim), inset -2px -2px 1px -1px var(--qg-glass-rim-low), var(--qg-glass-highlight), var(--qg-shadow-float);
  border-color: transparent;
  color: var(--qg-ink);
  text-shadow: var(--qg-halo);
}
:root[data-look="liquid"] .sheet { border-radius: var(--r-xl); }
:root[data-look="liquid"] .ctx-menu { border-radius: 22px; padding: 6px; min-width: 220px; }
```

### `src/styles/liquid.css` — sidebar, tab bar, buttons, icon buttons, segmented/tabs, fields, pills, type, focus (lines 505–674)
Not reproduced: lens-edge SVG filter for Chromium (456–466), context-menu details (491–503), Reduce Transparency solid fallbacks (676–711: every glass surface → `--qg-glass-solid`, hero → `--qg-glass-navy-solid`, stage hidden).
```css
/* src/styles/liquid.css lines 505-674 */
/* ---- sidebar (computer): the selected section is navy glass, like the selected tab */
:root[data-look="liquid"] .nav a { color: var(--qg-ink); border-radius: 999px; }
:root[data-look="liquid"] .nav a svg { color: var(--qg-ink-muted); }
:root[data-look="liquid"] .nav a:hover { background: var(--fill); }
:root[data-look="liquid"] .nav a.active {
  background-color: var(--qg-glass-primary);
  box-shadow: var(--qg-glass-volume);
  color: var(--qg-on-primary);
  text-shadow: none;
}
:root[data-look="liquid"] .nav a.active svg { color: var(--qg-on-primary); }
:root[data-look="liquid"] :is(.nav-label, .sidebar-user .meta span, .brand small) { color: var(--qg-ink-muted); }
:root[data-look="liquid"] .nav-search { background-color: var(--qg-field-fill); box-shadow: inset 0 0 0 1.5px var(--qg-field-stroke); border-radius: 999px; color: var(--qg-ink-muted); }

/* ---- tab bar: the selected tab is navy glass; search is a round button of clear glass */
:root[data-look="liquid"] .tabbar a { color: var(--qg-ink-muted); font-size: 12px; font-weight: 500; }
:root[data-look="liquid"] .tabbar a.active {
  background-color: var(--qg-glass-primary);
  box-shadow: var(--qg-glass-volume);
  color: var(--qg-on-primary);
  font-weight: 700;
  text-shadow: none;
}
:root[data-look="liquid"] :is(.tabbar .dot, .nav .count, .bar-dot) { background: var(--qg-accent); color: var(--qg-on-accent); text-shadow: none; }
:root[data-look="liquid"]:not([data-solid="true"]) .tab-search { box-shadow: var(--qg-glass-volume), var(--qg-shadow-float); color: var(--qg-ink); }

/* ================================================================ buttons: puffy clay-soft glass capsules */
:root[data-look="liquid"] .btn {
  border-radius: 999px;
  background-color: var(--qg-glass-thick);
  -webkit-backdrop-filter: blur(12px) saturate(200%);
  backdrop-filter: blur(12px) saturate(200%);
  box-shadow: var(--qg-glass-volume);
  color: var(--qg-ink);
  font-weight: 600;
  transition: transform 0.32s cubic-bezier(0.3, 1.6, 0.5, 1), filter 0.16s ease;
}
:root[data-look="liquid"] .btn svg { color: currentColor; }
:root[data-look="liquid"] .btn:hover:not(:disabled) { filter: brightness(1.05); }
:root[data-look="liquid"] .btn:active:not(:disabled) { transform: scale(1.04, 0.94); transition-duration: 0.12s; }
:root[data-look="liquid"] :is(.btn.primary, .btn.brand) { background-color: var(--qg-glass-primary); color: var(--qg-on-primary); text-shadow: none; box-shadow: var(--qg-fill-volume); }
:root[data-look="liquid"] :is(.btn.primary, .btn.brand):hover:not(:disabled) { background-color: var(--qg-glass-primary); }
:root[data-look="liquid"] .btn.success { background-color: var(--qg-success); color: var(--qg-on-success); text-shadow: none; }
:root[data-look="liquid"] .btn.danger { background-color: var(--qg-accent-soft); color: var(--qg-accent-ink); }
:root[data-look="liquid"] .btn.warn { background-color: var(--qg-warning-soft); color: var(--qg-warning); }
:root[data-look="liquid"] :is(.btn.ghost, .btn.plain) {
  background-color: transparent;
  -webkit-backdrop-filter: none;
  backdrop-filter: none;
  box-shadow: none;
  color: var(--qg-primary-ink);
}
@media (pointer: coarse) {
  :root[data-look="liquid"] .btn { height: 44px; padding: 0 20px; }
  :root[data-look="liquid"] .btn.small { height: 36px; padding: 0 16px; }
  :root[data-look="liquid"] .btn.large { height: 50px; padding: 0 24px; }
}
@media (pointer: fine) {
  :root[data-look="liquid"] .btn { height: 38px; padding: 0 18px; }
  :root[data-look="liquid"] .btn.small { height: 32px; padding: 0 14px; }
  :root[data-look="liquid"] .btn.large { height: 46px; padding: 0 22px; }
}
/* Round icon buttons: clear glass. */
:root[data-look="liquid"] :is(.icon-btn:not(.plain), .bar-btn) {
  background-color: var(--qg-glass-thick);
  -webkit-backdrop-filter: blur(12px) saturate(190%);
  backdrop-filter: blur(12px) saturate(190%);
  box-shadow: var(--qg-glass-volume);
  color: var(--qg-ink);
}
:root[data-look="liquid"] .fab { background-color: var(--qg-glass-primary); color: var(--qg-on-primary); box-shadow: var(--qg-glass-volume), var(--qg-shadow-float); text-shadow: none; }
:root[data-look="liquid"] .fab svg { color: var(--qg-on-primary); }

/* ================================================================ segmented controls: the chosen one in red glass */
:root[data-look="liquid"] :is(.tabs, .segmented, .view-toggle) {
  background-color: var(--qg-glass-thick);
  -webkit-backdrop-filter: var(--qg-glass-filter);
  backdrop-filter: var(--qg-glass-filter);
  box-shadow: var(--qg-rim), var(--qg-glass-highlight), var(--qg-shadow-glass);
  padding: 4px;
  gap: 4px;
  text-shadow: var(--qg-halo);
}
:root[data-look="liquid"] :is(.tabs, .segmented, .view-toggle) :is(a, button) { color: var(--qg-ink); font-weight: 600; font-size: var(--t-sub); }
:root[data-look="liquid"] :is(.tabs, .segmented, .view-toggle) :is(a, button):is(.active, [aria-selected="true"], [aria-pressed="true"]) {
  background-color: var(--qg-accent);
  box-shadow: var(--qg-fill-volume);
  color: var(--qg-on-accent);
  text-shadow: none;
}
:root[data-look="liquid"] :is(.tabs, .segmented, .view-toggle) :is(a, button):is(.active, [aria-selected="true"], [aria-pressed="true"]) :is(em, .count, span, svg) { color: var(--qg-on-accent); }
/* Inside a card the track is a quiet tint, not a second pane of glass. */
:root[data-look="liquid"] :is(.glass, .solid, .group, .sheet, .page-head) :is(.tabs, .segmented, .view-toggle) {
  background-color: var(--fill);
  -webkit-backdrop-filter: none;
  backdrop-filter: none;
  box-shadow: none;
}

/* ================================================================ fields: capsules with a visible edge */
:root[data-look="liquid"] :is(.input, .select) { border-radius: 999px; }
:root[data-look="liquid"] .textarea { border-radius: var(--r); }
:root[data-look="liquid"] :is(.input, .select, .textarea, .search-field) {
  background-color: var(--qg-field-fill);
  box-shadow: inset 0 0 0 1.5px var(--qg-field-stroke), 0 0 0 1px var(--qg-glass-edge);
  color: var(--qg-ink);
  text-shadow: none;
}
:root[data-look="liquid"] .search-field { height: 44px; }
:root[data-look="liquid"] .search-field > svg { color: var(--qg-ink-muted); }
:root[data-look="liquid"] ::placeholder { color: var(--qg-ink-muted); }
:root[data-look="liquid"] :is(.input, .select, .textarea):focus,
:root[data-look="liquid"] .search-field:focus-within {
  box-shadow: inset 0 0 0 1.5px var(--qg-field-stroke), 0 0 0 2px var(--qg-focus-light), 0 0 0 4px var(--qg-focus-dark);
}
:root[data-look="liquid"]:not([data-solid="true"]) .composer.composer {
  background-color: var(--qg-field-fill);
  box-shadow: inset 0 0 0 1.5px var(--qg-field-stroke), 0 0 0 1px var(--qg-glass-edge);
  border-radius: 26px;
}
:root[data-look="liquid"]:not([data-solid="true"]) .composer.composer:focus-within { box-shadow: inset 0 0 0 1.5px var(--qg-field-stroke), 0 0 0 2px var(--qg-focus-light), 0 0 0 4px var(--qg-focus-dark); }

/* ================================================================ badges and pills: no frost inside a fill */
/* Browsers give buttons no text shadow of their own; on glass they take the frost like everything else
   (the filled ones turn it off again below). */
:root[data-look="liquid"] :is(button, a) { text-shadow: inherit; }
:root[data-look="liquid"] :is(.pill, .prio, .badge, .chip, .count, .dot, .avatar, .proj-tile, .tr-flag, .vl-chip, .early-badge, .react-btn, .rx-chip) { text-shadow: none; }
/* Table headers (some are coloured bands with white words) and anything with its own painted fill keep
   crisp text: the white frost would haze white words on a dark fill. */
:root[data-look="liquid"] :is(th, [style*="background"]) { text-shadow: none; }
:root[data-look="liquid"] .pill { height: 24px; padding: 0 10px; font-size: 12px; font-weight: 500; }
:root[data-look="liquid"] .pill.blue { background: var(--qg-primary-soft); color: var(--qg-primary-ink); }
:root[data-look="liquid"] .pill.gray { background: var(--qg-primary-soft); color: var(--qg-ink); }
:root[data-look="liquid"] :is(.pill.green, .pill.teal) { background: var(--qg-success-soft); color: var(--qg-success); }
:root[data-look="liquid"] :is(.pill.orange, .pill.yellow) { background: var(--qg-warning-soft); color: var(--qg-warning); }
:root[data-look="liquid"] .pill.red { background: var(--qg-accent-soft); color: var(--qg-accent-ink); }
:root[data-look="liquid"] .vl-chip { border-radius: 999px; }
:root[data-look="liquid"] .vl-chip.on { background: var(--qg-accent); color: var(--qg-on-accent); box-shadow: var(--qg-fill-volume); }
:root[data-look="liquid"] .vl-chip.on :is(em, span) { color: var(--qg-on-accent); }
:root[data-look="liquid"] .wk-chip.on { background: var(--qg-accent); color: var(--qg-on-accent); box-shadow: var(--qg-fill-volume); text-shadow: none; }

/* Days from the next or last month: quieter, still readable. */
:root[data-look="liquid"] .cal .day.other { opacity: 1; }
:root[data-look="liquid"] .cal .day.other .d { color: var(--qg-ink-muted); font-weight: 400; }

/* My own bubbles are the navy fill: their words follow its label colour (dark words on the light navy in dark mode). */
:root[data-look="liquid"] .msg.mine .bubble { color: var(--on-accent); text-shadow: none; }
:root[data-look="liquid"] .msg.mine .bubble :is(.mention, .quote b, .who, .fwd-label) { color: inherit; }
:root[data-look="liquid"] .msg.mine .bubble .quote { background: color-mix(in srgb, currentColor 14%, transparent); border-left-color: currentColor; }
/* Times in chat bubbles and the chat list at full strength (they were faded to 62%). */
:root[data-look="liquid"] .bubble .when { opacity: 1; color: var(--qg-ink-muted); }
:root[data-look="liquid"] .bubble.mine .when, :root[data-look="liquid"] .msg.mine .bubble .when { color: inherit; opacity: 0.9; }
:root[data-look="liquid"] .chat-item .time { color: var(--qg-ink-muted); }

:root[data-look="liquid"] .du-quick button { color: var(--qg-ink); }

/* ================================================================ type: the system's sizes, compact tables on a computer */
:root[data-look="liquid"] .card-head :is(h2, h3) { font-size: 17px; font-weight: 600; }
:root[data-look="liquid"] .card-head :is(h2, h3) > svg:first-child { color: var(--qg-primary-ink); }
:root[data-look="liquid"] :is(.page-head, .home-title) h1 { font-size: 34px; line-height: 41px; letter-spacing: -0.01em; }
:root[data-look="liquid"] .task-row .t { font-size: 17px; }
@media (pointer: fine) and (min-width: 900px) {
  :root[data-look="liquid"] :is(.table, .table-wrap) { font-size: 13.5px; }
}
:root[data-look="liquid"] svg.lucide { stroke-width: 1.75; }

/* ================================================================ keyboard focus: two tones, one always 3:1
   (the outer ring is dark on light glass and light on dark glass; fields add the inner one) */
:root[data-look="liquid"] :focus-visible { outline: 2px solid var(--qg-focus-dark); outline-offset: 2px; }
:root[data-look="liquid"] :is(.home-title, .pp-hero, .project-hero) :focus-visible { outline-color: #fff; }
```

### `src/styles/core.css` — base tokens (lines 1–144)
These are the pre-liquid defaults (Apple-system values). Under `data-look="liquid"` most colour, radius and type tokens are overridden by the liquid blocks above; still live from here: `--font*`, `--t-title2/3`, `--sidebar-w`, `--tabbar-h`, `--topbar-h`, `--pad`, `--row-y`, safe-area vars, easing/springs, `--navy`, `--northcroft-red`, `--on-navy*`, `--indigo`, `--pink`, `--gray`, `--*-fill` brights, `--glass*` (used by the few floating parts liquid doesn't restyle).
```css
/* src/styles/core.css lines 1-144 */
/* Northcroft design system, Apple standard (iOS 26 and 27, Liquid Glass).
 *
 * One look for the whole app, the website and the iPhone app alike, in Light, Dark or Automatic:
 *   - content sits on calm, solid surfaces (white cards on light grey, dark grey on black), the way
 *     Apple's own apps do it; nothing busy behind it
 *   - Liquid Glass is kept for the layer that floats above the content: the tab bar, the top bar,
 *     the side menu, sheets, menus, toasts and floating buttons. It's see-through, catches the
 *     light along its top edge and has the slightly darker rim of iOS 27
 *   - one accent colour (Apple blue) for anything you can tap; colour otherwise only where it means
 *     something (late is red, done is green)
 *   - Apple's type sizes (34 large titles, 17 headlines, 15 body on phones) and the system font
 *   - capsule buttons, round icon buttons, inset grouped lists with hairline separators
 * Settings > Appearance adds: Glass (Clear, Default, Tinted, like iOS 27's slider), text size and
 * list density. "Reduce transparency" there (data-solid) turns the glass solid.
 * Loaded first; page styles (tasks.css, chats.css, ...) build on these tokens. */

/* ================================================================== tokens */
:root {
  color-scheme: light;
  --font: -apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro", "Inter", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  --font-display: -apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro", "Inter", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  --font-rounded: ui-rounded, "SF Pro Rounded", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;

  /* Backgrounds (systemGroupedBackground and friends) */
  --bg: #f2f2f7;
  --solid: #ffffff;
  --solid-2: #f2f2f7;
  --solid-3: #e5e5ea;
  --solid-border: rgba(60, 60, 67, 0.07);

  /* Labels */
  --text: #000000;
  --text-2: rgba(60, 60, 67, 0.64);
  --text-3: rgba(60, 60, 67, 0.46);
  --text-4: rgba(60, 60, 67, 0.24);
  --separator: rgba(60, 60, 67, 0.17);
  --fill: rgba(118, 118, 128, 0.12);
  --fill-2: rgba(120, 120, 128, 0.2);
  --fill-3: rgba(120, 120, 128, 0.28);
  /* Edge of text fields, lists and search boxes: 3:1 against white and the grey page (3.6:1 and 3.2:1). */
  --field-edge: #858589;

  /* The accent: Apple blue, for everything you can tap. The Northcroft navy that's standard now
     (and the Apple blue choice) is set in styles/depth.css. */
  --accent: #007aff;
  --accent-press: #0062cc;
  --accent-soft: rgba(0, 122, 255, 0.12);
  --on-accent: #ffffff;
  --brand: var(--accent);
  --brand-ink: var(--accent);
  --brand-soft: var(--accent-soft);
  --nav-active: var(--accent);
  /* Northcroft's own colours, for the Northcroft accent */
  --navy: #012061;
  --northcroft-red: #e8343e;
  /* Dark glass bars over photos and files (the file viewer's header), in every appearance */
  --on-navy: #ffffff;
  --on-navy-2: rgba(255, 255, 255, 0.72);
  --on-navy-3: rgba(255, 255, 255, 0.5);
  --on-navy-fill: rgba(255, 255, 255, 0.16);
  --on-navy-active: rgba(255, 255, 255, 0.24);
  --navy-glass: rgba(28, 28, 30, 0.72);
  --navy-solid: #1c1c1e;

  /* Meaning colours: text-safe shades for words, bright ones for fills */
  --green: #248a3d;
  --green-fill: #34c759;
  --green-soft: rgba(52, 199, 89, 0.16);
  --orange: #c93400;
  --orange-fill: #ff9500;
  --orange-soft: rgba(255, 149, 0, 0.16);
  --red: #d70015;
  --red-fill: #ff3b30;
  --red-soft: rgba(255, 59, 48, 0.12);
  --brand-red: #ff3b30;
  --brand-red-2: #d70015;
  --brand-red-soft: rgba(255, 59, 48, 0.12);
  --purple: #8944ab;
  --purple-fill: #af52de;
  --purple-soft: rgba(175, 82, 222, 0.14);
  --teal: #0071a4;
  --teal-fill: #30b0c7;
  --teal-soft: rgba(48, 176, 199, 0.15);
  --yellow: #a05a00;
  --yellow-fill: #ffcc00;
  --yellow-soft: rgba(255, 204, 0, 0.22);
  --indigo: #5856d6;
  --pink: #ff2d55;
  --gray: #8e8e93;

  /* Liquid Glass. --glass-alpha is set by Settings > Appearance > Glass. */
  --glass-alpha: 0.6;
  --glass-rgb: 255, 255, 255;
  --glass: rgba(var(--glass-rgb), var(--glass-alpha));
  --glass-strong: rgba(var(--glass-rgb), calc(var(--glass-alpha) + 0.2));
  --glass-blur: blur(22px) saturate(190%) brightness(1.04);
  --glass-border: rgba(255, 255, 255, 0.62);
  --glass-edge: rgba(255, 255, 255, 0.95);
  --glass-shade: rgba(0, 0, 0, 0.07);
  --glass-sheen: linear-gradient(180deg, rgba(255, 255, 255, 0.22), rgba(255, 255, 255, 0) 42%);
  --glass-shadow: 0 10px 34px rgba(0, 0, 0, 0.12), 0 1px 4px rgba(0, 0, 0, 0.06);
  --glass-lens: rgba(255, 255, 255, 0.72);
  --scrim: rgba(0, 0, 0, 0.22);

  /* Shapes */
  --r-xl: 30px;
  --r-lg: 22px;
  --r: 14px;
  --r-sm: 10px;
  --r-xs: 7px;

  /* Type (Apple's sizes on iPhone; a step smaller on computers) */
  --t-large: 34px;
  --t-title1: 28px;
  --t-title2: 22px;
  --t-title3: 20px;
  --t-headline: 17px;
  --t-body: 16px;
  --t-sub: 15px;
  --t-foot: 13px;
  --t-cap: 12px;
  --t-cap2: 11px;

  /* Layout */
  --sidebar-w: 264px;
  --tabbar-h: 64px;
  --topbar-h: 52px;
  --pad: 16px;
  --row-y: 11px;
  /* iPhone: env(). Android: Capacitor also sends --safe-area-inset-* (SystemBars), whichever is set. */
  --safe-top: max(env(safe-area-inset-top, 0px), var(--safe-area-inset-top, 0px));
  --safe-bottom: max(env(safe-area-inset-bottom, 0px), var(--safe-area-inset-bottom, 0px));

  /* Motion */
  --ease: cubic-bezier(0.2, 0.8, 0.2, 1);
  --spring: cubic-bezier(0.34, 1.36, 0.64, 1);
  --spring-soft: cubic-bezier(0.22, 1.12, 0.36, 1);
}
@supports (transition-timing-function: linear(0, 1)) {
  :root {
    --spring: linear(0, 0.06 2.6%, 0.24 6.1%, 0.83 17.6%, 1.03 24%, 1.08 28.4%, 1.07 33.6%, 1.01 44%, 0.99 52.7%, 1);
    --spring-soft: linear(0, 0.13 5%, 0.47 13%, 0.86 25%, 1.01 35%, 1.03 42%, 1.01 55%, 1);
  }
}
```

### `src/styles/core.css` — dark overrides, glass strength, density, desktop type (lines 202–277)
The `@media (prefers-color-scheme: dark)` copy at lines 146–201 is identical to the `[data-theme="dark"]` block and is omitted.
```css
/* src/styles/core.css lines 202-277 */
:root[data-theme="dark"] {
  color-scheme: dark;
  --bg: #000000;
  --solid: #1c1c1e;
  --solid-2: #2c2c2e;
  --solid-3: #3a3a3c;
  --solid-border: rgba(255, 255, 255, 0.06);
  --text: #ffffff;
  --text-2: rgba(235, 235, 245, 0.64);
  --text-3: rgba(235, 235, 245, 0.44);
  --text-4: rgba(235, 235, 245, 0.2);
  --separator: rgba(84, 84, 88, 0.6);
  --fill: rgba(118, 118, 128, 0.24);
  --fill-2: rgba(120, 120, 128, 0.34);
  --fill-3: rgba(120, 120, 128, 0.44);
  --field-edge: #7c7c80;
  --accent: #0a84ff;
  --accent-press: #409cff;
  --accent-soft: rgba(10, 132, 255, 0.22);
  --green: #30d158;
  --green-fill: #30d158;
  --green-soft: rgba(48, 209, 88, 0.2);
  --orange: #ff9f0a;
  --orange-fill: #ff9f0a;
  --orange-soft: rgba(255, 159, 10, 0.2);
  --red: #ff453a;
  --red-fill: #ff453a;
  --red-soft: rgba(255, 69, 58, 0.2);
  --brand-red: #ff453a;
  --brand-red-2: #ff6961;
  --brand-red-soft: rgba(255, 69, 58, 0.2);
  --purple: #bf5af2;
  --purple-fill: #bf5af2;
  --purple-soft: rgba(191, 90, 242, 0.22);
  --teal: #40c8e0;
  --teal-fill: #40c8e0;
  --teal-soft: rgba(64, 200, 224, 0.2);
  --yellow: #ffd60a;
  --yellow-fill: #ffd60a;
  --yellow-soft: rgba(255, 214, 10, 0.2);
  --indigo: #5e5ce6;
  --pink: #ff375f;
  --glass-alpha: 0.5;
  --glass-rgb: 34, 34, 37;
  --glass-blur: blur(22px) saturate(170%) brightness(1.08);
  --glass-border: rgba(255, 255, 255, 0.12);
  --glass-edge: rgba(255, 255, 255, 0.26);
  --glass-shade: rgba(0, 0, 0, 0.45);
  --glass-sheen: linear-gradient(180deg, rgba(255, 255, 255, 0.07), rgba(255, 255, 255, 0) 42%);
  --glass-shadow: 0 12px 40px rgba(0, 0, 0, 0.55), 0 1px 4px rgba(0, 0, 0, 0.35);
  --glass-lens: rgba(255, 255, 255, 0.16);
  --scrim: rgba(0, 0, 0, 0.45);
}

/* Glass strength (Settings > Appearance > Glass), like iOS 27's slider. */
:root[data-glass="clear"] { --glass-alpha: 0.32; }
:root[data-glass="tinted"] { --glass-alpha: 0.82; }
@media (prefers-color-scheme: dark) {
  :root[data-glass="clear"]:not([data-theme="light"]) { --glass-alpha: 0.28; }
  :root[data-glass="tinted"]:not([data-theme="light"]) { --glass-alpha: 0.8; }
}
:root[data-theme="dark"][data-glass="clear"] { --glass-alpha: 0.28; }
:root[data-theme="dark"][data-glass="tinted"] { --glass-alpha: 0.8; }

/* List density (Settings > Appearance). */
:root[data-density="compact"] { --row-y: 7px; --pad: 13px; }
:root[data-density="roomy"] { --row-y: 15px; --pad: 18px; }

@media (min-width: 900px) {
  :root {
    --t-large: 30px;
    --t-body: 14.5px;
    --t-sub: 14px;
    --t-headline: 15.5px;
  }
}
```

### `src/styles/core.css` — base elements, wallpaper, base surfaces, reduce motion (lines 279–429)
```css
/* src/styles/core.css lines 279-429 */
/* ================================================================== base */
*,
*::before,
*::after {
  box-sizing: border-box;
}
html {
  -webkit-text-size-adjust: 100%;
  text-size-adjust: 100%;
  background: var(--bg);
}
body {
  margin: 0;
  min-height: 100dvh;
  font-family: var(--font);
  font-size: var(--t-sub);
  line-height: 1.42;
  letter-spacing: -0.008em;
  color: var(--text);
  background: var(--bg);
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  overflow-x: hidden;
  -webkit-tap-highlight-color: transparent;
}
button,
input,
select,
textarea {
  font: inherit;
  color: inherit;
  letter-spacing: inherit;
}
button {
  cursor: pointer;
}
a {
  color: var(--accent);
  text-decoration: none;
}
img {
  max-width: 100%;
  display: block;
}
h1,
h2,
h3,
h4,
p {
  margin: 0;
}
/* Keyboard focus: a solid accent ring, at least 3:1 against the page in light and dark
   (the earlier half-transparent ring measured 2.6:1 on white, too faint to follow). */
:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
::selection {
  background: var(--accent-soft);
}
::placeholder {
  color: var(--text-3);
  opacity: 1;
}

/* The old animated backdrop is gone: content sits on the plain system background. */
.wallpaper {
  position: fixed;
  inset: 0;
  z-index: -1;
  background: var(--bg);
  pointer-events: none;
}
.wallpaper .blob {
  display: none;
}

/* Text size (Settings > Appearance): the page content scales, the bars stay put. */
:root[data-text="s"] .main-inner { zoom: 0.92; }
:root[data-text="l"] .main-inner { zoom: 1.08; }
:root[data-text="xl"] .main-inner { zoom: 1.17; }

/* ================================================================== surfaces */
/* Content: solid, quiet, rounded. `.glass` on a card means "a surface", as before. */
.glass,
.glass-strong,
.solid {
  position: relative;
  background: var(--solid);
  border: 0;
  border-radius: var(--r-lg);
  box-shadow: none;
}
.glass-strong {
  background: var(--solid);
}

/* Liquid Glass: the floating layer (bars, sheets, menus, toasts, floating buttons). */
.lg,
.sidebar,
.topbar-glass,
.tabbar,
.tab-search,
.sheet,
.toast,
.update-bar,
.fab,
.ctx-menu,
.mention-menu,
.search-panel,
.btn.glassy,
.icon-btn.glassy {
  background-color: var(--glass);
  background-image: var(--glass-sheen);
  -webkit-backdrop-filter: var(--glass-blur);
  backdrop-filter: var(--glass-blur);
  border: 0.5px solid var(--glass-border);
  box-shadow:
    inset 0 1px 0.5px var(--glass-edge),
    inset 0 -1px 1px var(--glass-shade),
    0 0 0 0.5px var(--glass-shade),
    var(--glass-shadow);
}
.ctx-menu,
.search-panel,
.mention-menu {
  background-color: var(--glass-strong);
}
/* Sheets and long-press menus hold reading, so they're the frostiest glass: the page behind only tints them. */
.sheet,
.ctx-menu { background-color: rgba(var(--glass-rgb), calc(var(--glass-alpha) * 0.3 + 0.7)); }

/* Reduce transparency (Settings > Appearance): glass turns solid. */
:root[data-solid="true"] :is(.lg, .sidebar, .topbar-glass, .tabbar, .tab-search, .sheet, .toast, .update-bar, .fab, .ctx-menu, .mention-menu, .search-panel, .btn.glassy, .icon-btn.glassy) {
  background-color: var(--solid);
  background-image: none;
  -webkit-backdrop-filter: none;
  backdrop-filter: none;
}

/* Reduce motion: nothing slides, zooms or bounces. */
@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    transition-duration: 0.01ms !important;
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    scroll-behavior: auto !important;
  }
}
```

### Superseded layers (summarised, not reproduced)
- `src/styles/depth.css`: Northcroft navy accent `#0b3a9e`/`#012061` (dark `#6189f0`/`#2856d6`), thicker `--glass-blur: blur(34px) saturate(230%)`, rim tokens `--rim-*`, `--card-alpha`. Its accent and card rules are overridden by liquid (same specificity, liquid loads later); only `--glass-alpha`, `--glass-blur` and the `--rim-*` box-shadow on `.fab`/`.toast`-type floating parts can still show where liquid doesn't restyle.
- `src/styles/calm.css`: `--calm-card` (#fff / #1c1c1e), readable `--text-2/3`, text-safe `--green/--orange/--red/--teal/--yellow`; all overridden by liquid tokens. Its **layout** rules are live (Home `.home-calm`, `.hc-*`, folds, task-row tweaks) — see `pages.md`.
- `src/styles/feel.css`: letter-spacing per size, press feedback, page transitions. `polish.css`: `.tone-*` icon colour helpers (`--tile-fg`), Home header base layout. `motion.css`: view-transition morph, count-up, glide-in.
- `src/styles/glass-kit.css`: Tailwind v4 theme+utilities scoped to the kit, a `@layer glass-reset`, `dark` custom variant following `data-theme`, and positioning for `.gl-fab`, `.gl-tabs`, `.gl-select`, `.gl-toasts`.
