import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, CircleCheck, ClipboardCheck, Inbox, Plus, Search, SquareCheckBig, List, Columns3 } from "lucide-react";
import { useChecklistCounts, usePeople, useProjectMap, useTasks } from "@/lib/api";
import { useAuth, useMe } from "@/lib/auth";
import { useTaskSignoff, waitingOn } from "@/lib/signoff";
import { useApprover, useTaskRequests } from "@/lib/taskApproval";
import { supabase } from "@/lib/supabase";
import { PageHead } from "@/components/PageHead";
import { TaskForm } from "@/components/TaskForm";
import { SwipeTaskRow } from "@/components/TaskRow";
import { PeopleFolds, ProjectFolds } from "@/components/TaskFolds";
import { Empty, Fab, Loading, matchesSearch, SearchField, Segmented } from "@/components/ui";
import { TaskBoard } from "@/components/TaskBoard";
import { todayISO } from "@/lib/time";
import type { Task } from "@/lib/types";
import { DUE_GROUP_LABEL, dueGroup, type DueGroup } from "./project/api";
import "@/styles/tasks.css";
import { peopleOn } from "@/lib/people";
import { checkLink, dueLabel, useMyChecks, weekLabel, type PersonWeek } from "@/lib/weeklyUpdates";
import { useOpenFromLink } from "@/lib/useOpenFromLink";
import { SavedViews, useRememberView } from "@/components/SavedViews";
import type { ViewState } from "@/lib/savedViews";

type View = "mine" | "approve" | "review" | "team" | "projects" | "byme" | "done";

function Group({ title, tasks, counts, tone, showAssignee = false }: { title: string; tasks: Task[]; counts?: Record<string, [number, number]>; tone?: "red"; showAssignee?: boolean }) {
  if (!tasks.length) return null;
  return (
    <section>
      <div className={`section-title ${tone ?? ""}`}>
        {title} <span className="n">{tasks.length}</span>
      </div>
      <div className="glass group-card">
        {tasks.map((t) => (
          <SwipeTaskRow key={t.id} task={t} showAssignee={showAssignee} checklist={counts?.[t.id]} />
        ))}
      </div>
    </section>
  );
}

/** Typing in the search field: every task you can see here that matches, open ones first. */
function SearchResults({ q, tasks, counts }: { q: string; tasks: Task[]; counts?: Record<string, [number, number]> }) {
  const people = usePeople();
  const projects = useProjectMap();
  const seen = new Set<string>();
  const found = tasks
    .filter((t) => (seen.has(t.id) ? false : (seen.add(t.id), true)))
    .filter((t) => {
      const p = projects.get(t.project_id);
      return matchesSearch(q, t.title, t.description, p?.name, p?.code, ...peopleOn(t).map((id) => people.get(id)?.full_name));
    })
    .sort((a, b) => Number(a.status === "done") - Number(b.status === "done"));
  if (!found.length)
    return (
      <div className="glass" style={{ marginTop: 8 }}>
        <Empty icon={<Search />} title="No tasks found">
          Nothing matches "{q.trim()}". Try a project name, a person or another word from the title.
        </Empty>
      </div>
    );
  return <Group title="Found" tasks={found} counts={counts} showAssignee />;
}

/**
 * Weekly updates waiting for me to check. It looks like a task but isn't one: no sign-off, no daily
 * update, not counted in the workload. Sending it back finishes it.
 */
function ChecksGroup({ checks }: { checks: PersonWeek[] }) {
  if (!checks.length) return null;
  return (
    <section>
      <div className="section-title">
        To check <span className="n">{checks.length}</span>
      </div>
      <div className="glass group-card">
        {checks.map((c) => (
          <Link key={c.id} to={checkLink(c.period_start)} className="task-row check-row">
            <span className="check-ic" aria-hidden>
              <ClipboardCheck />
            </span>
            <div className="body">
              <div className="t">Check your weekly update</div>
              <div className="m">
                <span>{weekLabel(c.period_start)}</span>
                <span className="check-due">Due {dueLabel(c.check_due)}</span>
              </div>
            </div>
            <ChevronRight className="check-go" />
          </Link>
        ))}
      </div>
    </section>
  );
}

/** The team's most recently finished tasks (for someone who doesn't take tasks themselves). */
function useRecentDone(enabled: boolean) {
  return useQuery({
    queryKey: ["tasks", "recent-done"],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("tasks")
        .select("*")
        .eq("status", "done")
        .order("completed_at", { ascending: false, nullsFirst: false })
        .limit(50);
      if (error) throw error;
      return (data ?? []) as Task[];
    },
  });
}

export default function MyTasks() {
  const me = useMe();
  const { canAssign } = useAuth();
  const signoff = useTaskSignoff();
  const approver = useApprover();
  const [params, setParams] = useSearchParams();
  const [formOpen, setFormOpen] = useState(false);
  useOpenFromLink("1", () => setFormOpen(true));
  const [q, setQ] = useState("");
  // Someone who only gives out tasks (the Commercial Head) has no list of their own: they see
  // every assigned task instead.
  const givesOnly = me.assignable === false;
  const allowed: View[] = givesOnly
    ? ["review", "team", "projects", "done"]
    : canAssign
      ? ["mine", ...(approver.isApprover ? (["approve"] as View[]) : []), "review", "team", "projects", "byme", "done"]
      : ["mine", "review", "done"];
  const fallback: View = givesOnly ? "team" : "mine";
  const asked = params.get("view") as View | null;
  const view: View = asked && allowed.includes(asked) ? asked : fallback;
  const setView = (v: View) => setParams(v === fallback ? {} : { view: v }, { replace: true });

  const mine = useTasks({ assigneeId: me.id });
  const openQ = useTasks({ openOnly: true });
  // Tasks team members made: the approver sees all of them, a team member their own.
  const requestsQ = useTaskRequests();
  // List or board, remembered on this device. The board is for Mine, Everyone and By me.
  const [layout, setLayoutState] = useState<"list" | "board">(() => {
    try {
      return localStorage.getItem("nc-tasks-layout") === "board" ? "board" : "list";
    } catch {
      return "list";
    }
  });
  const setLayout = (v: "list" | "board") => {
    setLayoutState(v);
    try {
      localStorage.setItem("nc-tasks-layout", v);
    } catch {
      /* fine */
    }
  };
  const boardable = view === "mine" || view === "team" || view === "byme" || view === "projects";
  const onBoard = boardable && layout === "board";
  const recentDone = useRecentDone((givesOnly && view === "done") || (onBoard && view !== "mine"));
  const checks = useMyChecks(me.id).data ?? [];

  const today = todayISO();
  const myTasks = givesOnly ? [] : mine.data ?? [];
  const allOpen = openQ.data ?? [];
  const openAll = myTasks.filter((t) => t.status === "todo" || t.status === "in_progress");
  // On hold: paused, so not in the due groups and never late.
  const held = openAll.filter((t) => t.hold === "on");
  const open = openAll.filter((t) => t.hold !== "on");
  const requests = requestsQ.data ?? [];
  // For the approver: tasks the team made, and asks to put a task on hold.
  const toApprove = approver.isApprover ? requests.filter((t) => t.approval === "pending" && t.created_by !== me.id) : [];
  const holdAsks = approver.isApprover ? allOpen.filter((t) => t.hold === "asked") : [];
  // For a team member: their own tasks waiting for the OK, or turned down.
  const myRequests = requests.filter((t) => t.created_by === me.id);
  const waiting = myTasks.filter((t) => t.status === "in_review");
  const done = givesOnly
    ? recentDone.data ?? []
    : myTasks
        .filter((t) => t.status === "done")
        .sort((a, b) => (b.completed_at ?? "").localeCompare(a.completed_at ?? ""))
        .slice(0, 50);
  // Waiting on me: my check, my final OK, or (with one reviewer) my review.
  const toReview = allOpen
    .filter((t) => waitingOn(t, signoff) === me.id)
    .sort((a, b) => (a.submitted_at ?? "").localeCompare(b.submitted_at ?? ""));
  // With one checker for tasks everything waiting is simply "to review".
  const finalOk = signoff.oneStep ? [] : toReview.filter((t) => t.review_stage === "final");
  const firstCheck = signoff.oneStep ? toReview : toReview.filter((t) => t.review_stage !== "final");
  // Handed out by me to others (tasks I'm also on show under Mine).
  const byMe = allOpen.filter((t) => t.created_by === me.id && !peopleOn(t).includes(me.id));

  const grouped = useMemo(() => {
    const g: Record<DueGroup, Task[]> = { overdue: [], today: [], week: [], later: [], none: [] };
    for (const t of open) g[dueGroup(t, today)].push(t);
    return g;
  }, [open, today]);

  const visibleIds = useMemo(() => {
    const list =
      view === "mine"
        ? [...open, ...waiting, ...held, ...myRequests]
        : view === "approve"
          ? [...toApprove, ...holdAsks]
          : view === "review"
            ? toReview
            : view === "team" || view === "projects"
              ? allOpen
              : view === "byme"
                ? byMe
                : done;
    return list.map((t) => t.id);
  }, [view, open, waiting, held, myRequests, toApprove, holdAsks, toReview, allOpen, byMe, done]);
  const counts = useChecklistCounts(visibleIds).data;

  const loading =
    (view === "mine" && mine.isLoading) ||
    (view === "approve" && (requestsQ.isLoading || openQ.isLoading)) ||
    ((view === "review" || view === "team" || view === "byme") && openQ.isLoading) ||
    (view === "done" && (givesOnly ? recentDone.isLoading : mine.isLoading));
  const overdueCount = grouped.overdue.length;
  const teamOverdue = allOpen.filter((t) => t.due_date && t.due_date < today && t.status !== "in_review" && t.hold !== "on").length;

  const reviewLabel = signoff.on && !signoff.oneStep && signoff.final?.id === me.id ? "Final OK" : "To review";
  const options: { value: View; label: string; count?: number }[] = [
    ...(allowed.includes("mine") ? [{ value: "mine" as View, label: "Mine", count: open.length + checks.length }] : []),
    ...(allowed.includes("approve") && (toApprove.length + holdAsks.length > 0 || view === "approve")
      ? [{ value: "approve" as View, label: "To approve", count: toApprove.length + holdAsks.length }]
      : []),
    ...(canAssign || toReview.length ? [{ value: "review" as View, label: reviewLabel, count: toReview.length }] : []),
    // People: everyone's open tasks under each person ("Handed out by me" narrows it to mine).
    ...(allowed.includes("team") ? [{ value: (view === "byme" ? "byme" : "team") as View, label: "People" }] : []),
    ...(allowed.includes("projects") ? [{ value: "projects" as View, label: "Projects" }] : []),
    { value: "done", label: "Done" },
  ];

  // Saved views (a tab and a search), and coming back to the tab you left. Done isn't restored:
  // opening Tasks should show work to do.
  const taskState: ViewState = { view: view === fallback ? "" : view, q: q.trim() };
  const applyTaskView = (s: ViewState) => {
    setQ(s.q ?? "");
    setParams(s.view ? { view: s.view } : {}, { replace: true });
  };
  useRememberView("tasks", { view: view === "done" ? "" : taskState.view }, params.has("view") || params.has("new"), applyTaskView);

  const toCheck = checks.length ? `${checks.length === 1 ? "your weekly update" : `${checks.length} weekly updates`} to check` : "";
  const sub =
    view === "mine"
      ? open.length
        ? `${open.length} open${overdueCount ? `, ${overdueCount} overdue` : ""}${waiting.length ? `, ${waiting.length} waiting for review` : ""}${held.length ? `, ${held.length} on hold` : ""}${toCheck ? `, ${toCheck}` : ""}`
        : toCheck
          ? toCheck.charAt(0).toUpperCase() + toCheck.slice(1)
          : "Nothing on your plate right now"
      : view === "approve"
        ? toApprove.length + holdAsks.length
          ? `${toApprove.length + holdAsks.length} waiting for your OK`
          : "Nothing waiting for your OK"
      : view === "review"
        ? toReview.length
          ? finalOk.length && !firstCheck.length
            ? `${finalOk.length} waiting for your final OK`
            : `${toReview.length} waiting for you to check`
          : "Nothing waiting for you"
        : view === "team" || view === "projects"
          ? `${allOpen.length} open across the team${teamOverdue ? `, ${teamOverdue} late` : ""}`
          : view === "byme"
            ? `${byMe.length} open tasks you've handed out`
            : givesOnly
              ? "The team's recently finished work"
              : "Your recently finished work";

  return (
    <div className="page">
      <PageHead
        title={view === "team" || view === "byme" || view === "projects" ? "Team tasks" : givesOnly ? "Assigned tasks" : "My tasks"}
        sub={sub}
        actions={
          <button className="btn brand hide-mobile" onClick={() => setFormOpen(true)}>
            <Plus /> New task
          </button>
        }
      />

      <div className="row wrap" style={{ marginBottom: 6, gap: 10, justifyContent: "space-between" }}>
        <Segmented<View> value={view} onChange={setView} options={options} />
        {boardable && (
          <div className="view-toggle" role="group" aria-label="Show as">
            <button type="button" aria-pressed={layout === "list"} onClick={() => setLayout("list")}>
              <List /> List
            </button>
            <button type="button" aria-pressed={layout === "board"} onClick={() => setLayout("board")}>
              <Columns3 /> Board
            </button>
          </div>
        )}
      </div>

      <SearchField value={q} onChange={setQ} placeholder="Search tasks" />
      <SavedViews screen="tasks" state={taskState} suggest={[q.trim() ? `"${q.trim()}"` : null, options.find((o) => o.value === view)?.label].filter(Boolean).join(", ")} canSave={!!q.trim()} onApply={applyTaskView} />

      {/* Someone who only gives out tasks has no Mine view, so a weekly update to check shows on top. */}
      {givesOnly && <ChecksGroup checks={checks} />}
      {q.trim() ? (
        <SearchResults q={q} tasks={[...myTasks, ...allOpen, ...(recentDone.data ?? [])]} counts={counts} />
      ) : loading ? (
        <Loading />
      ) : onBoard ? (
        <>
          <p className="faint small tb-hint">Drag a card to another column to move it. On a phone, hold it for a moment first.</p>
          <TaskBoard
            tasks={view === "mine" ? [...open, ...waiting, ...held] : view === "team" || view === "projects" ? allOpen : byMe}
            done={
              view === "mine"
                ? myTasks.filter((t) => t.status === "done")
                : view === "team" || view === "projects"
                  ? recentDone.data ?? []
                  : (recentDone.data ?? []).filter((t) => t.created_by === me.id && !peopleOn(t).includes(me.id))
            }
          />
        </>
      ) : view === "mine" ? (
        open.length + waiting.length + held.length + myRequests.length + checks.length === 0 ? (
          <div className="glass" style={{ marginTop: 16 }}>
            <Empty
              icon={<CircleCheck />}
              title="All clear"
              action={
                canAssign && toReview.length > 0 ? (
                  <button className="btn primary" onClick={() => setView("review")}>
                    {toReview.length} waiting for your review
                  </button>
                ) : undefined
              }
            >
              {canAssign
                ? "Nothing is assigned to you. Tasks you hand out are under By me, and everyone's open work is under Everyone."
                : `When ${approver.name} or a senior assigns you something, it shows up here and on your phone. You can also make your own with New task; ${approver.name} approves it first.`}
            </Empty>
          </div>
        ) : (
          <>
            <ChecksGroup checks={checks} />
            <Group title={`Waiting for ${approver.name}'s OK`} tasks={myRequests.filter((t) => t.approval === "pending")} counts={counts} showAssignee />
            <Group title="Turned down" tasks={myRequests.filter((t) => t.approval === "declined")} counts={counts} tone="red" showAssignee />
            {(["overdue", "today", "week", "later", "none"] as DueGroup[]).map((g) => (
              <Group key={g} title={DUE_GROUP_LABEL[g]} tasks={grouped[g]} counts={counts} tone={g === "overdue" ? "red" : undefined} />
            ))}
            <Group title="Waiting for review" tasks={waiting} counts={counts} />
            <Group title="On hold" tasks={held} counts={counts} />
          </>
        )
      ) : view === "approve" ? (
        toApprove.length + holdAsks.length === 0 ? (
          <div className="glass" style={{ marginTop: 16 }}>
            <Empty icon={<Inbox />} title="Nothing waiting for your OK">
              When someone on the team makes a task, or asks to put one on hold, it lands here.
            </Empty>
          </div>
        ) : (
          <>
            <Group title="Tasks the team made" tasks={toApprove} counts={counts} showAssignee />
            <Group title="Asked to go on hold" tasks={holdAsks} counts={counts} showAssignee />
          </>
        )
      ) : view === "review" ? (
        toReview.length === 0 ? (
          <div className="glass" style={{ marginTop: 16 }}>
            <Empty icon={<Inbox />} title="Nothing waiting for you">
              {signoff.on && !signoff.oneStep && signoff.final?.id === me.id
                ? `When ${signoff.first?.short_name ?? "the first checker"} approves a task, it comes here for your final OK.`
                : "When someone submits a task for your review, it lands here."}
            </Empty>
          </div>
        ) : (
          <>
            <Group title="Waiting for your final OK" tasks={finalOk} counts={counts} showAssignee />
            <Group title={signoff.on && !signoff.oneStep ? "Waiting for your check" : "Submitted for your review"} tasks={firstCheck} counts={counts} showAssignee />
          </>
        )
      ) : view === "team" || view === "byme" ? (
        <>
          {canAssign && (
            <div className="view-toggle" role="group" aria-label="Whose tasks" style={{ marginTop: 12 }}>
              <button type="button" aria-pressed={view === "team"} onClick={() => setView("team")}>
                Everyone
              </button>
              <button type="button" aria-pressed={view === "byme"} onClick={() => setView("byme")}>
                Handed out by me
              </button>
            </div>
          )}
          <PeopleFolds tasks={view === "byme" ? byMe : allOpen} counts={counts} onlyMine={view === "byme"} />
        </>
      ) : view === "projects" ? (
        <ProjectFolds tasks={allOpen} counts={counts} />
      ) : done.length === 0 ? (
        <div className="glass" style={{ marginTop: 16 }}>
          <Empty icon={<SquareCheckBig />} title="Nothing finished yet" />
        </div>
      ) : (
        <Group title="Recently done" tasks={done} counts={counts} showAssignee={givesOnly} />
      )}

      <Fab label="New task" onClick={() => setFormOpen(true)}>
        <Plus />
      </Fab>
      <TaskForm open={formOpen} onClose={() => setFormOpen(false)} />
    </div>
  );
}
