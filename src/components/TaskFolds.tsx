// The Tasks screen's People and Projects views: every open task in the team, folded under each
// person or each project. A fold shows plain counts (open, late, in review); tap it to see the tasks.
// Which folds are open is remembered for this visit. Each project also shows its overall progress.
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import clsx from "clsx";
import { usePeople, useProjectMap } from "@/lib/api";
import { peopleOn } from "@/lib/people";
import { todayISO } from "@/lib/time";
import type { Project, Task } from "@/lib/types";
import { sortOpen, useTasksByPerson } from "./TeamTasks";
import { TaskRow } from "./TaskRow";
import { Avatar, Empty } from "./ui";
import { inkOn } from "@/lib/color";

type Counts = Record<string, [number, number]>;

const late = (t: Task, today: string) => !!t.due_date && t.due_date < today && t.status !== "in_review" && t.hold !== "on";

/** Open folds, kept for this visit (sessionStorage), per list. */
function useOpenSet(key: string, initial: () => string[]) {
  const storeKey = `nc-folds-${key}`;
  const [open, setOpen] = useState<Set<string>>(() => {
    try {
      const saved = sessionStorage.getItem(storeKey);
      if (saved) return new Set(JSON.parse(saved) as string[]);
    } catch {
      /* fine */
    }
    return new Set(initial());
  });
  const save = (next: Set<string>) => {
    setOpen(next);
    try {
      sessionStorage.setItem(storeKey, JSON.stringify([...next]));
    } catch {
      /* fine */
    }
  };
  return {
    isOpen: (id: string) => open.has(id),
    toggle: (id: string) => {
      const next = new Set(open);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      save(next);
    },
    setAll: (ids: string[]) => save(new Set(ids)),
    count: open.size,
  };
}

function CountLine({ open, lateN, review }: { open: number; lateN: number; review: number }) {
  return (
    <span className="fold-sub">
      <span>{open} open</span>
      {lateN > 0 && <span className="late">{lateN} late</span>}
      {review > 0 && <span className="rev">{review} in review</span>}
    </span>
  );
}

function Tools({ total, label, allOpen, onAll }: { total: number; label: string; allOpen: boolean; onAll: () => void }) {
  return (
    <div className="fold-tools">
      <span className="muted">{label}</span>
      {total > 0 && (
        <button type="button" className="btn small plain" onClick={onAll}>
          {allOpen ? "Fold all" : "Open all"}
        </button>
      )}
    </div>
  );
}

/** Every open task, under each person on it (a task with two people shows under both). */
export function PeopleFolds({ tasks, counts, onlyMine }: { tasks: Task[]; counts?: Counts; onlyMine?: boolean }) {
  const groups = useTasksByPerson(tasks);
  const people = usePeople();
  const folds = useOpenSet(onlyMine ? "people-mine" : "people", () => []);
  const ids = groups.map((g) => g.id);
  // People who take tasks and have nothing open: shown as one line at the end.
  const busy = new Set(ids);
  const free = onlyMine ? [] : people.active.filter((p) => p.assignable !== false && p.role !== "manager" && !busy.has(p.id));
  if (!groups.length) {
    return (
      <div className="glass" style={{ marginTop: 16 }}>
        <Empty title="No open tasks">{onlyMine ? "Nothing you've handed out is open." : "Nobody has an open task right now."}</Empty>
      </div>
    );
  }
  const totalLate = groups.reduce((n, g) => n + g.overdue, 0);
  return (
    <>
      <Tools
        total={groups.length}
        label={`${groups.length} ${groups.length === 1 ? "person" : "people"}${totalLate ? ` · ${totalLate} late` : ""}`}
        allOpen={folds.count >= groups.length}
        onAll={() => folds.setAll(folds.count >= groups.length ? [] : ids)}
      />
      <div className="fold-list">
        {groups.map((g) => {
          const open = folds.isOpen(g.id);
          return (
            <section key={g.id} className={clsx("fold glass", open && "open")}>
              <button type="button" className="fold-head" aria-expanded={open} onClick={() => folds.toggle(g.id)}>
                <Avatar person={g.person} size={34} />
                <span className="fold-main">
                  <span className="fold-name">{g.person?.short_name ?? "Not assigned"}</span>
                  <CountLine open={g.tasks.length} lateN={g.overdue} review={g.review} />
                </span>
                <ChevronRight className="fold-chev" aria-hidden />
              </button>
              {open && (
                <div className="fold-body">
                  {g.tasks.map((t) => (
                    <TaskRow key={t.id} task={t} showAssignee={false} checklist={counts?.[t.id]} />
                  ))}
                  {g.person && (
                    <Link to={`/people/${g.person.id}`} className="fold-empty" style={{ display: "block", textDecoration: "none" }}>
                      {g.person.short_name}'s profile and hours
                    </Link>
                  )}
                </div>
              )}
            </section>
          );
        })}
      </div>
      {free.length > 0 && (
        <p className="fold-empty">
          Nothing open: {free.map((p) => p.short_name).join(", ")}
        </p>
      )}
    </>
  );
}

interface ProjectGroup {
  id: string;
  project: Project | undefined;
  tasks: Task[];
  /** Finished before their due date, which hasn't passed yet: still part of the current work. */
  done: Task[];
  late: number;
  review: number;
  /** Overall progress, 0 to 100: the average of the open and recently finished tasks. */
  pct: number;
}

/** How far a task is: finished or handed in counts as 100, otherwise its last reported progress. */
const taskPct = (t: Task) => (t.status === "done" || t.status === "in_review" ? 100 : Math.max(0, Math.min(100, t.progress ?? 0)));

/** Tasks finished whose due date is today or later, so a project's progress keeps counting them. */
function useDoneInWindow() {
  const today = todayISO();
  return useQuery({
    queryKey: ["tasks", "done-in-window", today],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("tasks")
        .select("*")
        .eq("status", "done")
        .is("approval", null)
        .gte("due_date", today)
        .limit(300);
      if (error) throw error;
      return (data ?? []) as Task[];
    },
  });
}

/** Every open task, under its project (tasks with no project under "General", last). */
export function ProjectFolds({ tasks, counts }: { tasks: Task[]; counts?: Counts }) {
  const projects = useProjectMap();
  const doneWindow = useDoneInWindow().data;
  const groups = useMemo<ProjectGroup[]>(() => {
    const today = todayISO();
    const m = new Map<string, Task[]>();
    const d = new Map<string, Task[]>();
    for (const t of tasks) {
      if (t.status === "done") continue;
      const k = t.project_id ?? "none";
      m.set(k, [...(m.get(k) ?? []), t]);
    }
    for (const t of doneWindow ?? []) {
      const k = t.project_id ?? "none";
      d.set(k, [...(d.get(k) ?? []), t]);
      if (!m.has(k)) m.set(k, []);
    }
    return [...m.entries()]
      .map(([id, list]) => {
        const done = d.get(id) ?? [];
        const all = [...list, ...done];
        return {
          id,
          project: id === "none" ? undefined : projects.get(id),
          tasks: sortOpen(list, today),
          done,
          late: list.filter((t) => late(t, today)).length,
          review: list.filter((t) => t.status === "in_review").length,
          pct: all.length ? Math.round(all.reduce((n, t) => n + taskPct(t), 0) / all.length) : 0,
        };
      })
      .sort((a, b) => {
        if ((a.id === "none") !== (b.id === "none")) return a.id === "none" ? 1 : -1;
        return b.late - a.late || b.tasks.length - a.tasks.length || (a.project?.name ?? "").localeCompare(b.project?.name ?? "");
      });
  }, [tasks, projects]);
  const folds = useOpenSet("projects", () => []);
  const ids = groups.map((g) => g.id);
  if (!groups.length) {
    return (
      <div className="glass" style={{ marginTop: 16 }}>
        <Empty title="No open tasks">No project has an open task right now.</Empty>
      </div>
    );
  }
  const totalLate = groups.reduce((n, g) => n + g.late, 0);
  return (
    <>
      <Tools
        total={groups.length}
        label={`${groups.length} ${groups.length === 1 ? "project" : "projects"}${totalLate ? ` · ${totalLate} late` : ""}`}
        allOpen={folds.count >= groups.length}
        onAll={() => folds.setAll(folds.count >= groups.length ? [] : ids)}
      />
      <div className="fold-list">
        {groups.map((g) => {
          const open = folds.isOpen(g.id);
          const name = g.project?.name ?? "General";
          const code = (g.project?.code ?? name).replace(/[^A-Za-z0-9]/g, "").slice(0, 3).toUpperCase();
          const people = new Set(g.tasks.flatMap((t) => peopleOn(t))).size;
          return (
            <section key={g.id} className={clsx("fold glass", open && "open")}>
              <button type="button" className="fold-head" aria-expanded={open} onClick={() => folds.toggle(g.id)}>
                <span className="fold-swatch" style={{ background: g.project?.color ?? "var(--text-3)", color: inkOn(g.project?.color) }} aria-hidden>
                  {code}
                </span>
                <span className="fold-main">
                  <span className="fold-name">{name}</span>
                  <span className="fold-sub">
                    <span>{g.tasks.length} open</span>
                    {g.done.length > 0 && <span>{g.done.length} done</span>}
                    {g.late > 0 && <span className="late">{g.late} late</span>}
                    {g.review > 0 && <span className="rev">{g.review} in review</span>}
                    {people > 0 && <span>{people} {people === 1 ? "person" : "people"}</span>}
                  </span>
                  <span className="fold-progress" title="Overall progress: the average of the open and recently finished tasks">
                    <span className="fold-bar" aria-hidden>
                      <i style={{ width: `${g.pct}%` }} />
                    </span>
                    <b>{g.pct}%</b>
                  </span>
                </span>
                <ChevronRight className="fold-chev" aria-hidden />
              </button>
              {open && (
                <div className="fold-body">
                  {g.tasks.map((t) => (
                    <TaskRow key={t.id} task={t} showProject={false} checklist={counts?.[t.id]} />
                  ))}
                  {g.done.map((t) => (
                    <TaskRow key={t.id} task={t} showProject={false} />
                  ))}
                  {g.project && (
                    <Link to={`/projects/${g.project.id}`} className="fold-empty" style={{ display: "block", textDecoration: "none" }}>
                      Open {g.project.name}
                    </Link>
                  )}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </>
  );
}
