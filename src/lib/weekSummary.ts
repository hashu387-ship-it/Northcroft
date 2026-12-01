// The weekly summary: one week of the team's tasks, hours, attendance and VO changes, added up from
// what is already recorded. It stores nothing and uses the same rules as the screens it draws on:
//   late now      an open task past its due date that isn't waiting for review (as on a person's page)
//   handed in late  handed in (or, with no hand-in, finished) after its due date
//   hours         the stopwatch on tasks (as on the Time report)
//   days in       days someone checked in, of the working days so far (as on the monthly report)
import { useQuery } from "@tanstack/react-query";
import { unwrap } from "./api";
import { supabase } from "./supabase";
import { peopleOn } from "./people";
import { addDays, dateOf, diffDays, isWorkday, todayISO } from "./time";
import { buildReport, type LogWithTask } from "./timeReport";
import type { Activity, Profile, Task } from "./types";

const localStart = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toISOString();
};

/** Tasks finished between two dates (inclusive). */
export function useTasksFinished(from: string, to: string) {
  return useQuery({
    queryKey: ["tasks", "finished", from, to],
    queryFn: () =>
      unwrap<Task[]>(
        supabase.from("tasks").select("*").is("approval", null).eq("status", "done").gte("completed_at", localStart(from)).lt("completed_at", localStart(addDays(to, 1))).order("completed_at", { ascending: false }).limit(500),
      ),
  });
}

/** What happened to variations between two dates: added, moved to another stage, or a value changed. */
export function useVoActivity(from: string, to: string) {
  return useQuery({
    queryKey: ["activity", "variations", from, to],
    queryFn: () =>
      unwrap<Activity[]>(
        supabase.from("activity").select("*").eq("entity", "variation").gte("created_at", localStart(from)).lt("created_at", localStart(addDays(to, 1))).order("created_at", { ascending: false }).limit(500),
      ),
  });
}

export interface PresenceDay {
  user_id: string;
  work_date: string;
  present: boolean;
  on_leave: boolean;
}

export interface PersonWeek {
  person: Profile;
  finished: number;
  finishedLate: number;
  open: number;
  overdue: number;
  secs: number;
  /** Null for people who don't check in. */
  daysIn: number | null;
  leave: number | null;
  absent: number | null;
}

export interface FinishedTask {
  task: Task;
  on: string;
  /** Days after its due date it was handed in (0 when on time or with no due date). */
  lateBy: number;
}
export interface LateTask {
  task: Task;
  days: number;
}

export interface WeekSummary {
  from: string;
  to: string;
  /** Working days in the week that have already come (today included). */
  workdays: string[];
  people: PersonWeek[];
  finished: FinishedTask[];
  late: LateTask[];
  totals: { finished: number; finishedLate: number; open: number; overdue: number; secs: number };
}

/** The day a task counts as handed in: when it was submitted, or failing that when it was finished. */
const handedIn = (t: Task) => dateOf(t.submitted_at ?? t.completed_at ?? t.updated_at);

export function buildWeek(input: {
  from: string;
  to: string;
  people: Profile[];
  finished: Task[];
  open: Task[];
  logs: LogWithTask[];
  presence: PresenceDay[];
  workDays?: number[];
  /** First day anyone checked in: absences aren't counted before it. */
  trackingStart?: string | null;
  today?: string;
}): WeekSummary {
  const today = input.today ?? todayISO();
  const { from, to } = input;
  const workdays: string[] = [];
  for (let d = from; d <= to && d <= today; d = addDays(d, 1)) if (isWorkday(d, input.workDays)) workdays.push(d);
  // A day only counts as missed once it is over.
  const closed = workdays.filter((d) => d < today && (!input.trackingStart || d >= input.trackingStart));

  const isLate = (t: Task) => !!t.due_date && t.due_date < today && t.status !== "in_review";
  const finished: FinishedTask[] = input.finished.map((task) => {
    const on = handedIn(task);
    // diffDays(a, b) is a minus b, in days.
    return { task, on, lateBy: task.due_date ? Math.max(0, diffDays(on, task.due_date)) : 0 };
  });
  const late: LateTask[] = input.open
    .filter(isLate)
    .map((task) => ({ task, days: diffDays(today, task.due_date!) }))
    .sort((a, b) => b.days - a.days);

  const report = buildReport(input.logs, from, to);
  const secsBy = new Map(report.people.map((p) => [p.userId, p.secs]));
  const present = new Map<string, Set<string>>();
  const onLeave = new Map<string, Set<string>>();
  for (const r of input.presence) {
    if (r.work_date < from || r.work_date > to) continue;
    const m = r.present ? present : r.on_leave ? onLeave : null;
    if (!m) continue;
    if (!m.has(r.user_id)) m.set(r.user_id, new Set());
    m.get(r.user_id)!.add(r.work_date);
  }

  const people: PersonWeek[] = input.people
    .map((person) => {
      const mineDone = finished.filter((f) => peopleOn(f.task).includes(person.id));
      const mineOpen = input.open.filter((t) => peopleOn(t).includes(person.id));
      const checksIn = !person.attendance_exempt;
      const inDays = present.get(person.id) ?? new Set<string>();
      const leaveDays = onLeave.get(person.id) ?? new Set<string>();
      return {
        person,
        finished: mineDone.length,
        finishedLate: mineDone.filter((f) => f.lateBy > 0).length,
        open: mineOpen.length,
        overdue: mineOpen.filter(isLate).length,
        secs: secsBy.get(person.id) ?? 0,
        daysIn: checksIn ? workdays.filter((d) => inDays.has(d)).length : null,
        leave: checksIn ? workdays.filter((d) => !inDays.has(d) && leaveDays.has(d)).length : null,
        absent: checksIn ? closed.filter((d) => !inDays.has(d) && !leaveDays.has(d)).length : null,
      };
    })
    // People who take tasks or check in; someone with nothing at all this week still shows, so a
    // quiet week is visible too.
    .filter((p) => p.person.assignable !== false || p.daysIn !== null)
    .sort((a, b) => b.overdue - a.overdue || b.finished - a.finished || a.person.full_name.localeCompare(b.person.full_name));

  return {
    from,
    to,
    workdays,
    people,
    finished,
    late,
    totals: {
      finished: finished.length,
      finishedLate: finished.filter((f) => f.lateBy > 0).length,
      open: input.open.length,
      overdue: late.length,
      secs: report.total,
    },
  };
}

/** A line of the VO log's week: what changed, in words. */
export interface VoChange {
  id: number;
  at: string;
  actor: string | null;
  projectId: string | null;
  voId: string | null;
  ref: string;
  kind: "added" | "stage" | "values";
  text: string;
}

export function voChanges(rows: Activity[], stageLabel: (s: string) => string, money: (n: number) => string): VoChange[] {
  const out: VoChange[] = [];
  for (const a of rows) {
    const d = a.details as Record<string, unknown>;
    const ref = String(d.vo_number ?? "A variation");
    const base = { id: a.id, at: a.created_at, actor: a.actor_id, projectId: a.project_id, voId: a.entity_id, ref };
    if (a.action === "created") out.push({ ...base, kind: "added", text: d.title ? String(d.title) : "Added to the log" });
    else if (a.action === "status") out.push({ ...base, kind: "stage", text: `${stageLabel(String(d.from))} to ${stageLabel(String(d.to))}` });
    else if (a.action === "values") {
      const parts = [
        d.submitted != null ? `submitted ${money(Number(d.submitted))}` : null,
        d.assessed != null ? `assessed ${money(Number(d.assessed))}` : null,
        d.approved != null ? `approved ${money(Number(d.approved))}` : null,
      ].filter(Boolean);
      out.push({ ...base, kind: "values", text: parts.length ? `Values now: ${parts.join(", ")}` : "Values cleared" });
    }
  }
  return out;
}
