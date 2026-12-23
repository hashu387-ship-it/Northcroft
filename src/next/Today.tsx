// Today: what matters now, and nothing else. Someone who checks in starts with their own day; someone
// who runs the team starts with what's waiting for their word.
import { lazy, Suspense, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { InstallBanner } from "@/components/InstallBanner";
import { TaskForm } from "@/components/TaskForm";
import { useInvalidate, usePeople, useProjectMap, useSettings, useTasks } from "@/lib/api";
import { useAuth, useMe } from "@/lib/auth";
import { sendsDailyUpdate, useTeamDailyUpdates } from "@/lib/dailyUpdates";
import { useProjectTeams } from "@/lib/projectTeam";
import { isMySubmission, sortSubmissions, submissionDue, useSubmissions } from "@/lib/submissions";
import { errorMessage, supabase } from "@/lib/supabase";
import { useRunningLogs } from "@/lib/tracked";
import { useTrackers } from "@/lib/trackers";
import { fmtClock, fmtLongDate, fmtTime, greeting, isWorkday, todayISO } from "@/lib/time";
import type { Project, Task } from "@/lib/types";
import { acknowledge, needsMyAck, useAnnouncementsWithAcks, useBoqAlerts, useEventsBetween } from "@/pages/home/data";
import { DayCard } from "./checkin";
import { DecideCard } from "./decide";
import { useMyDay } from "./day";
import { Mark, Tile, deep } from "./icons";
import { Bar, Btn, Card, Days, Face, Head, List, Page, Row, Status, Waiting, say, useDoing } from "./ui";
import { count, dueWords, isLate, weekOf } from "./words";
import { isChristmas } from "./xmas/season";

const Christmas = lazy(() => import("./xmas/Christmas"));

export default function Today() {
  const me = useMe();
  const { canAssign, isManager } = useAuth();
  const runs = canAssign || isManager;
  const [adding, setAdding] = useState(false);
  return (
    <Page title={`${greeting()}, ${me.short_name.split(" ")[0]}`} sub={fmtLongDate(todayISO())}>
      <InstallBanner />
      {isChristmas(todayISO()) && <Suspense fallback={null}><Christmas /></Suspense>}
      <div className="nx-cols">
        <Announcement />
        {!me.attendance_exempt && <MyDay />}
        {runs && <DecideCard />}
        {me.assignable === false ? <TeamWork onAdd={() => setAdding(true)} /> : <MyTasks onAdd={() => setAdding(true)} />}
        <InToday />
        <AlsoToday runs={runs} />
      </div>
      <TaskForm open={adding} onClose={() => setAdding(false)} />
    </Page>
  );
}

function MyDay() {
  return <DayCard day={useMyDay()} />;
}

/* ---------------------------------------------------------------- tasks */

export function TaskLine({ t, today, project, link = true }: { t: Pick<Task, "id" | "title" | "due_date" | "status" | "hold" | "progress">; today: string; project?: Pick<Project, "name" | "color">; link?: boolean }) {
  const late = isLate(t, today);
  const due = dueWords(t.due_date, today);
  return (
    <Row
      lead={project && <Mark name={project.name} colour={project.color} small />}
      title={t.title}
      sub={project?.name}
      to={link ? `/tasks/${t.id}` : undefined}
      under={
        <>
          <span className="nx-r" style={{ marginTop: 7, gap: 10 }}>
            <Bar label={t.title} value={t.progress ?? 0} colour={project && deep(project.color)} />
            <b className="nx-n" style={{ fontSize: 14 }}>{t.progress ?? 0}%</b>
          </span>
          {(late || t.status === "in_review" || t.hold === "on" || due) && (
            <span style={{ display: "block", marginTop: 8 }}>
              {t.hold === "on" ? (
                <Status icon="pause">On hold</Status>
              ) : t.status === "in_review" ? (
                <Status kind="wait">Being checked</Status>
              ) : late ? (
                <Status kind="bad">{due}</Status>
              ) : (
                <Status>{due.charAt(0).toUpperCase() + due.slice(1)}</Status>
              )}
            </span>
          )}
        </>
      }
    />
  );
}

function MyTasks({ onAdd }: { onAdd: () => void }) {
  const me = useMe();
  const today = todayISO();
  const projects = useProjectMap();
  const q = useTasks({ assigneeId: me.id, openOnly: true });
  const all = q.data ?? [];
  const mine = all.filter((t) => t.status !== "in_review" && t.hold !== "on");
  const late = mine.filter((t) => isLate(t, today)).length;
  return (
    <Card>
      <Head title="Your tasks" side="All tasks" to="/my-tasks" />
      {q.isLoading ? (
        <Waiting rows={3} />
      ) : !all.length ? (
        <p>You have no open tasks.</p>
      ) : (
        <>
          <p>
            {count(all.length, "open task")}
            {late ? `, ${late} late` : ", nothing late"}
            {all.length > mine.length ? `. ${all.length - mine.length} being checked or on hold` : ""}
          </p>
          <List>
            {mine.slice(0, 5).map((t) => (
              <TaskLine key={t.id} t={t} today={today} project={projects.get(t.project_id)} />
            ))}
          </List>
        </>
      )}
      <Btn quiet wide icon="plus" onClick={onAdd}>New task</Btn>
    </Card>
  );
}

/** For someone who gives out the work: the team's open tasks, what's late, and what falls due each day. */
export function TeamWork({ onAdd }: { onAdd?: () => void }) {
  const today = todayISO();
  const days = useSettings().data?.work_days ?? [0, 1, 2, 3, 4];
  const q = useTasks({ openOnly: true });
  const open = q.data ?? [];
  const late = open.filter((t) => isLate(t, today));
  const going = open.filter((t) => t.status !== "in_review" && t.hold !== "on");
  const week = weekOf(today, days, going);
  const projects = useProjectMap();
  const next = going.filter((t) => t.due_date && t.due_date >= today).sort((a, b) => a.due_date!.localeCompare(b.due_date!) || a.title.localeCompare(b.title)).slice(0, 3);
  return (
    <Card>
      <Head title="The team's tasks" side="All tasks" to="/my-tasks?view=team" />
      {q.isLoading ? (
        <Waiting />
      ) : (
        <>
          <div className="nx-hd">
            <div>
              <div className="nx-big">{open.length}</div>
              <p>open</p>
            </div>
            {late.length ? <Status kind="bad">{late.length} late</Status> : <Status kind="good">Nothing late</Status>}
          </div>
          {week.some((d) => d.count) || !next.length ? (
            <>
              <Days days={week} label="Tasks due each day" />
              <p>{late.length ? "Open tasks by the day they're due. Late ones aren't in the bars." : "Open tasks by the day they're due."}</p>
            </>
          ) : (
            <>
              <p>Nothing is due this week. Next:</p>
              <List>
                {next.map((t) => <TaskLine key={t.id} t={t} today={today} project={projects.get(t.project_id)} />)}
              </List>
            </>
          )}
        </>
      )}
      {onAdd && <Btn quiet wide icon="plus" onClick={onAdd}>New task</Btn>}
    </Card>
  );
}

/* ---------------------------------------------------------------- who is in */

export type Presence = "in" | "out" | "leave" | "none";
/** In, out or on leave. No times and no places: everyone in the new app may see this much (0067). */
export function useInToday() {
  return useQuery({
    queryKey: ["attendance", "in-today", todayISO()],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("team_in_today");
      if (error) throw error;
      return new Map((data as { user_id: string; state: Presence }[]).map((r) => [r.user_id, r.state]));
    },
    refetchInterval: 120_000,
  });
}
const STATE: Record<Presence, string> = { in: "In", out: "Left", leave: "On leave", none: "Not in" };

export function InToday({ to = "/team", link = "Team" }: { to?: string; link?: string }) {
  const people = usePeople();
  const days = useSettings().data?.work_days;
  const q = useInToday();
  if (q.isError) return null;
  const list = people.attenders;
  const state = (id: string) => q.data?.get(id) ?? "none";
  const here = list.filter((p) => state(p.id) === "in").length;
  const order: Presence[] = ["in", "out", "none", "leave"];
  return (
    <Card>
      <Head title="In today" side={link} to={to} />
      {q.isLoading || !list.length ? (
        <Waiting />
      ) : (
        <>
          {isWorkday(todayISO(), days) || here ? (
            <p>{here} of {list.length} are in now</p>
          ) : (
            <p>It's the weekend</p>
          )}
          <div className="nx-who">
            {[...list].sort((a, b) => order.indexOf(state(a.id)) - order.indexOf(state(b.id))).map((p) => (
              <span key={p.id}>
                <Face person={p} size={50} state={state(p.id)} />
                {p.short_name}
                <small>{STATE[state(p.id)]}</small>
              </span>
            ))}
          </div>
        </>
      )}
    </Card>
  );
}

/* ---------------------------------------------------------------- one-line reminders */

function AlsoToday({ runs }: { runs: boolean }) {
  const me = useMe();
  const today = todayISO();
  const people = usePeople();
  const projects = useProjectMap();
  const teams = useProjectTeams();
  const settings = useSettings().data;
  const events = (useEventsBetween(today, today).data ?? []).filter((e) => runs || !e.attendees.length || e.attendees.includes(me.id) || e.created_by === me.id);
  const subs = sortSubmissions(useSubmissions().data ?? []).filter((s) => s.status === "open" && isMySubmission(s, me.id, runs, teams.projectsOf(me.id)) && (submissionDue(s, today).days ?? 99) <= 7);
  const working = useRunningLogs().data ?? [];
  const trackers = (useTrackers().data ?? []).filter((t) => t.active && t.overall != null);
  const boq = useBoqAlerts().data ?? [];
  const updates = useTeamDailyUpdates(today, runs).data ?? [];
  const senders = people.active.filter(sendsDailyUpdate).length;
  const showUpdates = runs && senders > 0 && isWorkday(today, settings?.work_days) && (updates.length > 0 || fmtTime(new Date().toISOString()) >= "14:00");
  const rows = [
    ...events.map((e) => <Row key={e.id} lead={<Tile n="cal" tone="cyan" small />} title={e.title} sub={[e.start_time ? fmtClock(e.start_time) : "All day", e.location].filter(Boolean).join(", ")} to="/calendar" />),
    ...subs.slice(0, 4).map((s) => {
      const d = submissionDue(s, today);
      return <Row key={s.id} lead={<Tile n="sub" tone="sub" small />} title={s.title} sub={<>{projects.get(s.project_id)?.name}<span className={(d.days ?? 0) <= 0 ? "nx-bad" : undefined}>, {d.text.toLowerCase()}</span></>} to="/submissions" />;
    }),
    working.length > 0 && <Row key="w" lead={<Tile n="timer" tone="teal" small />} title="Working now" sub={working.map((l) => people.get(l.user_id)?.short_name ?? "Someone").filter((n, i, a) => a.indexOf(n) === i).join(", ")} to="/time" />,
    showUpdates && <Row key="u" lead={<Tile n="note" tone="good" small />} title="Daily updates" sub={`${Math.min(updates.length, senders)} of ${senders} sent`} to="/updates" />,
    ...trackers.map((t) => <Row key={t.id} lead={<Tile n="xl" tone="excel" small />} title={t.title} sub="From the Excel tracker" side={<b className="nx-n">{Math.round(t.overall!)}%</b>} to={`/trackers/${t.id}`} />),
    ...boq.slice(0, 3).map((b) => <Row key={b.id} lead={<Tile n="table" tone="bronze" small />} title={b.name} sub={[projects.get(b.project_id)?.name, dueWords(b.due_date, today)].filter(Boolean).join(", ")} to={`/projects/${b.project_id}/boq`} />),
  ].filter(Boolean);
  if (!rows.length) return null;
  return (
    <Card>
      <Head title="Also today" />
      <List>{rows}</List>
    </Card>
  );
}

/** An announcement that asks to be read. It stays until they say they have. */
function Announcement() {
  const me = useMe();
  const people = usePeople();
  const invalidate = useInvalidate();
  const { data } = useAnnouncementsWithAcks();
  const { busy, error, run } = useDoing();
  const waiting = data.filter((a) => needsMyAck(a, me.id));
  const a = waiting[0];
  if (!a) return null;
  return (
    <Card>
      <div className="nx-r">
        <Tile n="megaphone" tone="rose" />
        <div className="nx-g">
          <h2 className="nx-h2">{a.title}</h2>
          <p>From {people.get(a.author_id)?.short_name ?? "the office"}{waiting.length > 1 ? `, and ${waiting.length - 1} more` : ""}</p>
        </div>
      </div>
      {a.body.trim() && <p style={{ whiteSpace: "pre-line", display: "-webkit-box", WebkitLineClamp: 5, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{a.body.trim()}</p>}
      {error && <p className="nx-err" role="alert">{error}</p>}
      <Btn
        wide
        busy={!!busy}
        onClick={() =>
          run("ack", async () => {
            await acknowledge(a.id, me.id);
            await invalidate("announcement_acks", "announcements");
            say("Thanks. They can see you've read it");
          }, errorMessage)
        }
      >
        I've read it
      </Btn>
    </Card>
  );
}
