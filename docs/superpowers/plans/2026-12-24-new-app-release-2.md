# New app, release 2: targets, VOs, Work

**Goal:** everyone sees which EI they should be on now, how far it should be, and what goes in next; the VOs tab sorts the log by what matters.

**Spec:** `docs/superpowers/specs/2026-12-22-new-app-design.md`. Built task by task in this session, live after each passes its checks.

## What Hassan decided (24 December 2026)

- A target is the whole EI, for its whole team, on its date. Its percentage is moved by hand. Steps stay an optional list on the task and are not targets.
- Imthath plans Capella, Raabith plans HOAS, Hassan plans KSU and Bawabah. He can see and change everything.
- EI-246, EI-267, EI-271, EIV-281, EI-264 and EI-243 are to be submitted by Thursday 7 January 2027.
- EI-268 and EI-280 are different, so both stay open.
- The three Bawabah EIs keep 31 December.

## What changed since the spec

"Sort VOs" assumed 24 VOs with nobody on them. All 21 now have people, and the 13 being prepared have dates and tasks. So there is no `targets` table: a task is the target for work, a submission is the target for sending.

## Database (0073, then the six dates in 0074)

- `tasks.variation_id`, set for the 13 by project and number. One date: changing the task's date changes the EI's expected date, and the other way round.
- Only a planner changes the date of an EI's task: managers and seniors, or the leader of that project. Everyone else is told who plans it.
- `plan_vo(p_variation, p_due, p_people, p_title)`: the date and people of an EI in one go, one message per person. An
  EI being prepared gets a task if it has none; a ready one gets a submit-by date.
- `move_target(p_task, p_progress)`: anyone on the task, 0 to 95. Handing in stays with the check-out update and the task page, so a slip of the thumb never sends work to be checked.
- When Hassan approves an EI's task, its VO moves to "Ready for Submission"; opened again, it goes back. When a ready VO's submission is marked sent, its status becomes "Submitted"; opened again, it goes back.
- A leader moving a date tells Hassan once. Reminders are already gathered into one morning message (0067).

## Pace, in the app (`src/next/target.ts`, tested)

- The dates in the EI list follow one another for each team, so an EI's window starts when the same people's previous EI is due (or when the task was made, for the first). Same date: side by side.
- Where it should be today: the working days gone in the window. This week's mark: the same at the end of the week.
- Words: "On track" within 10 points of today's mark, otherwise "Behind", both only for the people on it, their leader, managers and seniors. Never moved yet: "No progress given yet", not "Behind". Not begun: "Starts Mon 11 Jan". Late, on hold and being checked as before.

## Screens

- **Targets** (`/targets`): the programme from now to the last date, by project, today marked. Mine or the team's; by project or by date. Submit-by dates are diamonds. Tap for the sheet: move it, plan it, open the task.
- **Today and Work:** the targets card replaces the task card. What is under way first, this week's mark on the bar.
- **VOs** (`/vo-log` with nothing after it): the log in the new look, sorted by date, amount, project or stage, with a filter. The full log, its Excel and its imports are one tap away, and every old link still opens them.
- **Work's VO card** counts what is past its target date, not the 35-day date that has passed for everything.

## Checks

- Local copy: a leader plans his project and not another's; a member moves progress and cannot change a date; Hassan does both; one message each; old task page still works; both statuses follow.
- Phone, desktop, day, night, contrast, movement off, all eight people.
- Live: 13 links, 6 submissions, nothing else changed; READY; runtime errors.
- Pushed away from 8:15 to 8:45 am and 5:15 to 6:00 pm.
