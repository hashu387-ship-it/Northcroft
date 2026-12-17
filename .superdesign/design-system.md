# Northcroft QS Team — design system (calm, one accent)

This replaces the experimental "colourful look". Direction chosen by the manager: calm surfaces,
Northcroft navy for structure, and ONE bright accent (Northcroft cyan) used sparingly.

## Product context

- Internal app for a quantity surveying (QS) team at Northcroft (Saudi Arabia). About 6 people:
  a manager (Hassan, first checker), a second manager (Fawaz) and surveyors.
- Used all day on iPhone (installed as an app) and on office computers. Dark mode is the team default;
  Light must work equally well.
- Key pages: Home (today at a glance), My tasks (assigned work, review queue), Projects (project list,
  project detail with tasks, VOs, submissions and a live Excel progress tracker), Check in (attendance,
  leave, team today), Chats, Inbox, Calendar, Daily updates, Settings.
- Jobs to be done: see what is due today and what is late; check in at the office; see who is in;
  follow project progress (take-off tracker % by floor and package); hand out and review tasks.
- Tone: professional, quiet, trustworthy. Numbers and states must be readable at a glance. No decoration
  for its own sake.

## Colour

One accent only. Everything else is neutral or navy. Status colours appear only on status (late, done,
waiting), always with an icon or word, never as decoration.

### Light
| Role | Value | Use |
|---|---|---|
| Page background | `#F4F6FA` | behind everything |
| Surface (card) | `#FFFFFF` | cards, sheets, tab bar |
| Surface 2 | `#EEF1F6` | inner rows, inputs, unselected segment track |
| Border | `#E2E7EF` | 1px card and row borders |
| Ink (primary text) | `#0B1F35` (Northcroft navy) | titles, numbers, body |
| Ink 2 | `#4A5A70` | secondary text |
| Ink 3 | `#6B7890` | captions, placeholders (4.45:1, use ≥13px) |
| Primary action | `#0B1F35` fill, `#FFFFFF` text | main buttons, selected segment |
| Accent | `#02A9DA` (Northcroft cyan) | progress rings and bars, chart lines, active tab icon, one key highlight per screen. NEVER as a text background with white text |
| Accent text | `#036E94` | accent-coloured words/links on white (5.7:1) |
| Success | `#1E8A5E` | done |
| Warning | `#9A6512` | due soon, waiting |
| Danger | `#D92635` (Northcroft red) | late, errors only |
| Soft tints | the status/accent colour at 10–12% on white | pill backgrounds behind the coloured word |

### Dark (default)
| Role | Value |
|---|---|
| Page background | `#0A1322` |
| Surface (card) | `#111C2E` |
| Surface 2 | `#17243A` |
| Border | `#22314A` |
| Ink | `#EEF2F8` |
| Ink 2 | `#A9B6C8` |
| Ink 3 | `#8593A8` |
| Primary action | `#E8EEF7` fill, `#0B1F35` text |
| Accent | `#2BC0EA` (8:1 on surface) |
| Success | `#3CCB8E` |
| Warning | `#F2B544` |
| Danger | `#FF6B73` |

Rules:
- No gradients, no glass blur, no glows, no coloured page backgrounds, no rainbow of per-page colours.
- At most one accent-coloured element group per card (e.g. the progress ring), and the accent
  is the only saturated colour on a calm screen apart from genuine status.
- Icons are monochrome in Ink 2; the active tab bar icon and label use the accent.
- Avatars: photo, or initials on Surface 2 with Ink text (no multicolour avatar circles).

## Typography

- Font: SF Pro (system: `-apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", "Segoe UI", Roboto, sans-serif`).
  Display: `"SF Pro Display"`. Numbers: `ui-rounded, "SF Pro Rounded"` with tabular figures.
- Large title 32/38 bold (page title, greeting). Title 20/26 semibold (card titles). Headline 17/22
  semibold. Body 15/21 regular. Footnote 13/18. Caption 12/16 medium, often uppercase letter-spaced
  0.04em for small labels. Big metric numbers 34–40 bold rounded.
- No serif or decorative fonts.

## Shape, spacing, depth

- Radii: cards 20px, inner rows/tiles 14px, inputs 12px, buttons and pills 999px (capsule).
- Spacing scale: 4, 8, 12, 16, 20, 24, 32. Phone side gutter 16px; gap between cards 12px; card padding 16px.
- Depth: cards have a 1px border plus a very soft shadow in Light (`0 1px 2px rgba(11,31,53,.04), 0 4px 16px rgba(11,31,53,.05)`);
  in Dark no shadow, border only.
- Touch targets ≥ 44px. Buttons 44px tall on phone.

## Components

- Tab bar (phone): white/Surface bar fixed at the bottom with Home, Tasks, Chats, Inbox and a separate
  round Search button; active tab = accent icon + label, others Ink 3. Safe-area padding.
- Page header: plain, no card behind it. Large title + one line of secondary text; avatar top right.
- Primary button: capsule, navy fill (Light) / near-white fill (Dark). Secondary: Surface 2 fill, Ink text.
- Segmented control: Surface 2 track, selected segment = Surface (Light) with Ink text and subtle shadow.
- Stat tiles: Surface card, small caption label, big rounded number in Ink; a small status dot or icon
  only when the state is not neutral (Late > 0 shows the danger number colour).
- Progress: accent ring/bar on a Surface 2 track; percent in Ink.
- Lists: rows on Surface with 1px dividers; leading icon in a 32px Surface 2 rounded square.

## Motion

- Short and quiet: 150–250ms ease-out for presses and sheet slides; no looping or drifting backgrounds.
- Respect reduced motion.

## Hard constraints

- Use ONLY the fonts, colours, spacing and component styles defined here. Do not introduce any other
  fonts, colours, gradients or visual styles.
- Keep every real label, name and figure from the source; do not invent features.
- English UI, left to right. Dates like "Sunday 13 December", times like "8:30 am", money as "SAR 12,500".
