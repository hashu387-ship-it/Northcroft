# New app, release 1: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The new look, four tabs, Today, check in, check out with the update, and the quiet rules, live on Hassan's account only.

**Architecture:** One column, `profiles.new_app`, decides which app a person gets: the screens read it and the
database reminders read it, so the look and the quiet rules always arrive together. New code lives in `src/next/`
under an `nx-` class prefix, because the app has 10,600 lines of existing CSS using names like `.card` and `.btn`.
Recording a check-in stays one piece of code, lifted out of the old card and used by both apps.

**Tech stack:** React 19, Vite, TypeScript, Supabase (Postgres), WebGL 2, Node's own test runner, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-22-new-app-design.md`, mockup `2026-12-22-new-app-mockup.html`.

## Global constraints

- Every push deploys production. Nothing may change for anyone whose `new_app` is false.
- New dependency: `@fontsource/ibm-plex-sans` only. Icons are copied paths from Phosphor Icons 2.1.1 (MIT).
- No emojis. Plain words. Status is always written, never colour alone.
- Text 4.5 to 1, large numbers 3 to 1. Touch targets 44 px. Springs 0.45 to 0.6 s, off under reduced motion or the Movement switch.
- Cards 28, inner panels 18, sheets 34, controls fully round.
- Every new rule sits under `.nx` or `:root[data-nx]`, every variable and class starts with `nx`, so nothing reaches the
  current app. Old screens in the new frame change only their blue (chosen, main buttons) and the background.
- The new app is off on a device without `color-mix()`: the old app opens instead.
- Riyadh time everywhere, through `src/lib/time.ts`.
- Schema changes by `apply_migration` only, each with its reversal written down.

## What he decided on 22 December

- Practice view on his own account for the team member's side. Nothing is saved or sent from it.
- Quiet rules start for a person when that person gets the new app.
- 23 December: lunch breaks off for everybody; no break buttons in the new app.
- 23 December: "use more suitable colours also": one deeper colour per kind of thing, projects in their own colour.
- 23 December: "Build with Silk", with the colours, icons and movement of the video he sent. Take `BG`, `silk()` and
  `paint()` from the mockup into one file, `backdrop.ts`.

## Order, and what must not break

1. The check-in move is its own commit with nothing else in it. It is the only change to code the team runs every
   morning, so it is pushed outside 8 to 9 am and 5 to 6:30 pm Riyadh.
2. The new frame is chosen in `Gate`, beside `AppShell`, and must do everything `AppShell` does behind the screen:
   live updates, online tracking, service worker, badge, offline sending, calls, iPhone and Android parts, Face ID,
   search, person cards, menus, pop-ups, the update bar, the password and profile set-up gates.
3. `notify()` decides from the message type, its title, the time and today's count, in one pure function that can be
   tested minute by minute. Types it does not know are sent as they are today.
4. Going live: code first, then the migration, then the switch on Hassan's row.

## Review focus

1. Check-out refused (not at the office) after the update was sent: the words stay, the refusal shows, trying again works.
2. No signal: check-in and check-out are kept on the phone, as today, and the person is told the update was not sent.
3. A page taller than the canvas limit, or a phone without WebGL 2: plain readable cards, not a blank page.
4. A manager who may not see times (Fawaz) must not see arrival times, and a member must not get them from the database.
5. Leaving the practice view by any route leaves no trace in the database.
6. More than 16 cards on a page: only the ones on screen are counted, so none is left as bare words on Silk.

## Where each card on the old Home goes

| Old Home | New app |
|---|---|
| Greeting, date | Today header |
| New task button | Today, "Your tasks" and Work |
| Open, late, to review | Today: "Your tasks" count, "For you to decide" |
| Working now | Today, "Also today" row |
| Check-in card, update card | Today, check-in strip and check-out sheet |
| To review, task OKs, holds, leave, check-in fixes | Today, "For you to decide" |
| Next up | Today, "Your tasks" |
| My EIs, submissions, tracked, trackers, events, BOQ alerts, last 7 days | Today, "Also today" rows, only when there is something |
| Team today | Today and Team, "In today" |
| Announcements | Today, own card while one waits for a reply |
| Team updates | Today (manager), "Also today" row |
| Install banner | Today, top |

Inbox leaves the bar, so the header has a bell with the unread count. Everything else stays under Work, Team or the
account picture. Old screens open inside the new frame with a back button and the Silk background.

---

### Task 1: the switch and the quiet rules

**Files:** Create `supabase/migrations/0067_new_app_and_quiet_rules.sql`, `supabase/rollback/0067_down.sql`.

**Produces:** `profiles.new_app boolean not null default false`; `quiet_choice(type, title, local time, sent today)`; `day_lines` table;
`send_your_day(timestamptz)`; `team_in_today()` returning `(user_id uuid, state text)`; `undo_check_out()`.

Rules, for people with `new_app` only:

| Message | What happens |
|---|---|
| Time to check in (8:30) | Sent |
| Due today, due soon, overdue, waiting for review or OK, VO, BOQ, event, submission, weekly check | Collected and sent as one "Your day" message at 9:05 |
| Time to check out (5:30 pm) | Sent |
| Daily update reminders | Not sent; checking out covers it |
| Lunch message, office check, missed check, 5 minutes left, break 15 minutes over | Not sent |
| Manager's "5 of 7 sent" at 6:00 pm | Sent, as the manager's end of day |
| Any automatic message after 6:00 pm, or a fourth one that day | Not sent |

- [ ] `notify()` is the one gate, so no reminder can slip past it.
- [ ] `break_tick()` leaves new-app people out of the office check and out of the watchers' list.
- [ ] `protect_profile()` stops a member switching themselves over.
- [ ] `undo_check_out()` works on your own check-out, today, for two minutes.
- [ ] Test inside a transaction that is rolled back: a new-app person and an old-app person get the messages above
  and exactly today's messages, in that order. Then apply.

### Task 2: the frame and the look

**Files:** Create `src/next/{flag,icons,backdrop,scene,theme.css,ui,Shell}`; modify `src/layout/AppShell.tsx`,
`src/lib/types.ts`, `src/lib/colour.ts` (its preview list becomes empty).

**Produces:**
- `useNewApp(): { on: boolean; allowed: boolean; set(on: boolean): void }`
- `Icon({ n }: { n: IconName })`, `Tile({ n, tone, small })`, `Card({ title, side, icon, tone, wide, children })`,
  `Btn`, `Bar({ value, tone })`, `Seg`, `Status({ kind, children })`, `Columns({ children })`
- `Page({ children })`: puts the glass canvas behind its cards.

- [ ] Logic tests first (`tests/next.test.ts`, run by `node --test`), then the parts.
- [ ] Glass is off (plain cards) without WebGL 2, with over 16 cards in view at once, or when the person picks Solid.
- [ ] A person can go back to the old app at any time in Settings, Appearance.

### Task 3: Today, Work, Team

**Files:** Create `src/next/{words.ts,Today,decide,Work,Team}.tsx`; modify `src/App.tsx`, `src/components/AppPopups.tsx`
(the pop-ups that repeat what Today shows stay away in the new app).

**Produces in `words.ts`** (pure, tested in `tests/next.test.ts`): `dueWords`, `sinceWords`, `isLate`, `weekOf`.

### Task 4: check in, check out, practice

**Files:** Create `src/lib/recordAttendance.ts` (lifted from `CheckInCard`), `src/next/{day.ts,checkin.tsx,practice.tsx}`;
modify `src/pages/attendance/CheckInCard.tsx` to use it.

- [ ] The old Check in page behaves exactly as before; compare by running the same smoke test on it before and after.
- [ ] Practice keeps everything in memory. The test fails if any write reaches the network.

### Task 5: prove it and switch it on

- [ ] `npm run build`, `node --test`, smoke run with a pretend Supabase: manager and member, phone and desktop, day and
  night, Clear, Frosted and Solid; no sideways scroll, no page errors, text contrast as above.
- [ ] Same run with `new_app` false: the old app, pixel for pixel, on Home, Check in and Tasks.
- [ ] Push, wait for READY, set `new_app` on Hassan's row only, confirm the other eight are false.

**Way back:** Settings, Appearance, "New app" off (at once, on that device); or `new_app = false` in the database
(everywhere); or roll back to deployment `dpl_ELvxHeo4W9jjHLmyTkkTRN15vPFm` (46b413c). Switching the look off on a device
does not switch the quiet rules off; those follow the person, in the database.
