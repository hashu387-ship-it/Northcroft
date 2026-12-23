// Attendance: my own days, the whole team's times, and leave.
//   Everyone sees when people come and go (team_attendance, 0072): times only, never places or notes.
//   Lateness shows on your own days, on your team's if you lead it, and to managers and seniors.
//   Someone who may only see who is present (attendance_times = false) gets the presence board instead.
import "@/styles/admin.css";
import { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { unwrap, usePeople, useProjectMap, useSettings } from "@/lib/api";
import { useAuth, useMe } from "@/lib/auth";
import { FIX_DAYS_BACK, FIX_STATUS, fixTimes, fixUsage, useMyCheckinRequests } from "@/lib/checkinFix";
import { leaveByDay, useTeamLeave } from "@/lib/leave";
import { useProjectTeams } from "@/lib/projectTeam";
import { supabase } from "@/lib/supabase";
import { addDays, fmtClock, fmtDate, fmtDuration, fmtMinutes, fmtTime12, isWorkday, todayISO } from "@/lib/time";
import type { Attendance as Row_, Profile } from "@/lib/types";
import { CheckinFixForm, FixDetail, FixesToAnswerCard, FixFromLink } from "@/pages/attendance/CheckinFix";
import { LeaveFromLink, LeaveToApproveCard, MyLeaveCard, TeamLeaveCard } from "@/pages/attendance/Leave";
import { MonthlyReport } from "@/pages/attendance/MonthlyReport";
import { PresenceBoard, PresenceMonthly } from "@/pages/attendance/Presence";
import { useNow } from "@/pages/attendance/shared";
import { SiteVisitsCard } from "@/pages/attendance/SiteVisits";
import { TeamBoard } from "@/pages/attendance/TeamBoard";
import { clockMinutes, clockWords, lastOf, monthDays, monthSum, moveMonth, span, weekStart, weekday, type DayRow, type MonthDay } from "./attend";
import { DayCard } from "./checkin";
import { useMyDay } from "./day";
import { Icon, Mark, Tile, type IconName, type Tone } from "./icons";
import { Btn, Card, Face, Head, List, Page, Row, Seg, Sheet, Status, Waiting } from "./ui";
import { useTeamTimes } from "./times";
import { count } from "./words";

type Tab = "mine" | "team" | "leave";

export default function Attendance() {
  const me = useMe();
  const { canAssign, isManager } = useAuth();
  const [params, setParams] = useSearchParams();
  const go = useNavigate();
  const teams = useProjectTeams();
  const people = usePeople();
  const back = () => (((window.history.state as { idx?: number } | null)?.idx ?? 0) > 0 ? go(-1) : go("/team"));
  const links = (
    <>
      <LeaveFromLink />
      <FixFromLink />
    </>
  );

  if (me.attendance_times === false)
    return (
      <Page title="Attendance" back={back}>
        <div className="attendance-grid">
          <FixesToAnswerCard />
          <LeaveToApproveCard />
          <PresenceBoard />
          <TeamLeaveCard />
          <PresenceMonthly />
        </div>
        {links}
      </Page>
    );

  const who = params.get("who");
  if (who && who !== me.id) {
    const person = people.get(who);
    const mayOpen = isManager || canAssign || teams.leads(me.id).some((p) => teams.team(p).includes(who));
    if (person && mayOpen)
      return (
        <Page title={person.short_name} sub="Attendance" back={back}>
          <div className="nx-cols two">
            <Month person={person} />
          </div>
        </Page>
      );
  }
  if (params.get("view") === "places" && canAssign)
    return (
      <Page title="Places and reports" sub="Attendance" back={back}>
        <div className="attendance-grid">
          <TeamBoard />
          <MonthlyReport />
        </div>
      </Page>
    );

  const tabs: { value: Tab; label: string }[] = [
    ...(me.attendance_exempt ? [] : [{ value: "mine" as const, label: "My days" }]),
    { value: "team", label: "Team" },
    ...(me.attendance_exempt && !canAssign ? [] : [{ value: "leave" as const, label: "Leave" }]),
  ];
  const asked = params.get("new") === "leave" ? "leave" : (params.get("tab") as Tab | null);
  const tab = tabs.some((t) => t.value === asked) ? asked! : tabs[0].value;
  return (
    <Page title="Attendance" back={back}>
      <div className="nx-view">
        <Seg<Tab> label="Attendance" value={tab} options={tabs} onChange={(t) => setParams({ tab: t }, { replace: true })} />
      </div>
      {tab === "mine" ? (
        <div className="nx-cols two" key="mine">
          <MyToday />
          <Month person={me} />
        </div>
      ) : tab === "team" ? (
        <Team key="team" />
      ) : (
        <div className="attendance-grid" key="leave">
          <div className="stack" style={{ gap: 14 }}>
            {!me.attendance_exempt && <MyLeaveCard />}
            {!me.attendance_exempt && <SiteVisitsCard />}
            <LeaveToApproveCard />
          </div>
          <div className="stack" style={{ gap: 14 }}>
            <TeamLeaveCard />
          </div>
        </div>
      )}
      {links}
    </Page>
  );
}

const MyToday = () => <DayCard day={useMyDay()} />;

/* ---------------------------------------------------------------- one person's month */

const LOOK: Record<MonthDay["kind"], string> = { ontime: "On time", late: "Late", leave: "On leave", missing: "No record", today: "Not in yet", ahead: "", off: "Day off" };
const longDay = (d: string) => fmtDate(d, { weekday: "long", day: "numeric", month: "long" });

function useMonth(person: Profile, month: string) {
  const me = useMe();
  const today = todayISO();
  const settings = useSettings().data;
  const from = `${month}-01`;
  const to = lastOf(month);
  const mine = person.id === me.id;
  const rows = useQuery({
    queryKey: ["attendance", "month", person.id, month],
    queryFn: async (): Promise<DayRow[]> => {
      if (mine) return unwrap<Row_[]>(supabase.from("attendance").select("*").eq("user_id", person.id).gte("work_date", from).lte("work_date", to));
      const { data, error } = await supabase.rpc("team_attendance", { p_from: from, p_to: to });
      if (error) throw error;
      return (data as (DayRow & { user_id: string })[]).filter((r) => r.user_id === person.id);
    },
  });
  const since = useQuery({
    queryKey: ["attendance", "first", person.id],
    staleTime: 3_600_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("attendance_first_day", { p_user: person.id });
      if (error) throw error;
      return (data as string | null) ?? null;
    },
  });
  const away = useTeamLeave(from, to);
  const days = useMemo(() => {
    const leave = new Set([...leaveByDay(away.data ?? [], from, to, settings?.work_days).keys()].filter((k) => k.startsWith(person.id)).map((k) => k.slice(-10)));
    return monthDays(month, { today, rows: rows.data ?? [], leave, workDays: settings?.work_days ?? [0, 1, 2, 3, 4], since: since.data ?? null });
  }, [away.data, rows.data, since.data, settings?.work_days, month, today, from, to, person.id]);
  return { days, first: since.data ?? null, loading: rows.isLoading || since.isLoading || away.isLoading, failed: rows.isError };
}

function Month({ person }: { person: Profile }) {
  const me = useMe();
  const today = todayISO();
  const mine = person.id === me.id;
  const [month, setMonth] = useState(today.slice(0, 7));
  const [open, setOpen] = useState<string | null>(null);
  const [fixing, setFixing] = useState<string | null>(null);
  const [asked, setAsked] = useState<string | null>(null);
  const q = useMonth(person, month);
  const s = monthSum(q.days);
  const fixes = useMyCheckinRequests(me.id);
  const fixFor = (d: string) => (mine ? fixes.data?.find((r) => r.work_date === d && r.status !== "cancelled") : undefined);
  const shown = [...q.days].reverse().filter((d) => d.date <= today && d.kind !== "off");
  const name = fmtDate(`${month}-01`, { month: "long", year: "numeric" });
  const day = open ? q.days.find((d) => d.date === open) : undefined;
  const request = asked ? fixes.data?.find((r) => r.id === asked) : undefined;
  return (
    <>
      <Card>
        <div className="nx-hd">
          <h2>{name}</h2>
          <span className="nx-steps">
            <button type="button" className="nx-round" aria-label="Month before" disabled={!q.first || month <= q.first.slice(0, 7)} onClick={() => setMonth(moveMonth(month, -1))}><Icon n="back" /></button>
            <button type="button" className="nx-round" aria-label="Month after" disabled={month >= today.slice(0, 7)} onClick={() => setMonth(moveMonth(month, 1))}><Icon n="next" /></button>
          </span>
        </div>
        {q.loading ? (
          <Waiting rows={4} />
        ) : q.failed ? (
          <p>The days couldn't be loaded. Check your connection and open this again.</p>
        ) : (
          <>
            <div className="nx-four">
              <Fact n="ok" tone="good" value={`${s.ontime} of ${s.due}`} label="days on time" />
              <Fact n="alert" tone={s.late ? "bad" : "slate"} value={String(s.late)} label={s.late ? `late, ${fmtMinutes(s.lateMinutes)} in all` : "late days"} />
              <Fact n="clock" tone="task" value={s.arrival == null ? "None yet" : clockWords(s.arrival)} label="average arrival" />
              <Fact n="timer" tone="teal" value={s.minutes ? `${Math.floor(s.minutes / 60)}h ${s.minutes % 60}m` : "0h"} label="worked" />
            </div>
            {mine && s.streak > 1 && month === today.slice(0, 7) && <Status kind="good">On time {s.streak} days in a row</Status>}
            <Grid days={q.days} today={today} open={setOpen} />
          </>
        )}
      </Card>
      <Card>
        <Head title="Each day" side={shown.length ? count(shown.length, "day") : undefined} />
        {q.loading ? (
          <Waiting rows={5} />
        ) : !shown.length ? (
          <p>Nothing recorded in {name}.</p>
        ) : (
          <List>
            {shown.map((d, i) => {
              const f = fixFor(d.date);
              return (
                <button key={d.date} type="button" className="nx-row line nx-rise" style={{ ["--i" as string]: Math.min(i, 12) }} onClick={() => setOpen(d.date)}>
                  <span className="nx-dayno" data-kind={d.kind} aria-hidden>
                    <b>{Number(d.date.slice(8))}</b>
                    <small>{fmtDate(d.date, { weekday: "short" })}</small>
                  </span>
                  <span className="nx-g">
                    <b>{d.row ? (d.row.check_out_at || d.date === today ? `${fmtTime12(d.row.check_in_at)} to ${d.row.check_out_at ? fmtTime12(d.row.check_out_at) : "now"}` : `${fmtTime12(d.row.check_in_at)}, no check-out`) : LOOK[d.kind]}</b>
                    <small>
                      {d.row ? (
                        <>
                          {d.kind === "late" ? <span className="nx-bad">{fmtMinutes(d.row.late_minutes!)} late</span> : "On time"}
                          {(d.row.early_minutes ?? 0) > 0 && `, left ${fmtMinutes(d.row.early_minutes!)} early`}
                        </>
                      ) : d.kind === "missing" ? "No check-in that day" : fmtDate(d.date, { weekday: "long" })}
                      {f && `. Correction ${FIX_STATUS[f.status].label.toLowerCase()}`}
                    </small>
                  </span>
                  <span className="side nx-n">{d.row?.check_out_at ? fmtDuration(d.row.check_in_at, d.row.check_out_at) : ""}</span>
                  <span className="nx-chev"><Icon n="next" /></span>
                </button>
              );
            })}
          </List>
        )}
      </Card>

      <Sheet open={!!day} onClose={() => setOpen(null)} title={day ? longDay(day.date) : ""}>
        {day && (
          <OneDay
            day={day}
            mine={mine}
            today={today}
            fix={fixFor(day.date)}
            left={fixUsage(fixes.data, day.date)}
            onFix={() => (setOpen(null), setFixing(day.date))}
            onRequest={(id) => (setOpen(null), setAsked(id))}
          />
        )}
      </Sheet>
      {mine && <CheckinFixForm open={!!fixing} day={fixing ?? undefined} onClose={() => setFixing(null)} />}
      {request && <FixDetail r={request} onClose={() => setAsked(null)} />}
    </>
  );
}

const Fact = ({ n, tone, value, label }: { n: IconName; tone: Tone; value: string; label: string }) => (
  <div className="nx-fact">
    <Tile n={n} tone={tone} small />
    <span>
      <b>{value}</b>
      <small>{label}</small>
    </span>
  </div>
);

const SIGN: Partial<Record<MonthDay["kind"], IconName>> = { ontime: "check", late: "alert", leave: "leave", missing: "ask" };
/** The month as a calendar: a colour and a sign for each day, and a tap opens it. */
function Grid({ days, today, open }: { days: MonthDay[]; today: string; open: (d: string) => void }) {
  return (
    <>
      <div className="nx-grid" role="group" aria-label="The month">
        {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => <span key={i} className="d" aria-hidden>{d}</span>)}
        {days.map((d, i) => {
          const can = d.date <= today && d.kind !== "off";
          const style = { ...(i === 0 ? { gridColumnStart: weekday(d.date) + 1 } : {}), ["--i" as string]: i };
          const inner = (
            <>
              {Number(d.date.slice(8))}
              {SIGN[d.kind] && <Icon n={SIGN[d.kind]!} />}
            </>
          );
          return can ? (
            <button key={d.date} type="button" data-kind={d.kind} data-now={d.date === today || undefined} style={style} onClick={() => open(d.date)} aria-label={`${longDay(d.date)}: ${LOOK[d.kind]}`}>{inner}</button>
          ) : (
            <span key={d.date} data-kind={d.kind} style={style} aria-hidden>{inner}</span>
          );
        })}
      </div>
      <ul className="nx-legend">
        {(["ontime", "late", "leave", "missing"] as const).filter((k) => days.some((d) => d.kind === k)).map((k) => (
          <li key={k}><i data-kind={k} />{LOOK[k]}</li>
        ))}
      </ul>
    </>
  );
}

function OneDay({ day, mine, today, fix, left, onFix, onRequest }: { day: MonthDay; mine: boolean; today: string; fix?: { id: string; status: keyof typeof FIX_STATUS; in_at: string | null; out_at: string | null }; left: ReturnType<typeof fixUsage>; onFix: () => void; onRequest: (id: string) => void }) {
  const r = day.row;
  const start = useSettings().data?.work_start;
  const inReach = day.date >= addDays(today, -FIX_DAYS_BACK);
  return (
    <>
      <div className="nx-btns" style={{ justifyContent: "flex-start" }}>
        {day.kind === "late" ? <Status kind="bad">{fmtMinutes(r!.late_minutes!)} late</Status> : day.kind === "ontime" ? <Status kind="good">On time</Status> : day.kind === "missing" ? <Status kind="wait" icon="ask">No record</Status> : <Status>{LOOK[day.kind]}</Status>}
        {(r?.early_minutes ?? 0) > 0 && <Status kind="wait">Left {fmtMinutes(r!.early_minutes!)} early</Status>}
      </div>
      {r ? (
        <>
          <div className="nx-inout">
            <div><small>In</small><b>{fmtTime12(r.check_in_at)}</b>{r.in_place_name && <small>{r.in_place_name}</small>}</div>
            <div><small>Out</small><b>{r.check_out_at ? fmtTime12(r.check_out_at) : day.date === today ? "Still in" : "Not recorded"}</b>{r.out_place_name && <small>{r.out_place_name}</small>}</div>
            <div><small>Worked</small><b>{r.check_out_at || day.date === today ? fmtDuration(r.check_in_at, r.check_out_at) : "Not known"}</b></div>
          </div>
          {day.kind === "late" && start && <p>Work starts at {fmtClock(start)}.</p>}
        </>
      ) : (
        <p>{day.kind === "missing" ? "There's no check-in for this day and no leave." : day.kind === "leave" ? "Approved leave." : "Not checked in yet."}</p>
      )}
      {mine && fix && (
        <Row lead={<Tile n="note" tone="ei" small />} title={`Correction ${FIX_STATUS[fix.status].label.toLowerCase()}`} sub={fixTimes(fix)} onClick={() => onRequest(fix.id)} />
      )}
      {mine && day.kind !== "leave" && fix?.status !== "pending" && (
        inReach ? (
          left.canAsk ? (
            <>
              <Btn wide icon="note" onClick={onFix}>{r ? "Ask to correct this day" : "Ask to have it recorded"}</Btn>
              <p>{left.left - left.waiting} of 3 corrections left this month.</p>
            </>
          ) : (
            <p>You've used your 3 corrections for {fmtDate(day.date, { month: "long" })}.</p>
          )
        ) : (
          <p>Corrections can be asked for up to {FIX_DAYS_BACK} days back.</p>
        )
      )}
    </>
  );
}

/* ---------------------------------------------------------------- the whole team */

/** People by the projects they're on: your own teams first, then the rest. */
function useGroups() {
  const me = useMe();
  const people = usePeople();
  const { list } = useProjectMap();
  const teams = useProjectTeams();
  return useMemo(() => {
    const active = list.filter((p) => p.status === "active").sort((a, b) => a.name.localeCompare(b.name));
    const groups = new Map<string, { key: string; projects: typeof active; people: Profile[] }>();
    for (const p of people.attenders) {
      const on = active.filter((x) => teams.team(x.id).includes(p.id));
      const key = on.map((x) => x.id).join() || "none";
      if (!groups.has(key)) groups.set(key, { key, projects: on, people: [] });
      groups.get(key)!.people.push(p);
    }
    const mine = (g: { projects: typeof active }) => g.projects.some((x) => teams.leader(x.id) === me.id) ? 0 : g.projects.some((x) => teams.team(x.id).includes(me.id)) ? 1 : g.projects.length ? 2 : 3;
    const lead = (g: { projects: typeof active }, id: string) => g.projects.some((x) => teams.leader(x.id) === id);
    return {
      loading: people.loading || teams.loading,
      groups: [...groups.values()]
        .map((g) => ({ ...g, people: [...g.people].sort((a, b) => Number(lead(g, b.id)) - Number(lead(g, a.id)) || a.short_name.localeCompare(b.short_name)), leader: g.projects.map((x) => people.get(teams.leader(x.id))?.short_name).find(Boolean) }))
        .sort((a, b) => mine(a) - mine(b) || (a.projects[0]?.name ?? "").localeCompare(b.projects[0]?.name ?? "")),
    };
  }, [list, people, teams, me.id]);
}

function Team() {
  const { canAssign } = useAuth();
  const [view, setView] = useState<"day" | "week">("day");
  const today = todayISO();
  const [date, setDate] = useState(today);
  const settings = useSettings().data;
  const move = (n: number) => {
    if (view === "week") return setDate((d) => { const x = addDays(d, n * 7); return x > today ? today : x; });
    let d = addDays(date, n);
    // Steps from one working day to the next.
    for (let i = 0; i < 7 && !isWorkday(d, settings?.work_days) && d < today; i++) d = addDays(d, n);
    setDate(d > today ? today : d);
  };
  const from = weekStart(date);
  const last = view === "week" ? from >= weekStart(today) : date >= today;
  const title = view === "week" ? `Week of ${fmtDate(from, { day: "numeric", month: "short" })}` : date === today ? "Today" : date === addDays(today, -1) ? "Yesterday" : fmtDate(date, { weekday: "long" });
  return (
    <>
      <div className="nx-stepbar">
        <button type="button" className="nx-round" aria-label={view === "week" ? "Week before" : "Day before"} onClick={() => move(-1)}><Icon n="back" /></button>
        <div aria-live="polite"><b>{title}</b>{view === "day" && <small>{fmtDate(date, date < addDays(today, -1) ? { day: "numeric", month: "short", year: "numeric" } : { weekday: "short", day: "numeric", month: "short" })}</small>}</div>
        <button type="button" className="nx-round" aria-label={view === "week" ? "Week after" : "Day after"} disabled={last} onClick={() => move(1)}><Icon n="next" /></button>
        <Seg label="Show" value={view} options={[{ value: "day", label: "Day" }, { value: "week", label: "Week" }]} onChange={setView} />
      </div>
      {view === "day" ? <TeamDay date={date} /> : <TeamWeek from={from} />}
      <div className="nx-cols two">
        <FixesToAnswerCard />
        {canAssign && (
          <Card>
            <Row lead={<Tile n="pin" tone="teal" small />} title="Places and reports" sub="Where people checked in, and the monthly report" to="/attendance?view=places" />
          </Card>
        )}
      </div>
    </>
  );
}

function GroupHead({ g }: { g: { projects: { id: string; name: string; color: string }[]; leader?: string } }) {
  return (
    <div className="nx-group">
      {g.projects.map((p) => <Mark key={p.id} name={p.name} colour={p.color} small />)}
      <h2>
        {g.projects.length ? g.projects.map((p) => p.name).join(" and ") : "Not on a project"}
        {g.leader && <small>Led by {g.leader}</small>}
      </h2>
    </div>
  );
}

/** Whose days open on a tap: your own, your team's if you lead it, anyone's for managers and seniors. */
function useMayOpen() {
  const me = useMe();
  const { isManager, canAssign } = useAuth();
  const teams = useProjectTeams();
  return (id: string) => id === me.id || isManager || canAssign || teams.leads(me.id).some((p) => teams.team(p).includes(id));
}
const openTo = (me: string, id: string) => (id === me ? "/attendance?tab=mine" : `/attendance?who=${id}`);

function TeamDay({ date }: { date: string }) {
  const me = useMe();
  const today = todayISO();
  const now = useNow(60_000).getTime();
  const settings = useSettings().data;
  const q = useTeamTimes(date, date);
  const away = useTeamLeave(date, date);
  const { groups, loading } = useGroups();
  const mayOpen = useMayOpen();
  const rows = new Map((q.data ?? []).map((r) => [r.user_id, r]));
  const leave = new Set((away.data ?? []).filter((l) => l.start_date <= date && l.end_date >= date).map((l) => l.user_id));
  const all = groups.flatMap((g) => g.people);
  const inNow = (q.data ?? []).filter((r) => !r.check_out_at).length;
  const start = clockOf(settings?.work_start ?? "08:30");
  const end = clockOf(settings?.work_end ?? "17:30");
  // The bar runs from 7 to 7, or wider if someone came earlier or stayed later.
  const open = Math.min(7 * 60, ...(q.data ?? []).map((r) => clockMinutes(r.check_in_at)));
  const close = Math.max(19 * 60, ...(q.data ?? []).flatMap((r) => (r.check_out_at ? [clockMinutes(r.check_out_at)] : [])));
  if (loading || q.isLoading) return <Card><Waiting rows={5} /></Card>;
  if (q.isError) return <Card><p>The team's times couldn't be loaded. Check your connection and try again.</p></Card>;
  const work = isWorkday(date, settings?.work_days);
  return (
    <>
      <p className="nx-say1">
        {rows.size
          ? [date === today && inNow ? `${inNow} in now` : null, `${rows.size} of ${all.length} came in`, leave.size ? `${leave.size} on leave` : null].filter(Boolean).join(", ")
          : work ? (date === today ? "Nobody has checked in yet" : "Nobody checked in") : "Not a working day"}
      </p>
      <div className="nx-cols two">
        {groups.map((g) => (
          <Card key={g.key}>
            <GroupHead g={g} />
            <List>
              {g.people.map((p, i) => {
                const r = rows.get(p.id);
                const on = leave.has(p.id);
                const a = r && clockMinutes(r.check_in_at);
                const b = r && (r.check_out_at ? clockMinutes(r.check_out_at) : date === today ? Math.max(a!, clockMinutes(now)) : a! + 20);
                const s = r && span(a!, b!, open, close);
                const mark = (m: number) => ({ left: `${((m - open) / (close - open)) * 100}%` });
                return (
                  <Row
                    key={p.id}
                    lead={<Face person={p} state={r ? (r.check_out_at || date !== today ? "out" : "in") : on ? "leave" : "none"} />}
                    title={<>{p.short_name}{p.id === me.id && " (you)"}</>}
                    side={r ? (
                      <span className="nx-times"><b>{fmtTime12(r.check_in_at)}</b><small>{r.check_out_at ? fmtTime12(r.check_out_at) : date === today ? "still in" : "no check-out"}</small></span>
                    ) : (
                      on ? "On leave" : !work ? "Day off" : date === today ? "Not in yet" : "No record"
                    )}
                    to={mayOpen(p.id) ? openTo(me.id, p.id) : undefined}
                    under={r && (
                      <>
                        <span className="nx-line nx-rise" style={{ ["--i" as string]: i }} aria-hidden>
                          <u style={mark(start)} />
                          <u style={mark(end)} />
                          <i data-open={(!r.check_out_at && date === today) || undefined} data-late={(r.late_minutes ?? 0) > 0 || undefined} style={{ left: `${s!.left}%`, width: `${s!.width}%` }} />
                        </span>
                        {(r.late_minutes ?? 0) > 0 && <small className="nx-bad">{fmtMinutes(r.late_minutes!)} late</small>}
                      </>
                    )}
                  />
                );
              })}
            </List>
          </Card>
        ))}
      </div>
    </>
  );
}
const clockOf = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/** Arrival times across the week, one line a person. */
function TeamWeek({ from }: { from: string }) {
  const me = useMe();
  const go = useNavigate();
  const today = todayISO();
  const workDays = useSettings().data?.work_days ?? [0, 1, 2, 3, 4];
  const to = addDays(from, 6);
  const q = useTeamTimes(from, to);
  const away = useTeamLeave(from, to);
  const { groups, loading } = useGroups();
  const mayOpen = useMayOpen();
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i)).filter((d) => isWorkday(d, workDays));
  if (loading || q.isLoading) return <Card><Waiting rows={5} /></Card>;
  if (q.isError) return <Card><p>The team's times couldn't be loaded. Check your connection and try again.</p></Card>;
  const rows = new Map((q.data ?? []).map((r) => [`${r.user_id}|${r.work_date}`, r]));
  const leave = leaveByDay(away.data ?? [], from, to, workDays);
  const short = (ts: string) => fmtTime12(ts).replace(/ .*/, "");
  return (
    <div className="nx-cols two">
      {groups.map((g) => (
        <Card key={g.key}>
          <GroupHead g={g} />
          <table className="nx-week">
            <thead>
              <tr><th scope="col">In, then out</th>{days.map((d) => <th key={d} scope="col" data-now={d === today || undefined}>{fmtDate(d, { weekday: "short" })}<small>{Number(d.slice(8))}</small></th>)}</tr>
            </thead>
            <tbody>
              {g.people.map((p) => (
                <tr key={p.id}>
                  <th scope="row">{mayOpen(p.id) ? <button type="button" onClick={() => go(openTo(me.id, p.id))}>{p.short_name}</button> : p.short_name}</th>
                  {days.map((d) => {
                    const r = rows.get(`${p.id}|${d}`);
                    return (
                      <td key={d} className={clsx(r && (r.late_minutes ?? 0) > 0 && "late", !r && "none")}>
                        {r ? <><b>{short(r.check_in_at)}</b><small>{r.check_out_at ? short(r.check_out_at) : d === today ? "in" : "none"}</small></> : leave.has(`${p.id}|${d}`) ? <small>Leave</small> : <small aria-label="No record">{d < today ? "None" : ""}</small>}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ))}
    </div>
  );
}
