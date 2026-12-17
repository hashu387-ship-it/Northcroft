# Extractable components

Candidates for reusable Superdesign `DraftComponent`s. Full source is in `components.md` (primitives) and `layouts.md` (shell); tokens in `theme.md`. Many "components" here are CSS patterns (class names on plain elements) rather than React components; the source given is where the markup and the rules live. Props listed are only state/navigation that change per page; everything else is hard-coded.

Look shared by all of them (live `liquid` look): translucent glass on a navy + red drifting stage, capsule (999px) controls, one navy accent for primary actions, red only for "late"/selected-tab/destructive, system font (SF Pro / Inter), lucide icons at stroke 1.75.

# Layout components

## AppShell
- Source: `src/layout/AppShell.tsx` (default export `AppShell`, renders `<Outlet/>`)
- Category: layout
- Description: Signed-in frame: stage wallpaper, desktop sidebar, phone top bar and floating tab bar, global hosts (search, calls, toasts, context menus)
- Extractable props: activeTab ("home" | "tasks" | "chats" | "inbox" | null, default "home"), showBack (boolean, default false; true on any path not in TAB_ROOTS `["/", "/my-tasks", "/chats", "/inbox"]`), chatUnread (number, default 0), inboxUnread (number, default 0)
- Hardcoded: wallpaper blobs, nav items and icons, brand mark, breakpoints (sidebar from 900px), all CSS (`core.css` 431-778, `liquid.css` 468-535)

## Stage
- Source: `src/layout/AppShell.tsx` lines 73-83 (`Wallpaper`; also `Background`, `PhotoBackground` for sign-in)
- Category: layout
- Description: Fixed full-screen backdrop: `div.wallpaper` with five blurred `.blob`s; in the live look a blue-grey canvas (`--qg-canvas` #7f8fae light / #0d1320 dark) with drifting navy and red light behind all glass
- Extractable props: none
- Hardcoded: blob count and positions, stage colours (`--qg-stage-navy`, `--qg-stage-red`, `--qg-mist`), animation

## Sidebar
- Source: `src/layout/AppShell.tsx` lines 292-323 (`aside.sidebar.glass`), sections at 224-269
- Category: layout
- Description: Computer/iPad side menu (264px, glass): brand (QsMark + "Northcroft" / "QS Team"), capsule search button with ⌘K/Ctrl K hint, Home, then sections Work / Team / Attendance / Manage (12px/600 muted labels), user row at the bottom; selected item = navy glass capsule, counts in red
- Extractable props: activeItem (string path, default "/"), counts (record of path → number: submissions due, chats unread, announcements unacked, inbox unread), showDailyUpdates (boolean), showManagerItems (boolean: Weekly summary, Workload), attendanceLabel ("Check in" | "Attendance" | hidden)
- Hardcoded: item labels and lucide icons (House, CircleCheckBig, FolderKanban, FileSpreadsheet, FileClock, ClipboardList, Users, MessageCircle, Phone, Megaphone, CalendarDays, Inbox, MapPin, CalendarRange, BarChart3, Timer, Settings), section labels, brand text, all CSS

## TopBar
- Source: `src/layout/AppShell.tsx` lines 325-347 (`header.topbar`)
- Category: layout
- Description: Phone top bar (52px, transparent over the stage): round glass Back button on the left (not on tab roots), empty centre, 36px avatar button to /more on the right with a dot for unacknowledged announcements
- Extractable props: showBack (boolean, default false), showAvatarDot (boolean, default false), backHref (string, default history back)
- Hardcoded: ChevronLeft icon, avatar size 36, `.bar-btn.lg` styling, hidden from 900px

## TabBar
- Source: `src/layout/AppShell.tsx` lines 363-387 (`div.tabbar-wrap` > `nav.tabbar` + `button.tab-search`)
- Category: layout
- Description: Phone floating glass capsule (64px) with four tabs (icon over a 12px/500 muted label) and a separate round clear-glass Search button; the selected tab is a navy glass pill (`--qg-glass-primary`, white 700 text; pale with dark text in dark mode)
- Extractable props: activeTab ("home" | "tasks" | "chats" | "inbox", default "home"), chatUnread (number, default 0), inboxUnread (number, default 0)
- Hardcoded: labels Home / Tasks / Chats / Inbox, icons House / CircleCheckBig / MessageCircle / Inbox / Search, red count dots (`--qg-accent`), capsule radius 999, all CSS (`liquid.css` 519-529)

## PageHead
- Source: `src/components/PageHead.tsx`
- Category: layout
- Description: Page title block on glass: h1 34/41 700, optional sub line and help, actions on the right (inner pages; Home uses HomeHero instead)
- Extractable props: showSub (boolean, default true), showActions (boolean, default true)
- Hardcoded: title and sub text, type scale, glass treatment (`.page-head` is in liquid's glass list), action buttons per page

## HomeHero
- Source: `src/pages/Home.tsx` lines 112-128 (`header.hc-head.home-title`); same treatment as `.project-hero` (ProjectDetail) and `.pp-hero` (Person)
- Category: layout
- Description: The one navy glass panel per screen: uppercase date eyebrow, "Good morning, {name}" 34px, one-line summary, light "New task" pill; avatar on computers only
- Extractable props: showAvatar (boolean, default false on phones), showAction (boolean, default true)
- Hardcoded: date, greeting and name, summary sentence, greeting logic, Plus icon, "New task" label, navy glass colours (`--qg-glass-navy`, `--qg-on-glass-navy`, `--qg-hero-btn`), radius 34, CSS in `liquid.css` 425-455 and `calm.css` 95-99

# Basic components

## Button
- Source: CSS `.btn` in `src/styles/core.css` (852-925) and `src/styles/liquid.css` 529-566; React wrappers `MainButton` / `MainLink` in `src/glass/buttons.tsx`
- Category: basic
- Description: Capsule button (44px touch / 38px mouse, 600 weight, light glass fill). Variants: `.primary` / `.brand` (navy glass `--qg-glass-primary`, white text), `.success` (teal), `.danger` (red soft), `.warn`, `.ghost` / `.plain` (text only, navy ink), `.glassy`, sizes `.small` (36/32px) and `.large` (50/46px)
- Extractable props: variant ("default" | "primary" | "success" | "danger" | "plain", default "default"), size ("small" | "default" | "large"), disabled (boolean), loading (boolean)
- Hardcoded: label text, lucide icon, squash press animation, all CSS

## IconButton
- Source: CSS `.icon-btn`, `.bar-btn` in `src/styles/core.css` and `src/styles/liquid.css` 567-573
- Category: basic
- Description: Round clear-glass icon button (topbar Back/avatar, card actions); `.plain` has no fill, `.small` is smaller
- Extractable props: active (boolean), showDot (boolean)
- Hardcoded: icon, size, CSS

## Fab
- Source: `src/components/ui.tsx` (`Fab`, renders `GlassFab` from `src/glass/buttons.tsx` when glass is on); CSS `.fab`
- Category: basic
- Description: Phone-only round navy glass "+" floating above the tab bar (My tasks and other list pages; not on Home)
- Extractable props: none (shown only on phones)
- Hardcoded: label (e.g. "New task"), Plus icon, position above the tab bar, navy glass fill

## Card
- Source: CSS pattern `div.glass.card` + `div.card-head` (`core.css` 781-810, glass treatment `liquid.css` 373-391, title type `liquid.css` 662-663)
- Category: basic
- Description: The standard content card: thick translucent glass, radius 26, 16px padding; head row with a 17/600 title led by a navy lucide icon and a right-aligned 13px accent link ("All my tasks", "Attendance")
- Extractable props: linkHref (string, optional), showLink (boolean, default true), count (number, optional pill)
- Hardcoded: title and link text, icon, glass material, radius, CSS; nested panels inside a card become a quiet tint (`--qg-inner`), never glass on glass

## StatStrip
- Source: `src/pages/Home.tsx` lines 132-152 (`nav.hc-strip.glass`), CSS `calm.css` 100-107
- Category: basic
- Description: Three equal glass cells with hairline dividers, each a link: 26px bold tabular number (counts up) over a 13px grey label; number turns red for Late, purple for To review when > 0
- Extractable props: openCount (number), lateCount (number), reviewCount (number), openHref (string, default "/my-tasks"), reviewHref (string, default "/my-tasks?view=review"), loading (boolean)
- Hardcoded: labels Open / Late / To review (With reviewer), red and purple number colours, radius 16, divider colour, CountUp animation

## StatusCard
- Source: CSS `.checkin-card` in `src/styles/comms.css` 19-41; used by `CheckInCard` (`src/pages/Home.tsx` 198-273) and `Card` in `src/pages/updates/HomeCards.tsx`
- Category: basic
- Description: One-line status card: 40px rounded-9 icon tile (white icon on a coloured gradient), headline 14.5/650, muted sub line, optional pills, one button at the right (full width under 520px)
- Extractable props: state ("notCheckedIn" | "checkedIn" | "checkedOut" | "weekend", default "notCheckedIn"), actionHref (string, default "/attendance"), primary (boolean)
- Hardcoded: headline and sub text, button label, icon per state, tile tone per state (`#1B3570`, `#5B74A8`, `#30D158`, `#FF6B2C`), gradient recipe, CSS

## TaskRow
- Source: `src/components/TaskRow.tsx` (`TaskRow`, `SwipeTaskRow`)
- Category: basic
- Description: One task in a list: `StatusRing` checkbox, title, project tag, due label, priority flag, assignee avatars; swipe actions on phones, long-press context menu
- Extractable props: status ("todo" | "in_progress" | "in_review" | "done"), overdue (boolean), showAssignee (boolean), showProject (boolean)
- Hardcoded: row layout, ring and flag icons, CSS (`core.css` 1439-1538)

## AlertRow
- Source: CSS `.alert-row`, `.event-row`, `.event-date` in `src/styles/comms.css` (~95-136); used in MyEisCard, QsAlertsCard, EventsCard
- Category: basic
- Description: Link row with a small coloured tag (or 46px date block), title and meta line; `.late` variant tints red
- Extractable props: late (boolean), href (string)
- Hardcoded: tag colours (`--red-soft` / `--teal-soft`), CSS

## GroupList
- Source: CSS `.group`, `.group-title`, `.group-row`, `.group-row .tile` in `src/styles/core.css` 1694-1761; used by Settings and More
- Category: basic
- Description: iOS-style grouped list: small grey group title, glass group, rows with a 30px solid-colour icon tile, label, hint and chevron
- Extractable props: activeRow (string section id, computers only)
- Hardcoded: row labels, hints and links, tile colours (iOS system colours per row), icons, chevron, CSS

## Segmented
- Source: `src/components/ui.tsx` (`Segmented`; renders `GlassSegmented` from `src/glass/controls.tsx` when glass is on, plain `.segmented` only with Reduce transparency)
- Category: basic
- Description: Pill-track view switch with optional counts. Live: kit GlassTabs, light track (black 5% / white 8% dark), selected = white pill (neutral-700 dark), 32px, 13px semibold, moving lens. Plain `.segmented` fallback (Reduce transparency only) and the List/Board `.view-toggle`: thick glass track, selected = red (`--qg-accent`)
- Extractable props: value (string, the selected option), counts (record of option → number)
- Hardcoded: option labels, track and pill styling, lens animation

## Tabs
- Source: CSS `nav.tabs.glass` (`src/pages/ProjectDetail.tsx` 148-154; rules in `core.css` and `liquid.css`)
- Category: basic
- Description: Horizontal scrollable section tabs on a thick glass track (4px padding), icon + 15px/600 label per tab; selected tab = solid red capsule (`--qg-accent`) with white text
- Extractable props: activeTab (string key, default "" = Overview), projectHref (string), showTracker (boolean)
- Hardcoded: tab labels and icons, red selected fill, CSS (`liquid.css` 579-600)

## SearchField
- Source: `src/components/ui.tsx` (`SearchField`), CSS `core.css` 1783-1813
- Category: basic
- Description: Capsule search input (`label.search-field`) with a magnifier and a clear (CircleX) button once typed, glass field fill
- Extractable props: hasValue (boolean, shows the clear button)
- Hardcoded: placeholder text, icons, capsule radius, CSS

## Field
- Source: `src/components/ui.tsx` (`Field`, `Switch`, `PersonSelect`, `ProjectSelect`); kit versions `GlassSwitch`, `GlassCheck`, `GlassDropdown` in `src/glass/controls.tsx`
- Category: basic
- Description: Labelled form control (label above, hint below); inputs are capsules with `--qg-field` fill and `--qg-field-stroke`
- Extractable props: disabled (boolean), checked (boolean, for Switch), showHint (boolean)
- Hardcoded: label and hint text, control styling, CSS

## Pill
- Source: `src/components/ui.tsx` (`Pill`, `StatusPill`, `PriorityFlag`, `DueLabel`, `ProjectTag`, `EarlyBadge`)
- Category: basic
- Description: Small capsule tag in a tone (gray, blue, green, orange, yellow, red, purple...) on a soft tint of that tone
- Extractable props: tone (string, default "gray")
- Hardcoded: label text, tone colour map, CSS

## Avatar
- Source: `src/components/ui.tsx` (`Avatar`, `AvatarStack`, `PersonChip`, `PersonName`)
- Category: basic
- Description: Round photo or initials on the person's colour, with a green dot when that person is online; `AvatarStack` overlaps up to 5 with a ring and a +N
- Extractable props: size (number, default 32), online (boolean)
- Hardcoded: name/initials, photo, initials logic, ring and colours

## Sheet
- Source: `src/components/Sheet.tsx`
- Category: basic
- Description: Bottom sheet on phones / centred dialog on computers in the deepest glass (radius 34), title row with Close; used for New task, forms, Catch up
- Extractable props: open (boolean)
- Hardcoded: title text, drag-to-dismiss, radius, CSS

## Empty
- Source: `src/components/ui.tsx` (`Empty`, `Loading`, `Spinner`; illustrations in `src/components/Illustrations.tsx`)
- Category: basic
- Description: Centred empty state: icon or small illustration, title, muted text, optional action; Loading shows skeleton rows
- Extractable props: showAction (boolean)
- Hardcoded: title and copy, icon/illustration, CSS

## Banner
- Source: CSS `.banner.glass` (`core.css`), used by `InstallBanner` and Attendance
- Category: basic
- Description: Full-width glass notice row: icon, two lines of text, optional close or chevron
- Extractable props: dismissible (boolean), href (string, optional)
- Hardcoded: icon, copy, CSS

## ProjectTile
- Source: `src/components/ProjectCover.tsx` (`ProjectTile`, `ProjectCover`)
- Category: basic
- Description: Project avatar tile (`.proj-tile`, rounded square in the project's own colour with the first 3 letters of its code, ink chosen by `inkOn`) or the cover photo on project cards and the project hero
- Extractable props: size (number, default 40), hasCover (boolean)
- Hardcoded: colour from project, initials logic, CSS

## Toast
- Source: `src/components/ui.tsx` (`ToastProvider`, `useToast`); kit version `GlassToasts` / `glassToast` in `src/glass/popups.tsx`
- Category: basic
- Description: Short frosted-glass message that drops in from the top (centred on phones, top right on computers), up to 3 stacked
- Extractable props: kind ("success" | "error")
- Hardcoded: message text, icons, timing, CSS
