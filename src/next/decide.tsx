// Everything waiting for this person's word, in one list, answered where it's shown:
// finished tasks to check, tasks the team made, holds asked for, leave and check-in corrections.
// The rules (whose turn it is, what an OK does next) are the app's own; nothing is decided here.
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useInvalidate, usePeople, useProjectMap, useTasks } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { decideCheckinFix, fixDay, fixTimes, fixWhat, useCheckinRequestsToAnswer } from "@/lib/checkinFix";
import { daysText, fmtLeaveDates, leaveKindLabel, setLeaveStatus, useLeaveContext } from "@/lib/leave";
import { nameList, peopleOn } from "@/lib/people";
import { passesOn, useTaskSignoff, waitingOn } from "@/lib/signoff";
import { errorMessage, supabase } from "@/lib/supabase";
import { useApprover, useTaskRequests } from "@/lib/taskApproval";
import { todayISO } from "@/lib/time";
import type { CheckinRequest, LeaveRequest, Task } from "@/lib/types";
import { Tile, type IconName, type Tone } from "./icons";
import { Btn, Card, Face, Head, List, Row, Sheet, Waiting, hush, say, useDoing } from "./ui";
import { dueWords, sinceWords } from "./words";

export type Decision = { key: string; since: string; who: string[]; title: string; ask: string } & (
  | { kind: "review"; task: Task }
  | { kind: "new"; task: Task }
  | { kind: "hold"; task: Task }
  | { kind: "leave"; leave: LeaveRequest }
  | { kind: "fix"; fix: CheckinRequest }
);

const LOOK: Record<Decision["kind"], [IconName, Tone]> = {
  review: ["check", "task"],
  new: ["plus", "ei"],
  hold: ["pause", "wait"],
  leave: ["leave", "teal"],
  fix: ["clock", "good"],
};

export function useDecisions() {
  const me = useMe();
  const open = useTasks({ openOnly: true });
  const signoff = useTaskSignoff();
  const approver = useApprover();
  const requests = useTaskRequests().data;
  const leave = useLeaveContext().toApprove;
  const fixes = useCheckinRequestsToAnswer().list;
  const list = useMemo<Decision[]>(() => {
    const tasks = open.data ?? [];
    const out: Decision[] = tasks
      .filter((t) => waitingOn(t, signoff) === me.id)
      .map((task) => ({ kind: "review", key: `r${task.id}`, since: task.first_ok_at ?? task.submitted_at ?? task.updated_at, who: peopleOn(task), title: task.title, ask: task.review_stage === "final" && !signoff.oneStep ? "Finished, for your final OK" : "Finished, for you to check", task }));
    if (approver.isApprover) {
      for (const task of requests ?? [])
        if (task.approval === "pending" && task.created_by !== me.id) out.push({ kind: "new", key: `n${task.id}`, since: task.created_at, who: task.created_by ? [task.created_by] : [], title: task.title, ask: "Wants to start this task", task });
      for (const task of tasks)
        if (task.hold === "asked") out.push({ kind: "hold", key: `h${task.id}`, since: task.hold_at ?? task.updated_at, who: task.hold_by ? [task.hold_by] : peopleOn(task), title: task.title, ask: "Asks to put it on hold", task });
    }
    for (const r of leave) out.push({ kind: "leave", key: `l${r.id}`, since: r.created_at, who: [r.user_id], title: `${leaveKindLabel(r.kind)}, ${fmtLeaveDates(r.start_date, r.end_date)}`, ask: "Asks for leave", leave: r });
    for (const r of fixes) out.push({ kind: "fix", key: `f${r.id}`, since: r.created_at, who: [r.user_id], title: `${fixWhat(r)}, ${fixDay(r.work_date)}`, ask: "Asks to correct attendance", fix: r });
    return out.sort((a, b) => a.since.localeCompare(b.since));
  }, [open.data, requests, leave, fixes, signoff, approver.isApprover, me.id]);
  return { list, loading: open.isLoading };
}

/** "For you to decide": the longest waiting first. */
export function DecideCard() {
  const { list, loading } = useDecisions();
  const people = usePeople();
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<Decision | null>(null);
  const shown = all ? list : list.slice(0, 4);
  return (
    <Card>
      <Head title="For you to decide" side={list.length ? `${list.length} waiting` : undefined} />
      {loading ? (
        <Waiting rows={3} />
      ) : !list.length ? (
        <p>Nothing is waiting for you.</p>
      ) : (
        <List>
          {shown.map((d) => (
            <Row
              key={d.key}
              lead={<Tile n={LOOK[d.kind][0]} tone={LOOK[d.kind][1]} />}
              title={d.title}
              sub={`${nameList(d.who.map((id) => people.get(id)?.short_name ?? "Someone"))}. ${d.ask}, ${sinceWords(d.since)}`}
              onClick={() => (hush(), setOpen(d))}
            />
          ))}
        </List>
      )}
      {list.length > 4 && (
        <Btn quiet wide onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `Show all ${list.length}`}
        </Btn>
      )}
      <DecideSheet decision={open} onClose={() => setOpen(null)} />
    </Card>
  );
}

function DecideSheet({ decision, onClose }: { decision: Decision | null; onClose: () => void }) {
  // Kept while it slides away, so it doesn't go blank.
  const [last, setLast] = useState(decision);
  if (decision && decision !== last) setLast(decision);
  return (
    <Sheet open={!!decision} onClose={onClose} title={last?.title ?? ""}>
      {last && <Answer key={last.key} d={last} onClose={onClose} />}
    </Sheet>
  );
}

const NO: Record<Decision["kind"], { button: string; ask: string; must: boolean }> = {
  review: { button: "Send back", ask: "What needs changing?", must: true },
  new: { button: "Turn down", ask: "Why not? They'll see this.", must: true },
  hold: { button: "Keep it going", ask: "A note for them, if you like", must: false },
  leave: { button: "Decline", ask: "A note for them, if you like", must: false },
  fix: { button: "Decline", ask: "A note for them, if you like", must: false },
};

function Answer({ d, onClose }: { d: Decision; onClose: () => void }) {
  const me = useMe();
  const people = usePeople();
  const projects = useProjectMap();
  const signoff = useTaskSignoff();
  const invalidate = useInvalidate();
  const { busy, error, setError, run } = useDoing();
  const [no, setNo] = useState(false);
  const [note, setNote] = useState("");
  const names = nameList(d.who.map((id) => people.get(id)?.short_name ?? "Someone"));
  const task = "task" in d ? d.task : null;
  const finalName = signoff.final?.short_name ?? "the final checker";
  const hands = d.kind === "review" && passesOn(d.task, me.id, signoff);
  // The first checker may also finish it here, without the final OK (as on the task's own page).
  const mayFinish = hands && signoff.first?.id === me.id;

  async function change(fields: Record<string, unknown>) {
    const { data, error: e } = await supabase.from("tasks").update(fields).eq("id", task!.id).select("id");
    if (e) throw e;
    // Nothing changed: the rules don't allow it, or it's gone.
    if (!data?.length) throw new Error("This one can't be changed any more. Pull down to refresh.");
    await invalidate("tasks", "activity", "comments");
  }
  const go = (name: string, fn: () => Promise<string>) =>
    run(name, async () => {
      const words = await fn();
      onClose();
      say(words);
    }, errorMessage);

  const yes = (here = false) =>
    go(here ? "here" : "yes", async () => {
      if (d.kind === "review") {
        await change({ status: "done", ...(here ? { finished_by_first: true } : {}) });
        return hands && !here ? `Approved. Sent to ${finalName} for the final OK` : `Approved. ${names} will be told`;
      }
      if (d.kind === "new") {
        await change({ approval: null });
        return `Approved. ${names} can start`;
      }
      if (d.kind === "hold") {
        await change({ hold: "on" });
        return "On hold. No reminders until it's back on";
      }
      if (d.kind === "leave") {
        const after = await setLeaveStatus(d.leave.id, "approved");
        await invalidate("leave_requests");
        return after.status === "pending" ? `Approved. Sent to ${finalName} for the final OK` : `Leave approved. ${names} will be told`;
      }
      await decideCheckinFix(d.fix.id, true);
      await invalidate("checkin_requests", "attendance");
      return `Approved. ${fixDay(d.fix.work_date)} is recorded for ${names}`;
    });

  const refuse = () => {
    const words = note.trim();
    if (NO[d.kind].must && !words) return setError("Write a few words first, so they know what to do.");
    return go("no", async () => {
      if (d.kind === "review") await change({ status: "in_progress", changes_note: words });
      else if (d.kind === "new") await change({ approval: "declined", approval_note: words });
      else if (d.kind === "hold") await change({ hold: null, hold_reason: words || null });
      else if (d.kind === "leave") {
        await setLeaveStatus(d.leave.id, "declined", words || undefined);
        await invalidate("leave_requests");
      } else {
        await decideCheckinFix(d.fix.id, false, words);
        await invalidate("checkin_requests", "attendance");
      }
      return d.kind === "review" ? `Sent back to ${names}` : d.kind === "hold" ? `Kept going. ${names} will be told` : `${d.kind === "new" ? "Turned down" : "Declined"}. ${names} will be told`;
    });
  };

  const about = task
    ? [projects.get(task.project_id)?.name, task.due_date ? dueWords(task.due_date, todayISO()) : "no due date"].filter(Boolean).join(", ")
    : d.kind === "leave"
      ? daysText(d.leave.days)
      : d.kind === "fix"
        ? fixTimes(d.fix)
        : "";
  const words = d.kind === "hold" ? d.task.hold_reason : d.kind === "leave" ? d.leave.note : d.kind === "fix" ? d.fix.reason : task?.description;
  const link = task ? `/tasks/${task.id}` : d.kind === "leave" ? `/attendance?leave=${d.leave.id}` : "/attendance";
  return (
    <>
      <div className="nx-r">
        <Face person={people.get(d.who[0])} />
        <span className="nx-g">
          <b>{names}</b>
          <small>{d.ask}</small>
        </span>
      </div>
      <p>{about.charAt(0).toUpperCase() + about.slice(1)}</p>
      {words?.trim() && <p className="nx-well" style={{ whiteSpace: "pre-line", maxHeight: 180, overflow: "auto" }}>{words.trim()}</p>}
      {no && (
        <textarea autoFocus rows={3} aria-label={NO[d.kind].ask} placeholder={NO[d.kind].ask} value={note} onChange={(e) => (setError(null), setNote(e.target.value))} />
      )}
      {error && <p className="nx-err" role="alert">{error}</p>}
      {no ? (
        <div className="nx-btns">
          <Btn quiet grow disabled={!!busy} onClick={() => (setNo(false), setError(null))}>Back</Btn>
          <Btn grow busy={busy === "no"} onClick={refuse}>{NO[d.kind].button}</Btn>
        </div>
      ) : (
        <>
          <Btn wide busy={busy === "yes"} disabled={!!busy && busy !== "yes"} onClick={() => yes()}>
            {hands ? `Approve, send to ${finalName}` : d.kind === "hold" ? "Put on hold" : "Approve"}
          </Btn>
          {mayFinish && (
            <Btn quiet wide busy={busy === "here"} disabled={!!busy && busy !== "here"} onClick={() => yes(true)}>
              Approve and finish
            </Btn>
          )}
          <div className="nx-btns">
            <Btn quiet grow disabled={!!busy} onClick={() => setNo(true)}>{NO[d.kind].button}</Btn>
            <Link className="nx-btn quiet grow" to={link}>{task ? "Open task" : "Open attendance"}</Link>
          </div>
        </>
      )}
    </>
  );
}
