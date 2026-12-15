import "@/styles/comms.css";
import { useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  AlarmClock,
  CalendarDays,
  CircleCheck,
  ClipboardList,
  Layers,
  LogIn,
  LogOut,
  MapPin,
  Megaphone,
  Plus,
  TriangleAlert,
  Users,
} from "lucide-react";
import { InstallBanner } from "@/components/InstallBanner";
import { TaskForm } from "@/components/TaskForm";
import { TaskRow } from "@/components/TaskRow";
import { useApprover, useTaskRequests } from "@/lib/taskApproval";
import { OnlineCard } from "@/components/OnlineCard";
import { MyEisCard } from "@/components/MyEisCard";
import { SubmissionsHomeCard } from "@/components/Submission";
import { TrackedHomeCard, WorkingNowStrip } from "@/components/Tracked";
import { TrackersHomeCard } from "@/components/TrackerView";
import { openPersonCard } from "@/components/People";
import { TeamTodayPresence } from "./attendance/Presence";
import { LeaveToApproveCard } from "./attendance/Leave";
import { MyUpdateHomeCard, TeamUpdatesHomeCard } from "./updates/HomeCards";
import { LastSevenDaysCard } from "./updates/LastSevenDays";
import { leaveByDay, useTeamLeave } from "@/lib/leave";
import { VoiceNote } from "@/components/Voice";
import { Avatar, CountUp, Empty, Loading, Pill, PriorityFlag, useToast, PersonNames } from "@/components/ui";
import { useChecklistCounts, useInvalidate, usePeople, useProjectMap, useSettings, useTasks } from "@/lib/api";
import { useAuth, useMe } from "@/lib/auth";
import { useTaskSignoff, waitingOn } from "@/lib/signoff";
import { BOQ_STATUS, EVENT_KIND } from "@/lib/constants";
import { errorMessage } from "@/lib/supabase";
import {
  addDays,
  diffDays,
  DOW_SHORT,
  dow,
  fmtClock,
  fmtDue,
  fmtDuration,
  fmtLongDate,
  fmtMinutes,
  fmtTime12,
  greeting,
  isWorkday,
  timeAgo,
  todayISO,
} from "@/lib/time";
import type { Attendance, Profile, Task } from "@/lib/types";
import { ownersOf } from "@/lib/people";
import {
  acknowledge,
  needsMyAck,
  useAnnouncementsWithAcks,
  useAttendanceOn,
  useBoqAlerts,
  useEventsBetween,
} from "./home/data";

export default function Home() {
  const me = useMe();
  const { canAssign } = useAuth();
  const signoff = useTaskSignoff();
  const today = todayISO();
  const [newTask, setNewTask] = useState(false);
  const firstName = me.short_name.split(" ")[0];
  // Someone who only gives out tasks (the Commercial Head) sees the team's numbers, not their own.
  const givesOnly = me.assignable === false;

  const mine = useTasks({ assigneeId: me.id, openOnly: true });
  const allOpen = useTasks({ openOnly: true });

  const teamOpen = allOpen.data ?? [];
  const myOpen = givesOnly ? teamOpen : mine.data ?? [];
  const tasksLoading = givesOnly ? allOpen.isLoading : mine.isLoading;
  const overdue = myOpen.filter((t) => t.due_date && t.due_date < today && t.status !== "in_review" && t.hold !== "on");
  // Waiting on me: my check, my final OK, or (with one reviewer) my review.
  const toReview = teamOpen.filter((t) => waitingOn(t, signoff) === me.id);
  const myInReview = myOpen.filter((t) => t.status === "in_review");
  const finalOk = toReview.filter((t) => t.review_stage === "final").length;

  const dueToday = myOpen.filter((t) => t.due_date === today).length;
  // One plain-English line under the greeting.
  const summary = tasksLoading
    ? "Loading your day..."
    : givesOnly
      ? `${teamOpen.length} ${teamOpen.length === 1 ? "task is" : "tasks are"} open across the team${overdue.length ? `, ${overdue.length} overdue` : ""}.${
          toReview.length ? ` ${toReview.length} ${toReview.length === 1 ? "is" : "are"} waiting for your ${finalOk ? "final OK" : "review"}.` : ""
        }`
    : overdue.length
      ? `${overdue.length} overdue ${overdue.length === 1 ? "task needs" : "tasks need"} your attention${dueToday ? `, and ${dueToday} ${dueToday === 1 ? "is" : "are"} due today` : ""}.`
      : dueToday
        ? `${dueToday} ${dueToday === 1 ? "task is" : "tasks are"} due today, out of ${myOpen.length} open.`
        : myOpen.length
          ? `You have ${myOpen.length} open ${myOpen.length === 1 ? "task" : "tasks"} and nothing late.`
          : canAssign && toReview.length
            ? `${toReview.length} ${toReview.length === 1 ? "task is" : "tasks are"} waiting for your review.`
            : "You're all caught up. Nothing open right now.";

  const lateTeam = teamOpen.filter((t) => t.due_date && t.due_date < today && t.status !== "in_review" && t.hold !== "on").length;

  return (
    <div className="page home-calm">
      {/* The date, a greeting, one line about your day, and one button. */}
      <header className="hc-head home-title">
        <div className="grow">
          <span className="hc-date">{fmtLongDate(today)}</span>
          <h1>
            {greeting()}, {firstName}
          </h1>
          <p className="hc-line">{summary}</p>
          <div className="hc-actions">
            <button className="btn primary" onClick={() => setNewTask(true)}>
              <Plus /> New task
            </button>
          </div>
        </div>
        <button type="button" className="home-me hide-mobile" onClick={() => openPersonCard(me.id)} aria-label="Your profile">
          <Avatar person={me} size={56} />
        </button>
      </header>
      <InstallBanner />

      {/* Three numbers, each a way in. */}
      <nav className="hc-strip glass" aria-label="Your tasks at a glance">
        <Link to={givesOnly ? "/my-tasks?view=team" : "/my-tasks"}>
          <b>{tasksLoading ? "–" : <CountUp value={myOpen.length} />}</b>
          <span>{givesOnly ? "Open in the team" : "Open"}</span>
        </Link>
        <Link to={givesOnly ? "/my-tasks?view=team" : "/my-tasks"} className={overdue.length ? "late" : undefined}>
          <b>{tasksLoading ? "–" : <CountUp value={overdue.length} />}</b>
          <span>Late</span>
        </Link>
        {canAssign ? (
          <Link to="/my-tasks?view=review" className={toReview.length ? "review" : undefined}>
            <b>{allOpen.isLoading ? "–" : <CountUp value={toReview.length} />}</b>
            <span>To review</span>
          </Link>
        ) : (
          <Link to="/my-tasks" className={myInReview.length ? "review" : undefined}>
            <b>{mine.isLoading ? "–" : <CountUp value={myInReview.length} />}</b>
            <span>With reviewer</span>
          </Link>
        )}
      </nav>

      <WorkingNowStrip />

      <div className="hc-grid">
        <div className="hc-col">
          {!me.attendance_exempt && <CheckInCard />}
          <MyUpdateHomeCard />
          {canAssign && <ReviewCard tasks={toReview} loading={allOpen.isLoading} finalOk={signoff.on && !signoff.oneStep && signoff.final?.id === me.id} />}
          <TaskOkCard openTasks={teamOpen} />
          {canAssign && <LeaveToApproveCard />}
          {!givesOnly && <FocusCard tasks={myOpen} loading={mine.isLoading} />}
          <MyEisCard />
          <SubmissionsHomeCard />
          <TrackedHomeCard />
        </div>
        <div className="hc-col">
          {canAssign ? me.attendance_times === false ? <TeamTodayPresence /> : <TeamSnapshot /> : <OnlineCard />}
          <TrackersHomeCard />
          {canAssign && teamOpen.length > 0 && (
            <Link to="/my-tasks?view=team" className="hc-note glass">
              <span className="hc-note-icon">
                <Users />
              </span>
              <span className="grow">
                <b>Team tasks</b>
                <span>
                  {teamOpen.length} open{lateTeam ? `, ${lateTeam} late` : ""}. See them by person or by project.
                </span>
              </span>
            </Link>
          )}
          <EventsCard />
          <AnnouncementCard />
          <QsAlertsCard />
          <TeamUpdatesHomeCard />
          <LastSevenDaysCard />
        </div>
      </div>

      <TaskForm open={newTask} onClose={() => setNewTask(false)} />
    </div>
  );
}

/* ---------------------------------------------------------------- check-in */
function CheckInCard() {
  const me = useMe();
  const today = todayISO();
  const settings = useSettings().data;
  const q = useAttendanceOn(today, me.id);
  const row = q.data?.[0];
  const workday = isWorkday(today, settings?.work_days);

  let tone = "#1B3570";
  let icon = <LogIn />;
  let headline = "You haven't checked in yet";
  let sub: ReactNode = settings ? `Work starts at ${fmtClock(settings.work_start)}` : "";
  let pills: ReactNode = null;
  let button = (
    <Link to="/attendance" className="btn primary">
      <MapPin /> Check in
    </Link>
  );

  if (!row && !workday) {
    tone = "#5B74A8";
    headline = "It's the weekend";
    sub = "Check in only if you're working today.";
    button = (
      <Link to="/attendance" className="btn">
        <MapPin /> Check in
      </Link>
    );
  } else if (row && !row.check_out_at) {
    tone = "#30D158";
    icon = <CircleCheck />;
    headline = `Checked in at ${fmtTime12(row.check_in_at)}`;
    sub = `${row.in_place_name ?? "Location unavailable"} · ${fmtDuration(row.check_in_at, null)} so far`;
    pills = <AttendancePills row={row} />;
    button = (
      <Link to="/attendance" className="btn">
        <LogOut /> Check out
      </Link>
    );
  } else if (row) {
    tone = "#5B74A8";
    icon = <LogOut />;
    headline = `Checked out at ${fmtTime12(row.check_out_at)}`;
    sub = `In at ${fmtTime12(row.check_in_at)} · ${fmtDuration(row.check_in_at, row.check_out_at)} on the day`;
    pills = <AttendancePills row={row} />;
    button = (
      <Link to="/attendance" className="btn">
        View
      </Link>
    );
  }

  if (q.isLoading) {
    return (
      <div className="glass checkin-card">
        <div className="skeleton" style={{ width: 46, height: 46, borderRadius: 9 }} />
        <div className="grow stack" style={{ gap: 8 }}>
          <div className="skeleton" style={{ height: 16, width: "60%" }} />
          <div className="skeleton" style={{ height: 12, width: "40%" }} />
        </div>
      </div>
    );
  }

  return (
    <div className="glass checkin-card">
      <span className={tone === "#1B3570" || tone === "#5B74A8" ? "ic ic-plain" : "ic"} style={{ background: `linear-gradient(145deg, ${tone}, color-mix(in srgb, ${tone} 70%, #000))` }}>{icon}</span>
      <div className="grow">
        <div className="headline">{headline}</div>
        <div className="muted small">{sub}</div>
        {pills && <div className="row wrap" style={{ gap: 6, marginTop: 6 }}>{pills}</div>}
      </div>
      {button}
    </div>
  );
}

function AttendancePills({ row }: { row: Attendance }) {
  return (
    <>
      {row.late_minutes > 0 && <Pill tone="orange">Late {fmtMinutes(row.late_minutes)}</Pill>}
      {row.early_minutes > 0 && <Pill tone="orange">Left {fmtMinutes(row.early_minutes)} early</Pill>}
      {row.in_place_kind === "elsewhere" && <Pill tone="yellow">Off-site</Pill>}
      {row.in_place_kind === "unknown" && <Pill tone="gray">No location</Pill>}
    </>
  );
}

/* ---------------------------------------------------------------- tasks */
function FocusCard({ tasks, loading }: { tasks: Task[]; loading: boolean }) {
  const today = todayISO();
  const soon = addDays(today, 3);
  const focus = useMemo(
    () =>
      tasks
        .filter(
          (t) =>
            t.status !== "in_review" &&
            ((t.due_date && t.due_date <= soon) || (!!t.changes_note && t.status !== "done") || t.priority === "urgent"),
        )
        .sort((a, b) => (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999"))
        .slice(0, 5),
    [tasks, soon],
  );
  const counts = useChecklistCounts(focus.map((t) => t.id)).data ?? {};
  const later = tasks.filter((t) => t.status !== "in_review").length - focus.length;

  return (
    <div className="glass card">
      <div className="card-head">
        <h2 className="tone-indigo">
          <AlarmClock /> Next up
        </h2>
        <Link to="/my-tasks">All my tasks</Link>
      </div>
      {loading ? (
        <Loading />
      ) : focus.length === 0 ? (
        <p className="hc-empty">
          {later > 0 ? `Nothing due in the next few days. You have ${later} other open ${later === 1 ? "task" : "tasks"}.` : "No open tasks right now."}
        </p>
      ) : (
        <div className="list">
          {focus.map((t) => (
            <TaskRow key={t.id} task={t} showAssignee={false} checklist={counts[t.id]} />
          ))}
        </div>
      )}
    </div>
  );
}

/** For the approver: tasks the team made and asks to put a task on hold, waiting for the OK.
 *  For a team member: their own tasks waiting for the OK, or turned down. Hidden when empty. */
function TaskOkCard({ openTasks }: { openTasks: Task[] }) {
  const me = useMe();
  const approver = useApprover();
  const requests = useTaskRequests().data ?? [];
  const list = approver.isApprover
    ? [...requests.filter((t) => t.approval === "pending" && t.created_by !== me.id), ...openTasks.filter((t) => t.hold === "asked")]
    : requests.filter((t) => t.created_by === me.id);
  const counts = useChecklistCounts(list.map((t) => t.id)).data ?? {};
  if (!list.length) return null;
  return (
    <div className="glass card">
      <div className="card-head">
        <h2 className="tone-purple">
          <ClipboardList /> {approver.isApprover ? "Waiting for your OK" : `Your tasks for ${approver.name}'s OK`}
        </h2>
        <Link to={approver.isApprover ? "/my-tasks?view=approve" : "/my-tasks"} className="link">
          {list.length} {approver.isApprover ? "to check" : list.length === 1 ? "task" : "tasks"}
        </Link>
      </div>
      <div className="list">
        {list.slice(0, 6).map((t) => (
          <TaskRow key={t.id} task={t} checklist={counts[t.id]} />
        ))}
      </div>
    </div>
  );
}

function ReviewCard({ tasks, loading, finalOk }: { tasks: Task[]; loading: boolean; finalOk?: boolean }) {
  const counts = useChecklistCounts(tasks.map((t) => t.id)).data ?? {};
  if (!loading && tasks.length === 0) return null;
  return (
    <div className="glass card">
      <div className="card-head">
        <h2 className="tone-purple">
          <ClipboardList /> {finalOk ? "Waiting for your final OK" : "To review"}
        </h2>
        {tasks.length > 0 && <Pill tone="purple">{tasks.length}</Pill>}
      </div>
      {loading ? (
        <Loading />
      ) : tasks.length === 0 ? (
        <Empty icon={<CircleCheck />} title="Nothing to review">
          {finalOk ? "Tasks show up here once they've been checked and need your final OK." : "When someone submits a task for review it shows up here."}
        </Empty>
      ) : (
        <div className="list">
          {tasks
            .slice()
            .sort((a, b) => (a.submitted_at ?? "").localeCompare(b.submitted_at ?? ""))
            .map((t) => (
              <TaskRow key={t.id} task={t} checklist={counts[t.id]} />
            ))}
        </div>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- team */
function TeamSnapshot() {
  const today = todayISO();
  const people = usePeople();
  const settings = useSettings().data;
  const q = useAttendanceOn(today);
  const rows = new Map((q.data ?? []).map((r) => [r.user_id, r]));
  const workday = isWorkday(today, settings?.work_days);
  const inCount = (q.data ?? []).filter((r) => !r.check_out_at).length;
  // People on approved leave (or a Leave entry) today show as on leave, not "Not in yet".
  const away = useTeamLeave(today, today);
  const onLeave = useMemo(() => leaveByDay(away.data ?? [], today, today, settings?.work_days), [away.data, today, settings?.work_days]);

  return (
    <div className="glass card">
      <div className="card-head">
        <h2 className="tone-teal">
          <Users /> Team today
        </h2>
        <Link to="/attendance">Attendance</Link>
      </div>
      <p className="muted small" style={{ marginBottom: 10 }}>
        {workday ? `${inCount} of ${people.attenders.length} checked in right now` : `${DOW_SHORT[dow(today)]} is a weekend day`}
      </p>
      {q.isLoading ? (
        <Loading />
      ) : (
        <div className="team-snap">
          {people.attenders.map((p) => (
            <TeamPerson key={p.id} person={p} row={rows.get(p.id)} onLeave={onLeave.has(`${p.id}|${today}`)} />
          ))}
        </div>
      )}
    </div>
  );
}

function TeamPerson({ person, row, onLeave }: { person: Profile; row?: Attendance; onLeave?: boolean }) {
  let dot = "";
  let line = onLeave ? "On leave" : "Not in yet";
  if (row && !row.check_out_at) {
    dot = row.late_minutes > 0 ? "late" : "in";
    line = `In ${fmtTime12(row.check_in_at)} · ${row.in_place_kind === "elsewhere" ? "Off-site" : row.in_place_name ?? ""}`;
  } else if (row) {
    dot = "out";
    line = `Out ${fmtTime12(row.check_out_at)}`;
  }
  return (
    <div className="person" title={row?.in_address ?? undefined}>
      <Avatar person={person} size={30} />
      <div className="who">
        <b>{person.short_name}</b>
        <span>{line}</span>
      </div>
      <i className={`status-dot ${dot}`} />
    </div>
  );
}

/* ---------------------------------------------------------------- announcement */
function AnnouncementCard() {
  const me = useMe();
  const people = usePeople();
  const toast = useToast();
  const invalidate = useInvalidate();
  const { data, isLoading } = useAnnouncementsWithAcks();
  const [busy, setBusy] = useState(false);

  const recentCutoff = new Date(Date.now() - 7 * 86400000).toISOString();
  const pick =
    data.find((a) => needsMyAck(a, me.id)) ?? data.find((a) => a.pinned) ?? data.find((a) => a.created_at > recentCutoff);
  const waiting = data.filter((a) => needsMyAck(a, me.id)).length;
  // Hooks above; nothing recent to show: no card.
  const hide = !isLoading && !pick;

  async function ack() {
    if (!pick) return;
    setBusy(true);
    try {
      await acknowledge(pick.id, me.id);
      toast("Thanks, marked as acknowledged");
      await invalidate("announcement_acks", "announcements");
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setBusy(false);
    }
  }

  if (hide) return null;
  return (
    <div className="glass card">
      <div className="card-head">
        <h2 className="tone-orange">
          <Megaphone /> Announcements
        </h2>
        <Link to="/announcements">{waiting > 1 ? `${waiting} to acknowledge` : "See all"}</Link>
      </div>
      {isLoading ? (
        <Loading />
      ) : !pick ? (
        <Empty icon={<Megaphone />} title="No announcements this week" />
      ) : (
        <div className="stack" style={{ gap: 8 }}>
          <div className="row wrap" style={{ gap: 6 }}>
            {pick.important && <Pill tone="red">Important</Pill>}
            {pick.pinned && <Pill tone="blue">Pinned</Pill>}
          </div>
          <Link to={`/announcements?id=${pick.id}`} style={{ color: "inherit" }}>
            <b style={{ fontSize: 16 }}>{pick.title}</b>
          </Link>
          {pick.body.trim() && (
            <p
              className="muted small"
              style={{ display: "-webkit-box", WebkitLineClamp: 4, WebkitBoxOrient: "vertical", overflow: "hidden", whiteSpace: "pre-wrap" }}
            >
              {pick.body}
            </p>
          )}
          {pick.voice_path && (
            <VoiceNote
              kind="announcement"
              id={pick.id}
              path={pick.voice_path}
              seconds={pick.voice_seconds}
              peaks={pick.voice_peaks}
              transcript={pick.transcript}
              status={pick.transcript_status}
              canEdit={false}
            />
          )}
          <div className="row" style={{ gap: 8 }}>
            <Avatar person={people.get(pick.author_id)} size={24} />
            <span className="small muted ellipsis">
              {people.get(pick.author_id)?.short_name ?? "Someone"} · {timeAgo(pick.created_at)}
            </span>
            <span className="spacer" />
            {needsMyAck(pick, me.id) ? (
              <button className="btn small primary" onClick={ack} disabled={busy}>
                <CircleCheck /> Acknowledge
              </button>
            ) : pick.requires_ack && pick.author_id !== me.id ? (
              <Pill tone="green">
                <CircleCheck /> Acknowledged
              </Pill>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- QS alerts */
function dueText(date: string | null) {
  if (!date) return "";
  const d = diffDays(date, todayISO());
  if (d < 0) return d === -1 ? "1 day overdue" : `${-d} days overdue`;
  if (d === 0) return "Due today";
  return d === 1 ? "Due tomorrow" : `Due ${fmtDue(date)}`;
}

function QsAlertsCard() {
  const people = usePeople();
  const projects = useProjectMap();
  const boqs = useBoqAlerts(5);
  const boqList = boqs.data ?? [];
  const today = todayISO();

  // VOs are no longer listed here: they're in each project's Variations and in the VO log.
  if (!boqs.isLoading && boqList.length === 0) return null;
  return (
    <div className="glass card">
      <div className="card-head">
        <h2 className="tone-pink">
          <TriangleAlert /> QS alerts
        </h2>
        <div className="row" style={{ gap: 6 }}>
          {boqList.length > 0 && <Pill tone="teal">{boqList.length} BOQ</Pill>}
        </div>
      </div>
      {boqs.isLoading ? (
        <Loading />
      ) : boqList.length === 0 ? (
        <Empty icon={<CircleCheck />} title="Nothing urgent on BOQs" />
      ) : (
        <div className="list">
          {boqList.slice(0, 6).map((b) => {
            const late = b.due_date! < today;
            return (
              <Link key={b.id} to={`/projects/${b.project_id}/boq`} className={late ? "alert-row late" : "alert-row"}>
                <span className="tag" style={{ background: late ? "var(--red-soft)" : "var(--teal-soft)", color: late ? "var(--red)" : "var(--teal)" }}>
                  <Layers />
                </span>
                <span className="grow">
                  <span className="title" style={{ display: "block" }}>
                    {b.name} BOQ
                  </span>
                  <span className="meta" style={{ display: "block" }}>
                    {projects.get(b.project_id)?.name ?? "Project"} · {BOQ_STATUS[b.status].label}
                    {ownersOf(b).length > 0 && (
                      <>
                        {" · "}
                        <PersonNames people={ownersOf(b).map((id) => people.get(id))} size={16} />
                      </>
                    )}
                  </span>
                </span>
                <PriorityFlag priority={b.priority ?? "normal"} size="small" quiet />
                <Pill tone={late ? "red" : "orange"}>{dueText(b.due_date)}</Pill>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- events */
function EventsCard() {
  const me = useMe();
  const { canAssign } = useAuth();
  const projects = useProjectMap();
  const today = todayISO();
  const q = useEventsBetween(today, addDays(today, 7));
  const list = (q.data ?? [])
    .filter((e) => canAssign || e.attendees.includes(me.id) || e.created_by === me.id)
    .slice(0, 5);
  if (!q.isLoading && list.length === 0) return null;

  return (
    <div className="glass card">
      <div className="card-head">
        <h2 className="tone-sky">
          <CalendarDays /> Coming up
        </h2>
        <Link to="/calendar">Calendar</Link>
      </div>
      {q.isLoading ? (
        <Loading />
      ) : list.length === 0 ? (
        <Empty icon={<CalendarDays />} title="Nothing in the next 7 days" />
      ) : (
        <div className="list">
          {list.map((e) => {
            const kind = EVENT_KIND[e.kind];
            return (
              <Link key={e.id} to={`/calendar?date=${e.event_date}`} className="event-row">
                <span className="event-date">
                  <small>{DOW_SHORT[dow(e.event_date)]}</small>
                  <b>{Number(e.event_date.slice(8, 10))}</b>
                </span>
                <span style={{ minWidth: 0, flex: 1 }}>
                  <span className="bold ellipsis" style={{ display: "block" }}>
                    {e.title}
                  </span>
                  <span className="muted small ellipsis" style={{ display: "block" }}>
                    {[e.start_time ? fmtClock(e.start_time) : "All day", e.location, projects.get(e.project_id)?.name].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <i className="dot-swatch" style={{ background: kind.color }} title={kind.label} />
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
