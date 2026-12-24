// Targets on the screen: a line of the programme and the cards on Today and Work. Tapping one opens the
// EI's page (Ei.tsx). What a target is and how it's counted: target.ts and useTargets.ts.
import { useState } from "react";
import { Link } from "react-router-dom";
import clsx from "clsx";
import { useTasks } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { todayISO } from "@/lib/time";
import { Mark, deep } from "./icons";
import { TaskLine } from "./lines";
import { axisOf, dayWords, shortDay, type Axis } from "./target";
import { Bar, Btn, Card, Head, List, Row, Seg, Status, Waiting } from "./ui";
import { eiPath } from "./useEi";
import { useTargets, type Target } from "./useTargets";
import { count, isLate } from "./words";

/* ---------------------------------------------------------------- one line */

export const colourOf = (t: Pick<Target, "project">) => (t.project ? deep(t.project.color) : "var(--nx-blue)");
/** "by Sun 10 Jan", "submit by Thu 7 Jan" */
export const byWords = (t: Target) => (t.due ? `${t.kind === "send" ? "submit by" : "by"} ${dayWords(t.due)}` : "no date yet");

/** The state in words, for those it concerns. Everyone else sees the date and the percentage. */
export function PaceChip({ t }: { t: Target }) {
  const s = t.pace.state;
  if (s === "late") return <Status kind="bad">{t.pace.words}</Status>;
  if (s === "review") return <Status kind="wait">{t.pace.words}</Status>;
  if (s === "hold") return <Status icon="pause">{t.pace.words}</Status>;
  if (!t.told || t.kind !== "work") return null;
  if (s === "behind" || s === "quiet") return <Status kind="wait">{t.pace.words}</Status>;
  if (s === "ontrack") return <Status kind="good">{t.pace.words}</Status>;
  if (s === "fresh") return <Status>{t.pace.words}</Status>;
  return null;
}

/** An EI along the programme: its window, how much of it is done, and today. A day to submit by is a diamond. */
export function Lane({ t, axis, today, i = 0 }: { t: Target; axis: Axis; today: string; i?: number }) {
  const a = axis.x(t.from);
  const b = t.due ? axis.end(t.due) : 100;
  return (
    <span className="nx-lane" style={{ ["--c" as string]: colourOf(t), ["--i" as string]: i }} aria-hidden>
      {axis.months.filter((m) => m.tick).map((m) => <s key={m.name} style={{ left: `${m.at}%` }} />)}
      {t.kind === "work" && (
        <i className={clsx(!t.due && "open")} style={{ left: `${a}%`, width: `${Math.max(2.5, b - a)}%`, ["--v" as string]: `${t.progress}%` }} />
      )}
      {t.kind === "send" && t.due && <em style={{ left: `${axis.end(t.due)}%` }} />}
      <u style={{ left: `${axis.x(today)}%` }} />
    </span>
  );
}
/** The months above the lanes. */
export function Scale({ axis, today }: { axis: Axis; today: string }) {
  return (
    <span className="nx-scale" aria-hidden>
      {axis.months.map((m) => <span key={m.name} style={{ left: `${m.at}%` }}>{m.name}</span>)}
      <u style={{ left: `${axis.x(today)}%` }} />
    </span>
  );
}
/** From this week to the last date there is. */
export function programmeAxis(list: Target[], today: string): Axis {
  const last = list.reduce((a, t) => (t.due && t.due > a ? t.due : a), today);
  const first = list.reduce((a, t) => (t.kind === "work" && t.from < a ? t.from : a), today);
  // Never more than two weeks of the past: what's ahead is what matters.
  const back = new Date(Date.parse(`${today}T12:00:00Z`) - 14 * 86_400_000).toISOString().slice(0, 10);
  return axisOf(first > back ? first : back, last);
}

/** A target as a line with its bar: on Today, and wherever there is no programme. */
export function TargetLine({ t }: { t: Target }) {
  const show = t.told && t.pace.week > 0 && t.pace.state !== "late";
  return (
    <Row
      lead={t.project && <Mark name={t.project.name} colour={t.project.color} small />}
      title={<>{t.ref} <span className="nx-thin">{t.subject}</span></>}
      sub={`${t.project?.name ?? ""}, ${byWords(t)}`}
      to={eiPath(t.id)}
      under={t.kind === "work" && (
        <>
          <span className="nx-r" style={{ marginTop: 7, gap: 10 }}>
            <span className="nx-goal">
              <Bar label={t.ref} value={t.progress} colour={colourOf(t)} />
              {show && <u style={{ left: `${t.pace.week}%` }} />}
            </span>
            <b className="nx-n" style={{ fontSize: 14 }}>{t.progress}%</b>
          </span>
          <span className="nx-chips"><PaceChip t={t} /></span>
        </>
      )}
    />
  );
}

/* ---------------------------------------------------------------- cards on Today and Work */

/** Under way. Being checked is not; already submitted with its task still open is, so somebody closes it. */
const running = (t: Target) => t.kind === "work" && t.pace.state !== "ahead" && t.pace.state !== "hold" && t.task?.status !== "in_review";

/** Someone's own targets: what's under way, what goes in, what's after, then any other tasks. */
export function MyTargets({ onAdd }: { onAdd: () => void }) {
  const me = useMe();
  const today = todayISO();
  const q = useTargets();
  const tasks = useTasks({ assigneeId: me.id, openOnly: true });
  const mine = q.list.filter((t) => t.mine && t.kind !== "free");
  const now = mine.filter(running);
  const send = mine.filter((t) => t.kind === "send");
  const after = mine.filter((t) => t.pace.state === "ahead" && t.kind === "work");
  const others = (tasks.data ?? []).filter((t) => !t.variation_id && t.status !== "in_review" && t.hold !== "on");
  const late = mine.filter((t) => t.late).length + others.filter((t) => isLate(t, today)).length;
  const resting = mine.length - now.length - send.length - after.length;
  return (
    <Card>
      <Head title="Your targets" side="Programme" to="/targets" />
      {q.loading || tasks.isLoading ? (
        <Waiting rows={3} />
      ) : !mine.length && !others.length ? (
        <p>You have no targets or tasks now.</p>
      ) : (
        <>
          <p>
            {mine.length ? count(mine.length, "EI") : count(others.length, "open task")}
            {late ? `, ${late} late` : ", nothing late"}
            {resting ? `. ${resting} being checked or on hold` : ""}
          </p>
          {now.length > 0 && <List>{now.slice(0, 4).map((t) => <TargetLine key={t.id} t={t} />)}</List>}
          {send.length > 0 && (
            <div>
              <h3 className="nx-part">To submit</h3>
              <List>{send.slice(0, 5).map((t) => <SendLine key={t.id} t={t} />)}</List>
            </div>
          )}
          {after[0] && <p>After that: {after[0].ref}, {after[0].pace.words.replace(/^S/, "s")}{after.length > 1 ? `, and ${after.length - 1} more` : ""}.</p>}
          {others.length > 0 && (
            <div>
              {mine.length > 0 && <h3 className="nx-part">Other tasks</h3>}
              <List>{others.slice(0, 4).map((t) => <TaskLine key={t.id} t={t} today={today} />)}</List>
            </div>
          )}
        </>
      )}
      <Btn quiet wide icon="plus" onClick={onAdd}>New task</Btn>
    </Card>
  );
}

export function SendLine({ t }: { t: Target }) {
  return (
    <Row
      lead={t.project && <Mark name={t.project.name} colour={t.project.color} small />}
      title={<>{t.ref} <span className="nx-thin">{t.subject}</span></>}
      sub={<span className={t.late ? "nx-bad" : undefined}>{t.late ? t.pace.words : byWords(t).replace(/^s/, "S")}</span>}
      to={eiPath(t.id)}
    />
  );
}

/** For whoever runs the team: what's late or behind first, otherwise what comes next. */
export function TeamTargets({ onAdd }: { onAdd?: () => void }) {
  const q = useTargets();
  const all = q.list.filter((t) => t.kind !== "free");
  const free = q.list.length - all.length;
  const late = all.filter((t) => t.late);
  const behind = all.filter((t) => t.pace.state === "behind" || t.pace.state === "quiet");
  const care = [...late, ...behind];
  const next = care.length ? care : all.filter((t) => t.due);
  return (
    <Card>
      <Head title="The team's targets" side="Programme" to="/targets" />
      {q.loading ? (
        <Waiting rows={3} />
      ) : !all.length ? (
        <p>No EI has a date yet.</p>
      ) : (
        <>
          <div className="nx-hd">
            <div>
              <div className="nx-big">{all.length}</div>
              <p>EIs with a date{free ? `, ${free} without` : ""}</p>
            </div>
            {late.length ? <Status kind="bad">{late.length} late</Status> : behind.length ? <Status kind="wait">{behind.length} behind</Status> : <Status kind="good">Nothing late</Status>}
          </div>
          <p>{late.length ? "Late or behind:" : behind.length ? "Behind, or with no progress given:" : "Next:"}</p>
          <List>{next.slice(0, 4).map((t) => (t.kind === "send" ? <SendLine key={t.id} t={t} /> : <TargetLine key={t.id} t={t} />))}</List>
          {next.length > 4 && <Link className="nx-btn quiet wide" to="/targets">All {all.length} in the programme</Link>}
        </>
      )}
      {onAdd && <Btn quiet wide icon="plus" onClick={onAdd}>New task</Btn>}
    </Card>
  );
}

/** Work's first card: the coming dates on one scale, nearest first, yours or the team's. */
export function ProgrammeCard({ onAdd }: { onAdd: () => void }) {
  const me = useMe();
  const today = todayISO();
  const has = me.assignable !== false;
  const [who, setWho] = useState<"mine" | "team">(has ? "mine" : "team");
  const q = useTargets();
  const open = (useTasks(has ? { assigneeId: me.id, openOnly: true } : { openOnly: true }).data ?? []).filter((t) => !t.variation_id).length;
  const all = q.list.filter((t) => t.kind !== "free" && (who === "team" || t.mine));
  const axis = programmeAxis(q.list, today);
  const shown = all.slice(0, 8);
  const late = all.filter((t) => t.late).length;
  return (
    <Card>
      <Head title="Programme" side="All dates" to={who === "team" ? "/targets?who=team" : "/targets"} />
      {has && <Seg label="Whose dates" value={who} options={[{ value: "mine", label: "Mine" }, { value: "team", label: "Team" }]} onChange={setWho} />}
      {q.loading ? (
        <Waiting rows={4} />
      ) : !shown.length ? (
        <p>{who === "mine" ? "None of the EIs with a date is yours." : "No EI has a date yet."}</p>
      ) : (
        <div>
          <p style={{ marginBottom: 8 }}>{count(all.length, "EI")}{late ? `, ${late} late` : ", nothing late"}{all.length > shown.length ? `. The next ${shown.length}:` : ""}</p>
          <div className="nx-mini">
            <span /><Scale axis={axis} today={today} /><span />
          </div>
          <div className="nx-list">
            {shown.map((t, i) => (
              <Link key={t.id} className="nx-row nx-mini" to={eiPath(t.id)} aria-label={`${t.ref} ${t.subject}, ${t.project?.name ?? ""}, ${byWords(t)}${t.kind === "work" ? `, ${t.progress}%` : ""}`}>
                <b>{t.ref}</b>
                <Lane t={t} axis={axis} today={today} i={i} />
                <small className={clsx("nx-n", t.late && "nx-bad")}>{t.due ? shortDay(t.due) : ""}</small>
              </Link>
            ))}
          </div>
        </div>
      )}
      <div className="nx-btns">
        <Btn quiet grow icon="plus" onClick={onAdd}>New task</Btn>
        <Link className="nx-btn quiet grow" to={has ? "/my-tasks" : "/my-tasks?view=team"}>All tasks{open ? ` (${open} other)` : ""}</Link>
      </div>
    </Card>
  );
}
