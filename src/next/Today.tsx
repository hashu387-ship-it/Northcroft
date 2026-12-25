// Today: what matters now, and nothing else. Someone who checks in starts with their own day; someone
// who runs the team starts with what's waiting for their word.
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { InstallBanner } from "@/components/InstallBanner";
import { TaskForm } from "@/components/TaskForm";
import { useInvalidate, usePeople, useProjectMap, useSettings } from "@/lib/api";
import { useAuth, useMe } from "@/lib/auth";
import { sendsDailyUpdate, useTeamDailyUpdates } from "@/lib/dailyUpdates";
import { useProjectTeams } from "@/lib/projectTeam";
import { isMySubmission, sortSubmissions, submissionDue, useSubmissions } from "@/lib/submissions";
import { errorMessage, supabase } from "@/lib/supabase";
import { useRunningLogs } from "@/lib/tracked";
import { useTrackers } from "@/lib/trackers";
import { fmtClock, fmtLongDate, fmtTime, greeting, isWorkday, todayISO } from "@/lib/time";
import { checkLink, dueLabel, reportLink, useMyChecks, useTeamReport, weekLabel } from "@/lib/weeklyUpdates";
import { acknowledge, needsMyAck, useAnnouncementsWithAcks, useBoqAlerts, useEventsBetween } from "@/pages/home/data";
import { DayCard } from "./checkin";
import { DecideCard } from "./decide";
import { useMyDay } from "./day";
import { Tile } from "./icons";
import { MyTargets, TeamTargets } from "./targets";
import { Btn, Card, Face, Head, List, Page, Row, Waiting, say, useDoing } from "./ui";
import { dueWords } from "./words";

export default function Today() {
  const me = useMe();
  const { canAssign, isManager } = useAuth();
  const runs = canAssign || isManager;
  const [adding, setAdding] = useState(false);
  return (
    <Page title={`${greeting()}, ${me.short_name.split(" ")[0]}`} sub={fmtLongDate(todayISO())}>
      <InstallBanner />
      <div className="nx-cols">
        <Announcement />
        {!me.attendance_exempt && <MyDay />}
        {runs && <DecideCard />}
        {me.assignable === false ? <TeamTargets onAdd={() => setAdding(true)} /> : <MyTargets onAdd={() => setAdding(true)} />}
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
  const subs = sortSubmissions(useSubmissions().data ?? []).filter((s) => s.status === "open" && !s.variation_id && isMySubmission(s, me.id, runs, teams.projectsOf(me.id)) && (submissionDue(s, today).days ?? 99) <= 7);
  const working = useRunningLogs().data ?? [];
  const trackers = (useTrackers().data ?? []).filter((t) => t.active && t.overall != null);
  const boq = useBoqAlerts().data ?? [];
  const updates = useTeamDailyUpdates(today, runs).data ?? [];
  const senders = people.active.filter(sendsDailyUpdate).length;
  const checks = useMyChecks(me.id).data ?? [];
  const report = useTeamReport(runs).data;
  const showUpdates = runs && senders > 0 && isWorkday(today, settings?.work_days) && (updates.length > 0 || fmtTime(new Date().toISOString()) >= "14:00");
  const rows = [
    ...checks.map((c) => <Row key={c.id} lead={<Tile n="note" tone="wait" small />} title="Check your weekly update" sub={`Send it back by ${dueLabel(c.check_due)}`} to={checkLink(c.period_start)} />),
    report?.status === "ready" && <Row key="r" lead={<Tile n="chart" tone="ei" small />} title="The team's weekly update" sub={weekLabel(report.period_start)} to={reportLink("week", report.period_start, report.period_end)} />,
    report?.status === "failed" && <Row key="r" lead={<Tile n="chart" tone="bad" small />} title="The weekly update wasn't written" sub={report.error ?? "Open it to try again"} to="/updates?tab=week" />,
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
