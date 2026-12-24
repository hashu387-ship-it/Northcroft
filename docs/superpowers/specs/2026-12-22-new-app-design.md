# New app: design

Status: approved on 23 December 2026. Release 1 is being built, on the manager's account first.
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
- Look: for professionals, and liquid glass on the whole app. The layout follows a reference picture he
  sent: one idea a card, one main button, big clear numbers. He then asked for a new typeface, more colour
  and professional icons. The cartoon figures, 3D site and confetti shown in earlier drafts are rejected.
- Design rules: the free Appllama app design skill (MIT). Its paid library of app screens is not used.

## The idea

**One list of targets.** Any open VO, EI, submission or task with a person and a date is a target.
Nobody types it twice: finishing the target moves the VO or EI, and the other way round.

**Six places** (24 December; four before). Today, Work, VOs, Times, Team, Chat. Search opens out of the bar. Notifications and settings sit in the header.

### Today

- Check in or out, in one strip.
- If something is late: a private card, "What would help?", with three answers: I can finish it today,
  I need a new date (goes to the manager), I am stuck (says who or what is awaited).
- The team's week: a large "9 of 14" and one bar a day. Grey is finished, blue is today, dashed is
  still to come. If a target is sent back, the number goes down again.
- Your targets this week, each with a progress bar. Tap to move it or finish it.
- The manager sees decisions instead, one card at a time: finished work, new dates, leave, check-in
  fixes, repeated lateness. Below them: open VOs with nobody on them, the team's week, who is in, and
  what is waiting with the JV.
- Anything that changes a target, an answer or a check-out can be undone for a few seconds.

### Checking out is the daily update

The app writes the update from what moved that day. The person checks it, adds a line if they want,
and leaves. One action replaces two, and removes the evening reminders.

### Sort VOs (manager, first use)

Not needed any more: the EI list of 23 December put people and dates on them. See the release 2 plan.

One card per open VO with no person: pick who, pick a date, pick small, medium or large. This is
what switches targets on. The contract date stays as it is; the target date is separate.

### Work

The week as a construction programme (Sunday to Thursday, today marked), mine or the team's. Then
projects and registers: VO log, EIs, submissions, Excel trackers.

### Team

Who is in, the reward the team is working towards, top three by points, thank-yous. Managers also see
the week's arrival times, with late ones marked.

## Rules

- **Points** come from finished work the manager approved: small 5, medium 10, large 20; 2 extra for
  a day or more early, half when late. A thank-you gives none.
- **Arrival times never give or cost points.** A field study of an attendance award found it helped
  late workers for a while, but was gamed, and made the punctual workers less efficient (Gubler and
  others, 2016, Organization Science).
- **Ranking:** everyone sees the top three and their own place. Only managers see the full table.
- **Late arrival** (changed 23 December: up to 5 minutes is fine, then a small note names the other late days): the app privately asks for a reason (traffic, family,
  went to site first, had permission, other). Second time in a week, the manager is told, with the
  reasons and a suggested kind message. Since 24 December everyone sees everyone's times; lateness only shows to
  the person, their leader, managers and seniors.
- **Behind:** the private card shows the day after a target slips. Still not moving two working days
  later, or a second slip that week, the manager is told.
- **Quiet:** at most three automatic messages a day per person (check in, your day, check out), none
  after 6 pm. Messages from people, calls and approvals are not counted.
- **Lunch breaks:** switched off for everybody on 23 December, at the manager's request ("also remove lunch break
  notification, lunch break check in, check out"). No break buttons in the new app, no lunch messages in either.
  The way back is Settings, Working hours, "Lunch break rules on". Past breaks stay in the records.
- The before-8:00 confetti goes. Finishing a target moves the number and the day's bar, and nothing else.

## What stays, what moves

- Stays: logins, all history, projects, VO log, registers, submissions, files, PDF, Excel, drawing and
  image tools, chats, calls, leave, reports, Excel trackers, the iPhone and Android apps.
- Rebuilt: every screen's look, navigation, Home, tasks, attendance, daily updates, notifications.
- Calendar shows target dates and leave by itself. Repeating tasks become repeating targets.
- BOQ, site visits and signatures move to More. Nothing is deleted from the database.

## How it is built

- Same React, Vite and Supabase base, already current. The database grows by migration only.
- One set of design tokens and one small glass component set replace the ten stacked style files (about
  10,600 lines) and the current glass kit. An old screen keeps its old styles until it is replaced.
- One typeface, IBM Plex Sans (open licence), served from our own site so it loads without Google.
- No targets table: a task or a submission with a date is the target (release 2). New tables: points, thanks, rewards, late reasons. Row-level security on each. Points are written by the database,
  never by the phone.

## The look

The manager chose it on 23 December: the colours, icons and movement of a Liquid Glass components video he
sent, with the Silk background behind the glass.

- **Everything is glass:** cards, switches, bottom bar, sheets and messages. White glass by day, smoked black
  glass with a bright hairline rim at night.
- **Cards** hold one idea each, the number first and large, then what it means in plain words.
- **Behind the glass** is Silk: four flowing sheets with crisp, lit edges, so the glass can be seen bending them.
  Sea and sand colours by day, black and deep blue at night. The top stays quiet because the greeting sits on it.
  It is drawn in code, once per screen size, never downloaded.
- **Shapes:** cards 28, inner panels 18, sheets 34, buttons, switches and the bar fully round.
- **Typeface:** IBM Plex Sans, served from our own site. It is made for business and engineering text: the
  capital I has serifs and the 1 has a foot, so EI-118 and VO-031 cannot be misread, and money figures line up.
- **Colours:** the video's hues, a step deeper ("use more suitable colours also", 23 December), because white signs
  on its orange and green were only 2 to 1. Every sign is now 3.3 to 1 or more. The main button runs from #2b94ff to
  #0a6bde so its white words pass 4.5 to 1.
- **One colour per kind of thing, the same everywhere:** tasks blue #0a78e6, VOs navy #2f55b8, EIs and new requests
  violet #7552e0, calendar cyan #0b86b8, leave, time and calls teal #0c8c91, attendance and daily updates green
  #1c9a4b, Excel its own green #107c41, submissions orange #d96a08, waiting amber #c97a06, workload and points gold
  #a8760c, announcements and thank-yous rose #c23f93, BOQ bronze #94673c, files slate #5b6472. **Projects use the
  project's own colour** from its page. **Red #d92d35 is only for late**, deleting and unread badges.
- **Older screens in the new frame** take the same blue for what is chosen and for main buttons, where the current
  app uses dark red and navy. The current app itself is unchanged.
- **Status is always written.** Done, late and waiting show an icon and the word, never colour alone.
- **People** show their profile photo, or white initials on their colour. No drawn characters.
- **Icons** are Phosphor Icons (MIT), solid: black on light grey circles, white on a solid colour where the colour
  means something. At night the circles become rounded squares of dark glass. No other icon set is mixed in.
- **Wide screens** use two or three columns of the same cards, not a stretched phone.

### How the glass works

- **Cards bend on every phone, iPhones included.** One canvas sits behind the page. A small WebGL shader
  draws the Silk background and bends it through each card with Snell's law (glass 1.5) and a rounded edge, then
  frosts the middle so text stays readable. Red and blue bend slightly less and more than green, which
  gives the thin colour at the rim.
- The canvas scrolls with the page, so a card and its glass never come apart. The background moves more slowly
  than the page and the light turns a little, which is what makes the glass look alive.
- It draws only while something moves. At rest it draws nothing.
- **The bottom bar and sheets** float over live text, so they use an SVG displacement filter on the
  browser's own backdrop. That bends on Chrome, Edge and Android. Safari does not run it yet (WebKit bug
  245510, still open), so on iPhones those two are blurred glass with the same rim.
- **Strength is the person's choice:** Clear, Frosted or Solid, in Appearance. Solid is plain cards on
  plain grey with no effects. It is the starting choice when the phone asks for more contrast, and on
  Chrome and Edge also for less transparency.
- A phone without WebGL 2 gets plain cards.
- **Readable first:** 4.5 to 1 for text, 3 to 1 for large numbers, in all three strengths, day and night.
- **Speed gate:** tried on a real iPhone and a mid-range Android before the team gets it. If a phone
  drops frames, it starts in Solid.

### Movement

Springs, measured from the video: buttons and switches settle in 0.45 s, sheets and folds in 0.54 s, the bar in
0.6 s. The highlight slides to the tab that was tapped, the search button opens out of the bar into a field, a
switch slides, a sheet follows the finger down. Nothing loops except a small spinner while something is sending.
All of it is off with the Movement switch, or when the phone asks for reduced motion.

## Order of release

Each release goes live for everyone when it passes its checks.

1. The new look in glass, four tabs, Today, check in, check out with the update, quiet rules.
2. Sort VOs, targets, Work.
3. Team week, points, ranking, thank-yous, rewards, private help.
4. Projects, VO log, EIs, submissions, trackers.
5. Chat, calls, notifications, people pages.
6. Files, reports, settings, More. Then the old styles are removed.

Until release 3 the team week is not shown. Until release 2 Today lists the existing tasks.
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
