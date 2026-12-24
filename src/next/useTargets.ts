// Every EI with its target: the task that holds its date, people and percentage, or the submission
// that holds the day it has to go in. One list, so the programme, the VOs and Today always agree.
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { unwrap, useProjectMap, useSettings } from "@/lib/api";
import { useAuth, useMe } from "@/lib/auth";
import { useProjectTeams } from "@/lib/projectTeam";
import { useSubmissions } from "@/lib/submissions";
import { supabase } from "@/lib/supabase";
import { todayISO } from "@/lib/time";
import type { Project, Submission, Task, Variation } from "@/lib/types";
import { sortVos, voBucket, voRef } from "@/lib/volog";
import { useVariations } from "@/pages/project/api";
import { shortSubject } from "./figures";
import { paceOf, windowsOf, type Pace, type Planned } from "./target";
import { dueWords } from "./words";

/** work: being prepared. send: ready, with a day to go in. free: nobody has set a date. */
export type TargetKind = "work" | "send" | "free";
export interface Target {
  id: string;
  kind: TargetKind;
  vo: Variation;
  ref: string;
  subject: string;
  project: Project | undefined;
  people: string[];
  due: string | null;
  from: string;
  progress: number;
  task: Task | null;
  sub: Submission | null;
  pace: Pace;
  late: boolean;
  /** On it. */
  mine: boolean;
  /** May see how it stands against its date: the people on it, their leader, managers and seniors. */
  told: boolean;
  /** Sets its date and people. */
  plans: boolean;
}

/** "EI-273": the log also writes it "EI # 273". */
export const refOf = (vo: Pick<Variation, "log_ref" | "vo_number">) => voRef(vo).replace(/\s*#\s*/, "-");
/** Its short name: what its task or its submission is called, or the log's own subject. */
export function subjectOf(vo: Variation, task?: Pick<Task, "title"> | null, sub?: Pick<Submission, "title"> | null): string {
  const t = task?.title ?? sub?.title;
  if (!t) return shortSubject(vo.title);
  return (t.startsWith(vo.vo_number) ? t.slice(vo.vo_number.length).replace(/^[\s:–-]+/, "") : t) || shortSubject(vo.title);
}

const dayOf = (ts: string) => new Date(Date.parse(ts) + 3 * 3_600_000).toISOString().slice(0, 10);
const planned = (t: Task): Planned => ({
  id: t.variation_id!,
  who: t.assignees,
  since: dayOf(t.created_at),
  due: t.due_date,
  progress: t.progress ?? 0,
  moved: !!t.progress_at,
  status: t.status,
  hold: t.hold ?? null,
  ended: t.completed_at ? dayOf(t.completed_at) : t.status === "in_review" && t.submitted_at ? dayOf(t.submitted_at) : null,
});

export function useTargets() {
  const me = useMe();
  const { canAssign } = useAuth();
  const today = todayISO();
  const projects = useProjectMap();
  const teams = useProjectTeams();
  const days = useSettings().data?.work_days ?? [0, 1, 2, 3, 4];
  const vos = useVariations();
  const subs = useSubmissions();
  // The finished ones too: the next one starts when they ended.
  const tasks = useQuery({
    queryKey: ["tasks", "targets"],
    queryFn: () => unwrap<Task[]>(supabase.from("tasks").select("*").not("variation_id", "is", null).is("approval", null).order("due_date")),
  });
  const key = days.join();
  const list = useMemo<Target[]>(() => {
    if (!vos.data || !tasks.data || !subs.data) return [];
    const week = key.split(",").map(Number);
    const starts = windowsOf(tasks.data.map(planned), week);
    return sortVos(vos.data, projects).flatMap((vo): Target[] => {
      const task = tasks.data.find((t) => t.variation_id === vo.id && t.status !== "done") ?? null;
      const sub = subs.data.find((s) => s.variation_id === vo.id && s.status === "open") ?? null;
      const bucket = voBucket(vo);
      const kind: TargetKind | null = task ? "work" : sub ? "send" : bucket === "in_progress" || bucket === "completed" || bucket === "open" ? "free" : null;
      if (!kind) return [];
      const people = task?.assignees ?? vo.owners ?? [];
      const plans = canAssign || teams.leader(vo.project_id) === me.id;
      const from = starts.get(vo.id) ?? today;
      const due = task ? task.due_date : sub ? sub.due_on : null;
      // The log says it has gone in, but its task is still open: nothing is late, it only needs closing.
      const pace: Pace = task && task.status !== "in_review" && bucket === "closed"
        ? { state: "review", expected: 0, week: 0, words: "Submitted. The task is still open" }
        : task
        ? paceOf(planned(task), from, today, week)
        : { state: !sub ? "undated" : sub.due_on < today ? "late" : "ontrack", expected: 0, week: 0, words: sub ? dueWords(sub.due_on, today) : "No date yet" };
      return [{
        id: vo.id, kind, vo, ref: refOf(vo), subject: subjectOf(vo, task ?? tasks.data.find((t) => t.variation_id === vo.id), sub), project: projects.get(vo.project_id),
        people, due, from, progress: task?.progress ?? 0, task, sub, pace, late: pace.state === "late",
        mine: people.includes(me.id), told: plans || people.includes(me.id), plans,
      }];
    });
  }, [vos.data, tasks.data, subs.data, projects, teams, canAssign, me.id, today, key]);
  const byDate = useMemo(() => [...list].sort((a, b) => (a.due ?? "9999").localeCompare(b.due ?? "9999") || a.ref.localeCompare(b.ref, undefined, { numeric: true })), [list]);
  return { list: byDate, loading: vos.isLoading || tasks.isLoading || subs.isLoading, error: vos.error ?? tasks.error ?? subs.error };
}
export type Targets = ReturnType<typeof useTargets>;
