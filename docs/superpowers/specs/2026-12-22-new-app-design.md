# New app: design

Status: draft, waiting for the manager's approval. Nothing is built yet.
Clickable mockup: `2026-12-22-new-app-mockup.html` (sample names and figures).

## Why

The manager asked for a full redesign and rethink: a fresher look, better ways to record and follow
the team's work and attendance, and a way to motivate people who come late or fall behind.

What the live data showed (totals only, 23 October to 22 December 2026):

- 16 tasks ever, none since 30 November. The 4 open ones are all past due.
- 64 of December's 74 daily updates mention no task.
- 52 of 282 check-ins were late. 33 of those were 30 minutes or less.
- 69 check-ins have no check-out.
- About 157 notifications per person in 30 days. The lunch office check was missed 125 times of 126.
- 24 VOs are really open. All 24 have a date that has passed, and none has a person on it.
- Never used: calendar events, BOQ, repeating tasks, site visits, signatures.

So the main gap is not attendance. The app has no live targets, so nobody can be on or off them.

## What the manager decided

- Targets come from project deadlines (VO log, EIs, submissions).
- Late or behind: help the person privately first, then tell the manager if it happens again that week.
- Motivation: own progress and a team goal, thank-yous, real rewards, and points with a ranking.
- Rebuild screen by screen, live for everyone as each screen is ready.
- Look: calm, one accent (`.superdesign/design-system.md`).

## The idea

**One list of targets.** Any open VO, EI, submission or task with a person and a date is a target.
Nobody types it twice: finishing the target moves the VO or EI, and the other way round.

**Four places.** Today, Work, Team, Chat. Search, notifications and settings sit in the header.

### Today

- Check in or out, in one strip.
- If something is late: a private card, "What would help?", with three answers: I can finish it today,
  I need a new date (goes to the manager), I am stuck (says who or what is awaited).
- The team tower: one floor per finished target this week. If a target is sent back, its floor comes down.
- Your targets this week, each with a progress ring. Tap to move it or finish it.
- The manager sees decisions instead, one card at a time: finished work, new dates, leave, check-in
  fixes, repeated lateness.

### Checking out is the daily update

The app writes the update from what moved that day. The person checks it, adds a line if they want,
and leaves. One action replaces two, and removes the evening reminders.

### Sort VOs (manager, first use)

One card per open VO with no person: pick who, pick a date, pick small, medium or large. This is
what switches targets on. The contract date stays as it is; the target date is separate.

### Work

The week as a construction programme (Sunday to Thursday, today marked), mine or the team's. Then
projects and registers: VO log, EIs, submissions, Excel trackers.

### Team

Who is in, the reward the team is working towards, top three by points, thank-yous.

## Rules

- **Points** come from finished work the manager approved: small 5, medium 10, large 20; 2 extra for
  a day or more early, half when late. A thank-you gives none.
- **Arrival times never give or cost points.** A field study of an attendance award found it helped
  late workers for a while, but was gamed, and made the punctual workers less efficient (Gubler and
  others, 2016, Organization Science).
- **Ranking:** everyone sees the top three and their own place. Only managers see the full table.
- **Late arrival:** past the 10 minutes' grace, the app privately asks for a reason (traffic, family,
  went to site first, had permission, other). Second time in a week, the manager is told, with the
  reasons and a suggested kind message. Colleagues see "In", not the time.
- **Behind:** the private card shows the day after a target slips. Still not moving two working days
  later, or a second slip that week, the manager is told.
- **Quiet:** at most three automatic messages a day per person (check in, your day, check out), none
  after 6 pm. Messages from people, calls and approvals are not counted.
- **Lunch office check:** switched off. Start and close break stay for those who go out.
- The before-8:00 confetti goes; celebrations are for finished work.

## What stays, what moves

- Stays: logins, all history, projects, VO log, registers, submissions, files, PDF, Excel, drawing and
  image tools, chats, calls, leave, reports, Excel trackers, the iPhone and Android apps.
- Rebuilt: every screen's look, navigation, Home, tasks, attendance, daily updates, notifications.
- Calendar shows target dates and leave by itself. Repeating tasks become repeating targets.
- BOQ, site visits and signatures move to More. Nothing is deleted from the database.

## How it is built

- Same React, Vite and Supabase base, already current. The database grows by migration only.
- One set of design tokens and one small component set replace the ten stacked style files (about
  10,600 lines) and the glass kit. An old screen keeps its old styles until it is replaced.
- Headings and figures in Saira Semi Condensed, the typeface of the weekly report. Text in the system font.
- Motion only answers an action, and is off under reduced motion.
- New tables: targets (person, date, size, progress, state, link to its VO, EI, submission or task),
  points, thanks, rewards, late reasons. Row-level security on each. Points are written by the database,
  never by the phone.

## Order of release

Each release goes live for everyone when it passes its checks.

1. New look, four tabs, Today, check in, check out with the update, quiet rules.
2. Sort VOs, targets, Work.
3. Tower, points, ranking, thank-yous, rewards, private help.
4. Projects, VO log, EIs, submissions, trackers.
5. Chat, calls, notifications, people pages.
6. Files, reports, settings, More. Then the old styles are removed.

Until release 3 the tower is not shown. Until release 2 Today lists the existing tasks.
Each release is type-checked, built, and clicked through in phone and desktop sizes, light and dark,
for a member and a manager, and has a rollback point.

## Approaches considered

- **Staged rebuild on the same data (chosen).** The team never loses a day of attendance. New and old
  screens sit side by side until the last release.
- **A separate new app beside the old one.** Safer to try first, but the team waits for all of it. The
  manager chose live.
- **Empty start with a new database.** Loses attendance history, VOs, chats and files. Rejected.

## Not included

Pay or salary links, tracking location in the background, screen monitoring, public shaming of any kind.
