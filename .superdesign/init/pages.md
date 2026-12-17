# Pages: dependency trees

How these trees were made: a static trace of every `import` starting from the page file, following `@/` and relative paths. Only UI files are shown (components, layout, pages, styles); a repeated file is marked `(see above)` and not expanded again. Data and logic modules (`src/lib/*`, `src/native/*`) are left out of the trees and listed per page as **Libs/hooks** (direct imports only); the two page-level data files `src/pages/project/api.ts` and `src/pages/home/data.ts` show up as leaves in the trees but are not UI either. The vendored Liquid Glass kit (`src/components/liquid-glass/*`, MIT) is reached only through `src/glass/*` and is not expanded.

Applies to every page, so it is not repeated in each tree:
- **Layout**: every signed-in page renders inside `src/layout/AppShell.tsx` (full source in `layouts.md`). On phones (<900px): 52px top bar, the page, a floating glass tab bar (Home, Tasks, Chats, Inbox + round Search). On computers: a 264px glass sidebar.
- **Global CSS**, imported in this order by `src/main.tsx`: `core.css` → `index.css` → `polish.css` → `feel.css` → `motion.css` → `depth.css` → `calm.css` → `liquid.css` → `glass-kit.css` → `colour.css`. `liquid.css` decides the look (it is always on: `data-look="liquid"`). `colour.css` is an **experimental** preview for one account and is not the design direction (see `theme.md`).
- Full source of the shared primitives in these trees (`ui.tsx`, `PageHead.tsx`, `Sheet.tsx`, `TaskRow.tsx`, `glass/*`, `Brand.tsx`, `ProjectCover.tsx`) is in `components.md`; tokens and the glass/hero rules are in `theme.md`.

Roles that change what a page shows: `canAssign` (managers and seniors), `givesOnly` (`me.assignable === false`, someone who only hands out tasks), `me.attendance_exempt` (doesn't check in), `me.attendance_times === false`.

---

## / (Home Page)
Entry: `src/pages/Home.tsx` (default export `Home`, root `<div className="page home-calm">`)
Layout: AppShell. On phones Home is a tab root (no Back button, "Home" tab selected). **This is the screen to redesign first, on a phone.**
Dependencies:
- src/styles/comms.css
- src/components/InstallBanner.tsx
- src/components/TaskForm.tsx
  - src/components/DropZone.tsx
  - src/components/ui.tsx
    - src/glass/controls.tsx
      - src/glass/useGlass.ts
    - src/glass/buttons.tsx
      - src/glass/useGlass.ts
    - src/glass/popups.tsx
    - src/glass/useGlass.ts
    - src/components/Sheet.tsx
    - src/components/Illustrations.tsx
  - src/components/Voice.tsx
    - src/styles/voice.css
    - src/components/ui.tsx (see above)
  - src/components/CheckWording.tsx
    - src/components/ui.tsx (see above)
  - src/glass/controls.tsx (see above)
- src/components/TaskRow.tsx
  - src/components/Swipe.tsx
  - src/components/ui.tsx (see above)
  - src/components/Tracked.tsx
    - src/styles/tracked.css
    - src/components/Morph.tsx
    - src/components/Motion.tsx
    - src/components/ui.tsx (see above)
  - src/components/Morph.tsx
  - src/components/ContextMenu.tsx
- src/components/OnlineCard.tsx
  - src/styles/comms.css
  - src/components/People.tsx
    - src/styles/people.css
    - src/components/ui.tsx (see above)
    - src/calls/CallScreen.tsx
      - src/components/ui.tsx (see above)
      - src/styles/calls.css
  - src/components/ui.tsx (see above)
- src/components/MyEisCard.tsx
  - src/components/ui.tsx (see above)
- src/components/Submission.tsx
  - src/styles/submissions.css
  - src/pages/project/api.ts
  - src/components/Attachments.tsx
    - src/components/ui.tsx (see above)
    - src/components/useOpenFile.ts
      - src/components/ui.tsx (see above)
    - src/components/DropZone.tsx
    - src/components/FilePreview.tsx
  - src/components/CommentThread.tsx
    - src/styles/chats.css
    - src/components/ContextMenu.tsx
    - src/components/FilePreview.tsx
    - src/components/Offline.tsx
      - src/styles/offline.css
      - src/components/ui.tsx (see above)
    - src/components/ui.tsx (see above)
    - src/components/People.tsx (see above)
    - src/components/Voice.tsx (see above)
    - src/components/useOpenFile.ts (see above)
    - src/components/DriveLinks.tsx
      - src/components/ui.tsx (see above)
    - src/components/DropZone.tsx
    - src/components/Polls.tsx
      - src/styles/polls.css
      - src/components/ui.tsx (see above)
    - src/components/Forward.tsx
      - src/components/ui.tsx (see above)
      - src/components/ChatTile.tsx
        - src/components/ui.tsx (see above)
        - src/components/Brand.tsx
    - src/components/PinnedBar.tsx
    - src/components/CheckWording.tsx (see above)
  - src/components/ui.tsx (see above)
- src/components/Tracked.tsx (see above)
- src/components/TrackerView.tsx
  - src/components/ui.tsx (see above)
  - src/styles/tracker.css
- src/components/People.tsx (see above)
- src/pages/attendance/Presence.tsx
  - src/components/People.tsx (see above)
  - src/components/ui.tsx (see above)
  - src/pages/attendance/shared.tsx
    - src/components/ui.tsx (see above)
    - src/components/MapView.tsx
      - src/components/People.tsx (see above)
  - src/styles/comms.css
- src/pages/attendance/Leave.tsx
  - src/styles/leave.css
  - src/components/ui.tsx (see above)
  - src/components/Attachments.tsx (see above)
  - src/components/DropZone.tsx
  - src/glass/buttons.tsx (see above)
  - src/glass/useGlass.ts
- src/pages/updates/HomeCards.tsx
- src/pages/updates/LastSevenDays.tsx
  - src/styles/updates.css
- src/components/Voice.tsx (see above)
- src/components/ui.tsx (see above)
- src/pages/home/data.ts

Libs/hooks used directly by Home.tsx: `lib/api` (useTasks, usePeople, useProjectMap, useSettings, useChecklistCounts, useInvalidate), `lib/auth` (useAuth → canAssign, useMe), `lib/signoff` (useTaskSignoff, waitingOn), `lib/taskApproval` (useApprover, useTaskRequests), `lib/leave` (useTeamLeave, leaveByDay), `lib/time` (todayISO, greeting, fmtLongDate, fmtTime12, fmtDuration...), `lib/people` (ownersOf), `lib/constants` (BOQ_STATUS, EVENT_KIND), `lib/supabase` (errorMessage only), `lib/types`, and `./home/data` (useAttendanceOn, useAnnouncementsWithAcks, acknowledge, needsMyAck, useBoqAlerts, useEventsBetween). Icons: `lucide-react`.

Not imports, but required for Home to look right:
- `src/styles/comms.css` lines 3-136 (check-in card, team snapshot, status dots, alert and event rows), raw below.
- `src/styles/calm.css` lines 95-144 (`.home-calm`, `.hc-*`: hero text, 3-number strip, grid, note), raw below.
- `src/styles/polish.css` lines 22-49 (`.home-title` base), raw below.
- `src/styles/liquid.css` lines 334-455 (thick glass on every `.glass`/`.card`, and the navy glass hero `.home-title`) and 662-664 (card title 17/600, icon colour, h1 34/41), raw in `theme.md` Part 2.
- `src/styles/core.css` building blocks (`.card`, `.card-head`, `.list`, `.btn`, `.pill`, `.empty`, `.skeleton`, `.banner`), raw in `components.md`.

### What a phone shows, top to bottom
Under 1000px `.hc-grid` is one column, so column 1 then column 2 stack. The page is a flex column with 18px gaps. There is no floating "+" button on Home.

1. **Hero**: `header.hc-head.home-title`, a navy glass panel (`--qg-glass-navy` with a top sheen, blur, rim highlight, radius 34 = `--r-xl`, padding 18/18/18/20, white text).
   - `span.hc-date`: the long date, 13px, 600, uppercase, letter-spacing .04em.
   - `h1`: "{Good morning|afternoon|evening}, {first name}", 34/41, 700.
   - `p.hc-line`: one plain sentence about the day (e.g. "2 overdue tasks need your attention, and 1 is due today."), muted white.
   - `.hc-actions`: one `button.btn.primary` "+ New task" (inside the hero it is a light pill with navy text: `--qg-hero-btn` / `--qg-hero-btn-ink`). Opens `TaskForm` in a `Sheet`.
   - `button.home-me.hide-mobile`: the user's 56px avatar, **hidden on phones**.
2. **InstallBanner** (`.banner.glass`, only in a phone browser that hasn't installed the app; dismissible).
3. **Three numbers**: `nav.hc-strip.glass`, a 3-column glass strip, radius 16, hairline dividers. Each cell is a link: big number (26px, 700, tabular, counts up) over a 13px label.
   - "Open" (or "Open in the team" for givesOnly) → `/my-tasks`
   - "Late" → number turns red (`--red`) when > 0
   - managers: "To review" → `/my-tasks?view=review`, purple (`--purple`) when > 0; everyone else: "With reviewer", purple when > 0
4. **WorkingNowStrip** (`.glass.card.wn`, only while someone has a stopwatch running): live dot, "Working now", a row of people and the task each is on.
5. Column 1 (`.hc-col`):
   - **CheckInCard** (unless `attendance_exempt`): `.glass.checkin-card`, a 40px icon tile (radius 9, white icon on a gradient of a hard-coded tone: navy `#1B3570` "You haven't checked in yet" / `#5B74A8` weekend or checked out / green `#30D158` "Checked in at 8:52 am"), headline 14.5/650, muted line (start time or place and time so far), optional pills (Late 12 min, Off-site...), and a button: `btn primary` "Check in" or plain `btn` "Check out" / "View". Below 520px the button goes full width under the text.
   - **MyUpdateHomeCard** (from 14:00 on workdays, for people who send daily updates): same `.checkin-card` shape: "Your daily update isn't sent yet" + primary "Send update" (orange `#FF6B2C` tile), or "Today's update sent at 5:40 pm" + "View" (green tile).
   - **ReviewCard** (managers): `.glass.card`, card head "To review" / "Waiting for your final OK" with up to a few `TaskRow`s, or an `Empty` "Nothing to review".
   - **TaskOkCard** (only when there are task requests): "Waiting for your OK" with rows.
   - **LeaveToApproveCard** (managers, only when there's leave to approve): "Leave to approve" + count pill + rows.
   - **FocusCard** "Next up" (not for givesOnly): up to 5 of my open tasks due within 3 days, sent back with changes, or urgent, as `TaskRow`s; header link "All my tasks"; hidden when empty.
   - **MyEisCard** "My EIs" (hidden when empty): `alert-row`s with a coloured tag, title and due text.
   - **SubmissionsHomeCard** "Submissions" (hidden when empty), with a small "New" button.
   - **TrackedHomeCard** "Countdown" (hidden when empty): countdown/stopwatch rows.
6. Column 2 (`.hc-col`):
   - managers: **TeamSnapshot** "Team today" (`.team-snap` grid of people tiles: avatar, name, time in or "Not in", a status dot) or **TeamTodayPresence** when the team has no set hours; everyone else: **OnlineCard** "Who's online" (hidden when nobody is).
   - **TrackersHomeCard** "Progress trackers" ("Live from Excel"; hidden when none).
   - managers with open team tasks: `a.hc-note.glass` "Team tasks" ("12 open, 3 late. See them by person or by project."), 30px accent icon tile.
   - **EventsCard** "Coming up" (hidden when empty): `event-row`s with a 46px date block (small red uppercase label over the day number) and a colour swatch per event kind.
   - **AnnouncementCard** "Announcements": one announcement (the first needing my OK, else pinned, else recent), with a small primary OK button when it needs mine; hidden when there's none.
   - **QsAlertsCard** "QS alerts" (hidden when no BOQ alerts): `alert-row`s (red-soft or teal-soft tag).
   - **TeamUpdatesHomeCard** (managers, from 14:00): `.checkin-card` shape, "Daily updates: 7 of 9 sent" + "See updates".
   - **LastSevenDaysCard** (`.glass.card.l7-card`): sparkle icon, "Last 7 days", date range, "Open" button.
7. `TaskForm` sheet (closed until "New task").

Every card is `.glass.card` (thick translucent glass, radius 26, padding from `.card`), with a `.card-head` row: `h2` 17/600 with a lucide icon (the `tone-*` class on the h2 is ignored by the live look: the icon renders in `--qg-primary-ink` navy and the title in ink) and a right-aligned 13px/600 link in `--accent`.

### Inline components defined in Home.tsx
| Component | Lines | Renders |
|---|---|---|
| `Home` | 67-195 | the page above |
| `CheckInCard` | 198-273 | `.glass.checkin-card` (today's attendance) |
| `AttendancePills` | 275-284 | orange/yellow/gray `Pill`s |
| `FocusCard` | 287-330 | "Next up" `.glass.card` with `TaskRow`s |
| `TaskOkCard` | 332-358 | "Waiting for your OK" |
| `ReviewCard` | 360-390 | "To review" |
| `TeamSnapshot` / `TeamPerson` | 392-449 | "Team today" `.team-snap` tiles with `.status-dot` |
| `AnnouncementCard` | 451-543 | latest announcement + OK |
| `QsAlertsCard` | 553-609 | BOQ alerts as `alert-row`s |
| `EventsCard` | 611-660 | "Coming up" `event-row`s |

### Home CSS (raw)
```css
/* src/styles/calm.css lines 95-144 */
.home-calm { display: flex; flex-direction: column; gap: 18px; }
.home-calm .hc-head h1 { margin: 0; }
.home-calm .hc-head .hc-date { font-size: var(--t-foot); font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; color: var(--text-3); }
.home-calm .hc-head .hc-line { color: var(--text-2); margin-top: 4px; }
.home-calm .hc-actions { display: flex; gap: 8px; margin-top: 14px; flex-wrap: wrap; }
.hc-strip { display: grid; grid-template-columns: repeat(3, 1fr); border-radius: 16px; overflow: hidden; }
.hc-strip a { display: block; padding: 14px 16px; color: inherit; text-decoration: none; }
.hc-strip a + a { border-left: 0.5px solid var(--calm-edge); }
.hc-strip a:hover { background: var(--fill); }
.hc-strip b { display: block; font-size: 26px; font-weight: 700; line-height: 1.1; font-variant-numeric: tabular-nums; }
.hc-strip a > span { font-size: var(--t-foot); color: var(--text-3); }
.hc-strip a.late b { color: var(--red); }
.hc-strip a.review b { color: var(--purple); }
.hc-grid { display: grid; gap: 18px; }
@media (min-width: 1000px) {
  .hc-grid { grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr); align-items: start; }
}
.hc-col { display: flex; flex-direction: column; gap: 18px; min-width: 0; }
.hc-card { border-radius: 16px; padding: 4px 6px 6px; }
.hc-card > header { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; padding: 12px 10px 6px; }
.hc-card > header h2 { margin: 0; font-size: var(--t-headline, 17px); font-weight: 650; }
.hc-card > header a { font-size: var(--t-foot); font-weight: 600; color: var(--accent); text-decoration: none; }
.hc-card > header .hc-sub { font-size: var(--t-foot); color: var(--text-3); }
.hc-card .task-row { padding-left: 10px; padding-right: 10px; }
.hc-empty { padding: 4px 10px 12px; color: var(--text-3); font-size: var(--t-foot); }
.hc-people { display: flex; flex-direction: column; padding: 0 4px 6px; }
.hc-person { display: flex; align-items: center; gap: 12px; padding: 9px 6px; border-radius: 12px; color: inherit; text-decoration: none; }
.hc-person:hover { background: var(--fill); }
.hc-person .hc-pmain { flex: 1; min-width: 0; }
.hc-person .hc-pname { font-weight: 550; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.hc-person .hc-psub { font-size: var(--t-foot); color: var(--text-3); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.hc-person .hc-pstate { font-size: var(--t-foot); font-weight: 600; white-space: nowrap; }
.hc-person .hc-pstate.in { color: var(--green, #248a3d); }
.hc-person .hc-pstate.out { color: var(--text-3); font-weight: 500; }
.hc-person .hc-pstate.leave { color: var(--orange); }
.hc-note { padding: 12px 14px; border-radius: 16px; display: flex; gap: 12px; align-items: flex-start; color: inherit; text-decoration: none; }
.hc-note .hc-note-icon { width: 30px; height: 30px; border-radius: 9px; display: grid; place-items: center; background: var(--accent-soft); color: var(--accent); flex: none; }
.hc-note .hc-note-icon svg { width: 16px; height: 16px; }
.hc-note b { display: block; font-weight: 600; font-size: var(--t-body); }
.hc-note .grow > span { display: block; font-size: var(--t-foot); color: var(--text-2); margin-top: 1px; }

/* Home cards: neutral headings with a quiet icon; colour is kept for what is late or waiting on you. */
.home-calm .card-head h2,
.home-calm .card-head h2[class*="tone-"] { color: var(--text); font-size: 17px; font-weight: 650; letter-spacing: -0.01em; }
.home-calm .card-head h2 svg { color: var(--text-3); }
.home-calm .card-head > a,
.home-calm .card-head .link { color: var(--accent); font-weight: 600; font-size: var(--t-foot); }
.home-calm .card-head .pill { background: var(--fill); color: var(--text-2); }
.home-calm > .hc-head { margin-bottom: 0; }
.home-calm .home-me { align-self: flex-start; }
```

```css
/* src/styles/polish.css lines 22-49 */
/* ------------------------------------------------------------------ Home: today */
.home-title {
  display: flex;
  align-items: flex-end;
  gap: 16px;
  margin: 2px 2px 12px;
}
.home-title .grow { flex: 1; min-width: 0; }
.home-title .eyebrow {
  display: block;
  font-size: var(--t-foot);
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  color: var(--text-2);
}
.home-title h1 {
  font-family: var(--font-display);
  font-size: var(--t-large);
  line-height: 1.1;
  font-weight: 700;
  letter-spacing: 0.005em;
  margin-top: 2px;
}
.home-title p { color: var(--text-2); font-size: var(--t-sub); margin-top: 5px; max-width: 64ch; }
.home-me { border: 0; padding: 0; background: none; border-radius: 50%; transition: transform 0.35s var(--spring); }
.home-me:active { transform: scale(0.94); }
.home-actions { display: flex; gap: 8px; margin: 0 2px 18px; flex-wrap: wrap; }
```

```css
/* src/styles/comms.css lines 3-136 */
/* ---------------------------------------------------------------- home */
.home-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);
  gap: 16px;
  align-items: start;
}
.home-grid > .stack { gap: 16px; }
@media (max-width: 1050px) {
  .home-grid { grid-template-columns: minmax(0, 1fr); }
}
.stat-row { margin-bottom: 16px; }
.stat-link { color: var(--text); }
.stat-link:hover { transform: translateY(-1px); }
.stat-link { transition: transform 0.2s var(--ease); }

.checkin-card {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 16px 18px;
}
.checkin-card .ic {
  width: 40px;
  height: 40px;
  border-radius: 9px;
  display: grid;
  place-items: center;
  color: #fff;
  flex-shrink: 0;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.2), 0 2px 6px rgba(15, 23, 42, 0.12);
}
.checkin-card .ic svg { width: 21px; height: 21px; }
.checkin-card .grow { flex: 1; min-width: 0; }
.checkin-card .headline { font-weight: 650; font-size: 14.5px; }
@media (max-width: 520px) {
  .checkin-card { flex-wrap: wrap; }
  .checkin-card .btn { width: 100%; }
}

.team-snap {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: 8px;
}
.team-snap .person {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 9px;
  background: var(--fill);
  min-width: 0;
}
.team-snap .person .who { min-width: 0; flex: 1; }
.team-snap .person .who b { display: block; font-size: 14px; }
.team-snap .person .who span { display: block; font-size: 12px; color: var(--text-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
/* Who's online (Home): each person is a button that opens their profile card */
.online-card .team-snap .person {
  border: 0;
  font: inherit;
  color: inherit;
  text-align: left;
  cursor: pointer;
  transition: background 0.15s ease;
}
.online-card .team-snap .person:hover { background: var(--fill-2); }
.online-card .team-snap .person:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.online-card .team-snap .person .who span.on { color: var(--green); font-weight: 600; }
.online-card .team-snap .person .who span { white-space: normal; }
.status-dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  flex-shrink: 0;
  background: var(--text-3);
}
.status-dot.in { background: var(--green); box-shadow: 0 0 0 3px var(--green-soft); }
.status-dot.out { background: var(--gray); }
.status-dot.late { background: var(--orange); box-shadow: 0 0 0 3px var(--orange-soft); }

.alert-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 4px;
  border-bottom: 1px solid var(--separator);
  color: var(--text);
  min-width: 0;
}
.alert-row:last-child { border-bottom: 0; }
.alert-row:hover { background: var(--fill); border-radius: 8px; }
.alert-row .tag {
  width: 36px;
  height: 36px;
  border-radius: 8px;
  display: grid;
  place-items: center;
  flex-shrink: 0;
}
.alert-row .tag svg { width: 18px; height: 18px; }
.alert-row .grow { flex: 1; min-width: 0; }
.alert-row .title { font-weight: 600; font-size: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.alert-row .meta { font-size: 12.5px; color: var(--text-2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
@media (max-width: 560px) {
  .alert-row { flex-wrap: wrap; row-gap: 4px; }
  .alert-row .grow { flex: 1 1 calc(100% - 60px); }
  .alert-row > .pill { margin-left: 48px; }
  /* Priority badge first, then the due date, both lined up with the text. */
  .alert-row > .prio { margin-left: 48px; }
  .alert-row > .prio + .pill { margin-left: 0; }
}

.event-row {
  display: flex;
  gap: 12px;
  padding: 10px 4px;
  border-bottom: 1px solid var(--separator);
  color: var(--text);
  align-items: center;
}
.event-row:last-child { border-bottom: 0; }
.event-date {
  width: 46px;
  flex-shrink: 0;
  text-align: center;
  border-radius: 8px;
  background: var(--solid);
  border: 1px solid var(--solid-border);
  padding: 4px 0;
  line-height: 1.1;
}
.event-date small { display: block; font-size: 11px; font-weight: 650; text-transform: uppercase; color: var(--red); letter-spacing: 0.04em; }
.event-date b { font-size: 16px; }
```

---

## /my-tasks (My tasks)
Entry: `src/pages/MyTasks.tsx`
Layout: AppShell; phone tab root "Tasks".
Shows: `PageHead` "My tasks" ("Team tasks" in the team views, "Assigned tasks" for givesOnly; a `btn brand` "New task" on computers), a `Segmented` switch (Mine / To approve / To review / People / Projects / Done, by role, with counts), a List / Board toggle, `SearchField`, `SavedViews` chips; then `TaskRow` lists in `.glass` groups, `TaskFolds` (folds by person or project) or `TaskBoard` (columns, `board.css`); a `Fab` "New task" on phones opening `TaskForm`.
Dependencies:
- src/components/PageHead.tsx
- src/components/TaskForm.tsx
  - src/components/DropZone.tsx
  - src/components/ui.tsx
    - src/glass/controls.tsx
      - src/glass/useGlass.ts
    - src/glass/buttons.tsx
      - src/glass/useGlass.ts
    - src/glass/popups.tsx
    - src/glass/useGlass.ts
    - src/components/Sheet.tsx
    - src/components/Illustrations.tsx
  - src/components/Voice.tsx
    - src/styles/voice.css
    - src/components/ui.tsx (see above)
  - src/components/CheckWording.tsx
    - src/components/ui.tsx (see above)
  - src/glass/controls.tsx (see above)
- src/components/TaskRow.tsx
  - src/components/Swipe.tsx
  - src/components/ui.tsx (see above)
  - src/components/Tracked.tsx
    - src/styles/tracked.css
    - src/components/Morph.tsx
    - src/components/Motion.tsx
    - src/components/ui.tsx (see above)
  - src/components/Morph.tsx
  - src/components/ContextMenu.tsx
- src/components/TaskFolds.tsx
  - src/components/TeamTasks.tsx
    - src/components/TaskRow.tsx (see above)
    - src/components/ui.tsx (see above)
  - src/components/TaskRow.tsx (see above)
  - src/components/ui.tsx (see above)
- src/components/ui.tsx (see above)
- src/components/TaskBoard.tsx
  - src/styles/board.css
  - src/components/Morph.tsx
  - src/components/Tracked.tsx (see above)
  - src/components/ui.tsx (see above)
- src/pages/project/api.ts
- src/styles/tasks.css
- src/components/SavedViews.tsx
  - src/components/ui.tsx (see above)
  - src/components/Sheet.tsx
Libs/hooks (direct): `./project/api`, `lib/api`, `lib/auth`, `lib/people`, `lib/savedViews`, `lib/signoff`, `lib/supabase`, `lib/taskApproval`, `lib/time`, `lib/types`, `lib/useOpenFromLink`, `lib/weeklyUpdates`. Icons: `lucide-react`.

## /projects (Projects)
Entry: `src/pages/Projects.tsx`
Layout: AppShell (opens on top of a tab, with Back on phones).
Shows: `PageHead` "Projects" with "N active projects" (+ primary "New project" for managers), `SearchField`, `Segmented` (Active / On hold / Completed with counts), `.project-grid` of `MorphLink.project-card.glass` cards: cover photo or `ProjectTile`, name, status pill, team avatars, client and city, progress and figures. `ProjectForm` in a sheet.
Dependencies:
- src/components/Morph.tsx
- src/components/PageHead.tsx
- src/components/ui.tsx
  - src/glass/controls.tsx
    - src/glass/useGlass.ts
  - src/glass/buttons.tsx
    - src/glass/useGlass.ts
  - src/glass/popups.tsx
  - src/glass/useGlass.ts
  - src/components/Sheet.tsx
  - src/components/Illustrations.tsx
- src/components/ProjectCover.tsx
  - src/components/ui.tsx (see above)
- src/pages/project/ProjectForm.tsx
  - src/components/ui.tsx (see above)
  - src/glass/controls.tsx (see above)
- src/pages/project/api.ts
- src/styles/tasks.css
Libs/hooks (direct): `./project/api`, `lib/api`, `lib/auth`, `lib/format`, `lib/people`, `lib/projectTeam`, `lib/sampleData`, `lib/supabase`, `lib/time`, `lib/types`, `lib/useOpenFromLink`. Icons: `lucide-react`.

## /projects/:id and /projects/:id/:tab (Project detail)
Entry: `src/pages/ProjectDetail.tsx`
Layout: AppShell.
Shows: `.td-crumb` (computers), the navy glass `.project-hero` (same hero treatment as Home: cover or tile, name 34px, status pill, Edit, facts: client, city, value, dates), `nav.tabs.glass` (Overview, Tracker when there is one, Tasks, Variations, EIs & registers, Submissions, BOQ, Chat, Files, Activity; selected tab = red glass `--qg-accent`), then the tab's content in `.glass.card`s.
Dependencies:
- src/components/TrackerView.tsx
  - src/components/ui.tsx
    - src/glass/controls.tsx
      - src/glass/useGlass.ts
    - src/glass/buttons.tsx
      - src/glass/useGlass.ts
    - src/glass/popups.tsx
    - src/glass/useGlass.ts
    - src/components/Sheet.tsx
    - src/components/Illustrations.tsx
  - src/styles/tracker.css
- src/components/CommentThread.tsx
  - src/styles/chats.css
  - src/components/ContextMenu.tsx
  - src/components/FilePreview.tsx
  - src/components/Offline.tsx
    - src/styles/offline.css
    - src/components/ui.tsx (see above)
  - src/components/ui.tsx (see above)
  - src/components/People.tsx
    - src/styles/people.css
    - src/components/ui.tsx (see above)
    - src/calls/CallScreen.tsx
      - src/components/ui.tsx (see above)
      - src/styles/calls.css
  - src/components/Voice.tsx
    - src/styles/voice.css
    - src/components/ui.tsx (see above)
  - src/components/useOpenFile.ts
    - src/components/ui.tsx (see above)
  - src/components/DriveLinks.tsx
    - src/components/ui.tsx (see above)
  - src/components/DropZone.tsx
  - src/components/Polls.tsx
    - src/styles/polls.css
    - src/components/ui.tsx (see above)
  - src/components/Forward.tsx
    - src/components/ui.tsx (see above)
    - src/components/ChatTile.tsx
      - src/components/ui.tsx (see above)
      - src/components/Brand.tsx
  - src/components/PinnedBar.tsx
  - src/components/CheckWording.tsx
    - src/components/ui.tsx (see above)
- src/components/ui.tsx (see above)
- src/components/ProjectCover.tsx
  - src/components/ui.tsx (see above)
- src/pages/project/ActivityFeed.tsx
  - src/components/ui.tsx (see above)
  - src/pages/project/api.ts
- src/pages/project/Boq.tsx
  - src/components/ui.tsx (see above)
  - src/pages/project/api.ts
  - src/glass/controls.tsx (see above)
- src/pages/project/Overview.tsx
  - src/components/People.tsx (see above)
  - src/components/ui.tsx (see above)
  - src/pages/project/ActivityFeed.tsx (see above)
  - src/pages/project/Variations.tsx
    - src/components/Submission.tsx
      - src/styles/submissions.css
      - src/pages/project/api.ts
      - src/components/Attachments.tsx
        - src/components/ui.tsx (see above)
        - src/components/useOpenFile.ts (see above)
        - src/components/DropZone.tsx
        - src/components/FilePreview.tsx
      - src/components/CommentThread.tsx (see above)
      - src/components/ui.tsx (see above)
    - src/components/ui.tsx (see above)
    - src/pages/project/api.ts
    - src/pages/project/VoLog.tsx
      - src/components/Attachments.tsx (see above)
      - src/components/DriveLinks.tsx (see above)
      - src/components/DropZone.tsx
      - src/components/ui.tsx (see above)
      - src/components/CheckWording.tsx (see above)
    - src/components/VoStatus.tsx
      - src/components/ui.tsx (see above)
  - src/pages/project/api.ts
  - src/glass/controls.tsx (see above)
- src/pages/project/ProjectFiles.tsx
  - src/components/Attachments.tsx (see above)
  - src/components/DriveLinks.tsx (see above)
  - src/components/DropZone.tsx
  - src/components/ui.tsx (see above)
  - src/pages/project/api.ts
- src/pages/project/ProjectForm.tsx
  - src/components/ui.tsx (see above)
  - src/glass/controls.tsx (see above)
- src/pages/project/ProjectTasks.tsx
  - src/components/TaskForm.tsx
    - src/components/DropZone.tsx
    - src/components/ui.tsx (see above)
    - src/components/Voice.tsx (see above)
    - src/components/CheckWording.tsx (see above)
    - src/glass/controls.tsx (see above)
  - src/components/TaskRow.tsx
    - src/components/Swipe.tsx
    - src/components/ui.tsx (see above)
    - src/components/Tracked.tsx
      - src/styles/tracked.css
      - src/components/Morph.tsx
      - src/components/Motion.tsx
      - src/components/ui.tsx (see above)
    - src/components/Morph.tsx
    - src/components/ContextMenu.tsx
  - src/components/ui.tsx (see above)
  - src/pages/project/Recurring.tsx
    - src/components/ui.tsx (see above)
    - src/pages/project/api.ts
- src/pages/project/Registers.tsx
  - src/styles/registers.css
  - src/components/Attachments.tsx (see above)
  - src/components/DriveLinks.tsx (see above)
  - src/components/ui.tsx (see above)
  - src/glass/controls.tsx (see above)
- src/pages/project/Variations.tsx (see above)
- src/pages/Submissions.tsx
  - src/styles/volog.css
  - src/components/PageHead.tsx
  - src/components/Submission.tsx (see above)
  - src/components/Swipe.tsx
  - src/components/ui.tsx (see above)
  - src/pages/project/api.ts
  - src/components/SavedViews.tsx
    - src/components/ui.tsx (see above)
    - src/components/Sheet.tsx
- src/pages/project/api.ts
- src/styles/tasks.css
Libs/hooks (direct): `./project/api`, `lib/api`, `lib/auth`, `lib/format`, `lib/time`, `lib/trackers`. Icons: `lucide-react`.

## /attendance (Check in)
Entry: `src/pages/Attendance.tsx`
Layout: AppShell.
Shows: `PageHead` "Check in" (managers who don't check in see "Attendance" with only the team column). `.attendance-grid`: my column (`BreakCard`, `CheckInCard` with the big teal glass `CheckInAction` button from `glass/buttons.tsx`, `MissedCheckinCard`, `MyLeaveCard`, `SiteVisitsCard`, `MyHistory`) and, for managers, a team column (`FixesToAnswerCard`, `LeaveToApproveCard`, `TeamBoard` or `PresenceBoard`, `TeamLeaveCard`, `MonthlyReport`). A `.banner.glass` asks managers to set the office location when it's missing.
Dependencies:
- src/components/PageHead.tsx
- src/pages/attendance/CheckInCard.tsx
  - src/components/ui.tsx
    - src/glass/controls.tsx
      - src/glass/useGlass.ts
    - src/glass/buttons.tsx
      - src/glass/useGlass.ts
    - src/glass/popups.tsx
    - src/glass/useGlass.ts
    - src/components/Sheet.tsx
    - src/components/Illustrations.tsx
  - src/pages/updates/UpdateForm.tsx
    - src/styles/updates.css
    - src/styles/tracked.css
    - src/components/ui.tsx (see above)
    - src/components/CheckWording.tsx
      - src/components/ui.tsx (see above)
    - src/glass/buttons.tsx (see above)
  - src/pages/attendance/shared.tsx
    - src/components/ui.tsx (see above)
    - src/components/MapView.tsx
      - src/components/People.tsx
        - src/styles/people.css
        - src/components/ui.tsx (see above)
        - src/calls/CallScreen.tsx
          - src/components/ui.tsx (see above)
          - src/styles/calls.css
  - src/pages/attendance/SentLater.tsx
  - src/glass/buttons.tsx (see above)
  - src/glass/useGlass.ts
- src/pages/attendance/BreakCard.tsx
  - src/components/ui.tsx (see above)
  - src/pages/attendance/shared.tsx (see above)
  - src/pages/attendance/lunch.tsx
    - src/components/ui.tsx (see above)
  - src/glass/buttons.tsx (see above)
- src/pages/attendance/MyHistory.tsx
  - src/components/ui.tsx (see above)
  - src/pages/attendance/shared.tsx (see above)
  - src/pages/attendance/SentLater.tsx
  - src/pages/attendance/lunch.tsx (see above)
- src/pages/attendance/TeamBoard.tsx
  - src/components/People.tsx (see above)
  - src/components/ui.tsx (see above)
  - src/pages/attendance/shared.tsx (see above)
  - src/pages/attendance/SentLater.tsx
  - src/pages/attendance/lunch.tsx (see above)
- src/pages/attendance/MonthlyReport.tsx
  - src/components/ui.tsx (see above)
  - src/pages/attendance/shared.tsx (see above)
  - src/pages/attendance/SentLater.tsx
  - src/pages/attendance/lunch.tsx (see above)
- src/pages/attendance/Presence.tsx
  - src/components/People.tsx (see above)
  - src/components/ui.tsx (see above)
  - src/pages/attendance/shared.tsx (see above)
  - src/styles/comms.css
- src/pages/attendance/Leave.tsx
  - src/styles/leave.css
  - src/components/ui.tsx (see above)
  - src/components/Attachments.tsx
    - src/components/ui.tsx (see above)
    - src/components/useOpenFile.ts
      - src/components/ui.tsx (see above)
    - src/components/DropZone.tsx
    - src/components/FilePreview.tsx
  - src/components/DropZone.tsx
  - src/glass/buttons.tsx (see above)
  - src/glass/useGlass.ts
- src/pages/attendance/shared.tsx (see above)
- src/pages/attendance/CheckinFix.tsx
  - src/styles/leave.css
  - src/styles/checkinfix.css
  - src/components/ui.tsx (see above)
  - src/pages/attendance/shared.tsx (see above)
  - src/glass/controls.tsx (see above)
  - src/glass/buttons.tsx (see above)
  - src/glass/useGlass.ts
- src/pages/attendance/SiteVisits.tsx
  - src/components/ui.tsx (see above)
  - src/pages/attendance/shared.tsx (see above)
- src/styles/admin.css
Libs/hooks (direct): `lib/auth`, `lib/time`. Icons: `lucide-react`.

## /chats, /chats/:id, /chats/project/:projectId (Chats)
Entry: `src/pages/Chats.tsx`
Layout: AppShell; phone tab root "Chats" (an open conversation is pushed on top with Back).
Shows: `.chats-layout` with `aside.chat-list.glass` (rows: avatar or `ChatTile`, name, time, last message, unread `badge`; "New group" / "New chat" buttons) and `section.chat-pane.glass` (header with the other person or group and voice/video call buttons; `CommentThread` messages and a composer with voice notes, files and polls). Each list row has a long-press menu (Catch up, mark read...). Phones show one pane at a time.
Dependencies:
- src/styles/comms.css
- src/styles/chats.css
- src/calls/CallScreen.tsx
  - src/components/ui.tsx
    - src/glass/controls.tsx
      - src/glass/useGlass.ts
    - src/glass/buttons.tsx
      - src/glass/useGlass.ts
    - src/glass/popups.tsx
    - src/glass/useGlass.ts
    - src/components/Sheet.tsx
    - src/components/Illustrations.tsx
  - src/styles/calls.css
- src/components/PageHead.tsx
- src/components/CommentThread.tsx
  - src/styles/chats.css
  - src/components/ContextMenu.tsx
  - src/components/FilePreview.tsx
  - src/components/Offline.tsx
    - src/styles/offline.css
    - src/components/ui.tsx (see above)
  - src/components/ui.tsx (see above)
  - src/components/People.tsx
    - src/styles/people.css
    - src/components/ui.tsx (see above)
    - src/calls/CallScreen.tsx (see above)
  - src/components/Voice.tsx
    - src/styles/voice.css
    - src/components/ui.tsx (see above)
  - src/components/useOpenFile.ts
    - src/components/ui.tsx (see above)
  - src/components/DriveLinks.tsx
    - src/components/ui.tsx (see above)
  - src/components/DropZone.tsx
  - src/components/Polls.tsx
    - src/styles/polls.css
    - src/components/ui.tsx (see above)
  - src/components/Forward.tsx
    - src/components/ui.tsx (see above)
    - src/components/ChatTile.tsx
      - src/components/ui.tsx (see above)
      - src/components/Brand.tsx
  - src/components/PinnedBar.tsx
  - src/components/CheckWording.tsx
    - src/components/ui.tsx (see above)
- src/components/ui.tsx (see above)
- src/components/People.tsx (see above)
- src/components/Brand.tsx
- src/components/ChatTile.tsx (see above)
- src/components/Swipe.tsx
- src/components/ContextMenu.tsx
- src/components/CatchUp.tsx
  - src/components/Sheet.tsx
Libs/hooks (direct): `lib/api`, `lib/auth`, `lib/chats`, `lib/online`, `lib/supabase`, `lib/time`, `lib/types`. Icons: `lucide-react`.

## /inbox (Inbox)
Entry: `src/pages/Inbox.tsx`
Layout: AppShell; phone tab root "Inbox".
Shows: `PageHead` "Inbox" with "N unread" / "You're all caught up" (+ "Catch up" and a `btn glassy` "Mark all read"), `SearchField`, `Segmented` (All / Unread / Mentions / Assigned to me / Assigned by me / Archived), one `.glass.card` (padding 8) list of `.notif` rows in `SwipeRow`s (on phones swipe right = read/unread, left = archive), unread rows styled `.notif.unread`, long-press `ContextMenu`; `CatchUp` sheet.
Dependencies:
- src/styles/comms.css
- src/components/PageHead.tsx
- src/components/Swipe.tsx
- src/components/ContextMenu.tsx
- src/components/CatchUp.tsx
  - src/components/Sheet.tsx
- src/components/ui.tsx
  - src/glass/controls.tsx
    - src/glass/useGlass.ts
  - src/glass/buttons.tsx
    - src/glass/useGlass.ts
  - src/glass/popups.tsx
  - src/glass/useGlass.ts
  - src/components/Sheet.tsx
  - src/components/Illustrations.tsx
- src/pages/home/data.ts
Libs/hooks (direct): `./home/data`, `lib/api`, `lib/auth`, `lib/supabase`, `lib/time`, `lib/types`. Icons: `lucide-react`.

## /settings and /settings/:section (Settings)
Entry: `src/pages/Settings.tsx`
Layout: AppShell. Phones: a list page, each section opens as its own page. Computers: `nav.settings-nav.glass` + the section side by side.
Shows: iOS-style grouped lists: a profile row (avatar, name), then `.group-title` + `.group` of `.group-row` links, each with a 30px solid tile icon in an iOS system colour (e.g. Notifications `#FF3B30`, Appearance `#007AFF`, Team `#5856D6`, Working hours `#FF9500`, Office and sites `#34C759`), label, hint and chevron. Sections: Profile, Notifications, Appearance, Password, Team, Working hours, Office and sites, Google Drive, Excel trackers, Install and about (+ iPhone app in the native app).
Dependencies (the `ChangePassword` → `AppShell` edge is only `PhotoBackground`; AppShell's own tree is in `layouts.md`):
- src/components/PageHead.tsx
- src/components/ui.tsx
  - src/glass/controls.tsx
    - src/glass/useGlass.ts
  - src/glass/buttons.tsx
    - src/glass/useGlass.ts
  - src/glass/popups.tsx
  - src/glass/useGlass.ts
  - src/components/Sheet.tsx
  - src/components/Illustrations.tsx
- src/pages/ChangePassword.tsx
  - src/layout/AppShell.tsx  (only `PhotoBackground` is imported here; AppShell's tree is in layouts.md)
  - src/components/Brand.tsx
  - src/components/ui.tsx (see above)
  - src/glass/buttons.tsx (see above)
- src/pages/settings/common.tsx
- src/pages/settings/ProfileSection.tsx
  - src/components/People.tsx (see above)
  - src/components/ui.tsx (see above)
  - src/pages/settings/common.tsx
- src/pages/settings/NotificationsSection.tsx
  - src/components/ui.tsx (see above)
  - src/pages/settings/common.tsx
- src/pages/settings/AppearanceSection.tsx
  - src/components/ui.tsx (see above)
  - src/styles/appearance.css
- src/pages/settings/TeamSection.tsx
  - src/components/People.tsx (see above)
  - src/components/ui.tsx (see above)
  - src/pages/settings/common.tsx
- src/pages/settings/HoursSection.tsx
  - src/components/ui.tsx (see above)
  - src/pages/settings/common.tsx
- src/pages/settings/PlacesSection.tsx
  - src/components/ui.tsx (see above)
  - src/pages/attendance/shared.tsx (see above)
  - src/pages/settings/common.tsx
- src/pages/settings/DriveSection.tsx
  - src/components/ui.tsx (see above)
  - src/pages/settings/common.tsx
- src/pages/settings/TrackersSection.tsx
  - src/components/ui.tsx (see above)
  - src/pages/settings/common.tsx
- src/pages/settings/AboutSection.tsx
  - src/components/ui.tsx (see above)
  - src/components/Brand.tsx
  - src/pages/settings/common.tsx
- src/pages/settings/IphoneSection.tsx
  - src/components/ui.tsx (see above)
  - src/pages/settings/common.tsx
  - src/pages/settings/PhoneStatus.tsx
    - src/components/ui.tsx (see above)
    - src/pages/settings/common.tsx
- src/styles/admin.css
Libs/hooks (direct): `lib/auth`, `lib/people`, `lib/useMedia`, `native/platform`. Icons: `lucide-react`.

## /trackers/:id (Excel tracker)
Entry: `src/pages/TrackerPage.tsx`
Layout: AppShell.
Shows: a small back link (to the project's Tracker tab, or to Settings > Excel trackers), then `TrackerView`: the live Excel sheet as a styled table with summary figures (`tracker.css`), or an `Empty` state inside a `.glass.card`.
Dependencies:
- src/components/TrackerView.tsx
  - src/components/ui.tsx
    - src/glass/controls.tsx
      - src/glass/useGlass.ts
    - src/glass/buttons.tsx
      - src/glass/useGlass.ts
    - src/glass/popups.tsx
    - src/glass/useGlass.ts
    - src/components/Sheet.tsx
    - src/components/Illustrations.tsx
  - src/styles/tracker.css
- src/components/ui.tsx (see above)
Libs/hooks (direct): `lib/api`, `lib/trackers`. Icons: `lucide-react`.
