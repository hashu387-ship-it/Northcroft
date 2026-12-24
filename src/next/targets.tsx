// Targets on the screen: a line of the programme, the sheet to move one or plan it, and the cards on
// Today and Work. What a target is and how it's counted: target.ts and useTargets.ts.
import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import clsx from "clsx";
import { useInvalidate, usePeople, useTasks } from "@/lib/api";
import { useAuth, useMe } from "@/lib/auth";
import { useProjectTeams } from "@/lib/projectTeam";
import { setSubmissionStatus } from "@/lib/submissions";
import { errorMessage, supabase } from "@/lib/supabase";
import { fmtDate, todayISO } from "@/lib/time";
import { useVoAmounts } from "@/lib/voAmounts";
import { lastSent, voBucket, voStatusText } from "@/lib/volog";
import type { Variation } from "@/lib/types";
import { amountText, shortSubject } from "./figures";
import { Icon, Mark, deep } from "./icons";
import { TaskLine } from "./lines";
import { axisOf, dayWords, shortDay, type Axis } from "./target";
import { Bar, Btn, Card, Face, Head, List, Row, Seg, Sheet, Status, Waiting, say, useDoing } from "./ui";
import { refOf, useTargets, type Target } from "./useTargets";
import { count, dueWords, isLate } from "./words";

/* ---------------------------------------------------------------- one line */

const colourOf = (t: Pick<Target, "project">) => (t.project ? deep(t.project.color) : "var(--nx-blue)");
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
export function TargetLine({ t, onOpen }: { t: Target; onOpen: (t: Target) => void }) {
  const show = t.told && t.pace.week > 0 && t.pace.state !== "late";
  return (
    <Row
      lead={t.project && <Mark name={t.project.name} colour={t.project.color} small />}
      title={<>{t.ref} <span className="nx-thin">{t.subject}</span></>}
      sub={`${t.project?.name ?? ""}, ${byWords(t)}`}
      onClick={() => onOpen(t)}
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

/* ---------------------------------------------------------------- the sheet */

/** Opens one EI: move it, plan it, or go to its task, its files or its entry in the log. */
export function EiSheet({ vo, target, onClose, next }: { vo: Variation | null; target: Target | null; onClose: () => void; /** The same team's next one. */ next?: Target | null }) {
  const [last, setLast] = useState<{ vo: Variation; target: Target | null } | null>(null);
  // Kept while the sheet slides away, and fresh while it's open.
  useEffect(() => {
    if (vo) setLast({ vo, target });
  }, [vo, target]);
  const shown = vo ? { vo, target } : last;
  return (
    <Sheet open={!!vo} onClose={onClose} title={shown ? refOf(shown.vo) : ""}>
      {shown && <Inside key={shown.vo.id} vo={shown.vo} t={shown.target} next={next ?? null} onClose={onClose} />}
    </Sheet>
  );
}

function Inside({ vo, t, next, onClose }: { vo: Variation; t: Target | null; next: Target | null; onClose: () => void }) {
  const people = usePeople();
  const { canAssign } = useAuth();
  const me = useMe();
  const teams = useProjectTeams();
  const amounts = useVoAmounts();
  const row = amounts.groups.flatMap((g) => g.rows).find((r) => r.vo?.id === vo.id);
  const amount = row?.submitted ?? row?.estimated ?? null;
  const names = (t?.people ?? vo.owners ?? []).map((id) => people.get(id)).filter((p) => !!p);
  const sent = lastSent(vo);
  const leader = people.get(teams.leader(vo.project_id))?.short_name ?? people.active.find((p) => p.role === "manager" && p.assignable !== false)?.short_name;
  const inTeam = canAssign || teams.team(vo.project_id).includes(me.id);
  const work = t?.kind === "work" ? t : null;
  const canMove = !!work && (work.mine || work.plans) && !work.task?.tracked && (work.task?.status === "todo" || work.task?.status === "in_progress") && work.task?.hold !== "on";
  return (
    <>
      <p style={{ marginTop: -4 }}>{t?.subject ?? shortSubject(vo.title)}</p>
      {!t && <Status kind={voBucket(vo) === "closed" ? "good" : "plain"}>{voStatusText(vo)}{sent ? `, sent ${shortDay(sent)}` : ""}</Status>}
      {work && (canMove ? <Mover t={work} /> : <Still t={work} />)}
      {t?.kind === "send" && t.sub && <Send t={t} can={inTeam} onDone={onClose} />}
      {t?.kind === "free" && !t.plans && <p>No date yet. {leader ?? "A manager"} sets it.</p>}
      {!!names.length && (
        <div className="nx-r" style={{ flexWrap: "wrap", gap: "8px 14px" }}>
          {names.map((p) => (
            <span key={p.id} className="nx-r" style={{ gap: 7 }}>
              <Face person={p} size={30} /> <b style={{ fontWeight: 500 }}>{p.short_name}</b>
            </span>
          ))}
        </div>
      )}
      {t?.plans && <Plan t={t} next={next} />}
      <List>
        {work?.task && <Row title="Open the task" sub="Steps, files, notes and handing it in" to={`/tasks/${work.task.id}`} />}
        {t?.kind === "send" && t.sub && <Row title="Open the submission" sub="Files and notes" to={`/submissions?id=${t.sub.id}`} />}
        <Row title="Entry in the VO log" sub={amount != null ? `${row?.submitted != null ? "Submitted" : "Estimated"}, SAR ${amountText(amount)}` : "Dates, amounts and ECJV's replies"} to={`/vo-log/full?vo=${vo.id}`} />
      </List>
    </>
  );
}

/** Where it stands, for someone who can't move it. */
function Still({ t }: { t: Target }) {
  return (
    <div style={{ display: "grid", gap: 10 }}>
      <div className="nx-hd">
        <div className="nx-big">{t.progress}%</div>
        <PaceChip t={t} />
      </div>
      <Bar label={t.ref} value={t.progress} colour={colourOf(t)} />
      <p>{t.due ? `Due ${dayWords(t.due)}` : "No date yet"}</p>
    </div>
  );
}

const HAND_IN = "To hand it in, open the task or send your update when you check out.";
function Mover({ t }: { t: Target }) {
  const invalidate = useInvalidate();
  const today = todayISO();
  const [at, setAt] = useState(t.progress);
  const { busy, error, run } = useDoing();
  useEffect(() => setAt(t.progress), [t.progress]);
  const move = async (to: number) => {
    const { error: e } = await supabase.rpc("move_target", { p_task: t.task!.id, p_progress: to });
    if (e) throw e;
    await invalidate("tasks", "activity");
  };
  const save = () =>
    run("move", async () => {
      const was = t.progress;
      await move(at);
      say(`${t.ref} is at ${at}%`, { undo: () => void move(was).catch((e) => say(errorMessage(e), { bad: true })) });
    }, errorMessage);
  const mark = t.pace.week > 0 && t.pace.state !== "late";
  return (
    <div style={{ display: "grid", gap: 8 }}>
      <div className="nx-hd">
        <div className="nx-big" aria-live="polite">{at}%</div>
        <PaceChip t={t} />
      </div>
      <span className="nx-goal thumb">
        <input className="nx-range" type="range" min={0} max={95} step={5} value={at} aria-label={`How far is ${t.ref}`} aria-valuetext={`${at} percent`} style={{ ["--p" as string]: `${(at / 95) * 100}%` }} onChange={(e) => setAt(Number(e.target.value))} />
        {mark && <u style={{ left: `calc(21px + (100% - 42px) * ${Math.min(95, t.pace.week) / 95})` }} />}
      </span>
      <p>
        {t.due ? `${dueWords(t.due, today).replace(/^d/, "D")}` : "No date yet"}.{mark ? ` The mark is where it should be by the end of this week, near ${t.pace.week}%.` : ""}{at >= 95 ? ` ${HAND_IN}` : ""}
      </p>
      {error && <p className="nx-err" role="alert">{error}</p>}
      {at !== t.progress && <Btn wide busy={!!busy} icon="check" onClick={() => void save()}>Save {at}%</Btn>}
    </div>
  );
}

/** Ready to go in: the day it's wanted, and one button once it has gone. */
function Send({ t, can, onDone }: { t: Target; can: boolean; onDone: () => void }) {
  const invalidate = useInvalidate();
  const today = todayISO();
  const { busy, error, run } = useDoing();
  const refresh = () => invalidate("submissions", "variations", "activity");
  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div className="nx-hd">
        <div>
          <div className="nx-big m">{t.due && dayWords(t.due)}</div>
          <p>Submit by, {t.due && dueWords(t.due, today).replace(/^due (today|tomorrow)$/, "$1").replace(/^due .*/, `${Math.round((Date.parse(t.due) - Date.parse(today)) / 86_400_000)} days left`)}</p>
        </div>
        {t.late && <Status kind="bad">{t.pace.words}</Status>}
      </div>
      {error && <p className="nx-err" role="alert">{error}</p>}
      {can && (
        <Btn
          wide
          busy={!!busy}
          icon="check"
          onClick={() =>
            void run("sent", async () => {
              await setSubmissionStatus(t.sub!.id, "sent");
              await refresh();
              onDone();
              say(`${t.ref} is marked as submitted today`, {
                undo: () => void setSubmissionStatus(t.sub!.id, "open").then(refresh).catch((e) => say(errorMessage(e), { bad: true })),
              });
            }, errorMessage)
          }
        >
          It was submitted today
        </Btn>
      )}
    </div>
  );
}

/** For whoever plans the project: the date and the people. Closed until asked for. */
function Plan({ t, next }: { t: Target; next: Target | null }) {
  const invalidate = useInvalidate();
  const people = usePeople();
  const teams = useProjectTeams();
  const { canAssign } = useAuth();
  const today = todayISO();
  const free = t.kind === "free";
  const send = t.kind === "send" || (free && voBucket(t.vo) === "completed");
  const team = teams.team(t.vo.project_id);
  const start = t.people.length ? t.people : team;
  const [open, setOpen] = useState(free);
  const [due, setDue] = useState(t.due ?? "");
  const [who, setWho] = useState(start);
  const { busy, error, setError, run } = useDoing();
  // Someone else's change, or this one once saved.
  useEffect(() => (setDue(t.due ?? ""), setWho(start)), [t.due, start.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const from = people.active.filter((p) => team.includes(p.id) || start.includes(p.id) || (canAssign && p.assignable !== false && !p.attendance_exempt));
  const changed = due !== (t.due ?? "") || [...who].sort().join() !== [...t.people].sort().join();
  const weekend = due && [5, 6].includes(new Date(`${due}T12:00:00Z`).getUTCDay());
  const save = () =>
    run("plan", async () => {
      const { error: e } = await supabase.rpc("plan_vo", { p_variation: t.id, p_due: due || null, p_people: who, p_title: t.subject });
      if (e) throw e;
      await invalidate("tasks", "submissions", "variations", "activity");
      setOpen(false);
      say(`${t.ref} is ${send ? "to be submitted" : "due"} by ${dayWords(due)}. ${who.length === 1 ? "They have" : "The team has"} been told`);
    }, errorMessage);
  if (!open) return <Btn quiet wide icon="cal" onClick={() => setOpen(true)}>Change the date or people</Btn>;
  return (
    <div className="nx-well" style={{ display: "grid", gap: 12, padding: 16 }}>
      <label style={{ display: "grid", gap: 7 }}>
        <b>{send ? "Submit by" : "Due on"}</b>
        <input type="date" value={due} min={t.due && t.due < today ? undefined : today} onChange={(e) => (setError(null), setDue(e.target.value))} />
        {due && (weekend ? <small className="nx-wait-t">{fmtDate(due, { weekday: "long", day: "numeric", month: "long" })}, a weekend</small> : <small>{fmtDate(due, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</small>)}
        {next && <small>The same people's next one is {next.ref}, {byWords(next)}.</small>}
      </label>
      <div role="group" aria-label="Who is on it" style={{ display: "grid", gap: 7 }}>
        <b>Who is on it</b>
        <div className="nx-picks">
          {from.map((p) => {
            const on = who.includes(p.id);
            return (
              <button key={p.id} type="button" aria-pressed={on} onClick={() => (setError(null), setWho(on ? who.filter((x) => x !== p.id) : [...who, p.id]))}>
                <Face person={p} size={28} />
                {p.short_name}
                {on && <Icon n="check" />}
              </button>
            );
          })}
        </div>
      </div>
      {error && <p className="nx-err" role="alert">{error}</p>}
      <div className="nx-btns">
        {!free && <Btn quiet grow onClick={() => (setOpen(false), setDue(t.due ?? ""), setWho(start))}>Cancel</Btn>}
        <Btn grow busy={!!busy} disabled={!due || !who.length || !changed} onClick={() => void save()}>Save the plan</Btn>
      </div>
    </div>
  );
}

/** The sheet and what's open in it, for a screen with a list of targets. */
export function useEiSheet(all: Target[]) {
  const [id, setId] = useState<string | null>(null);
  const t = all.find((x) => x.id === id) ?? null;
  const key = t && [...t.people].sort().join();
  const next = t?.due ? all.find((x) => x.kind === "work" && x.due && x.due > t.due! && [...x.people].sort().join() === key) ?? null : null;
  return {
    id,
    open: (x: { id: string } | null) => setId(x?.id ?? null),
    sheet: (vo?: Variation | null): ReactNode => <EiSheet vo={id ? t?.vo ?? vo ?? null : null} target={t} next={next} onClose={() => setId(null)} />,
  };
}

/* ---------------------------------------------------------------- cards on Today and Work */

/** Under way. Being checked is not; already submitted with its task still open is, so somebody closes it. */
const running = (t: Target) => t.kind === "work" && t.pace.state !== "ahead" && t.pace.state !== "hold" && t.task?.status !== "in_review";

/** Someone's own targets: what's under way, what goes in, what's after, then any other tasks. */
export function MyTargets({ onAdd }: { onAdd: () => void }) {
  const me = useMe();
  const today = todayISO();
  const q = useTargets();
  const s = useEiSheet(q.list);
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
          {now.length > 0 && <List>{now.slice(0, 4).map((t) => <TargetLine key={t.id} t={t} onOpen={s.open} />)}</List>}
          {send.length > 0 && (
            <div>
              <h3 className="nx-part">To submit</h3>
              <List>{send.slice(0, 5).map((t) => <SendLine key={t.id} t={t} onOpen={s.open} />)}</List>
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
      {s.sheet()}
    </Card>
  );
}

export function SendLine({ t, onOpen }: { t: Target; onOpen: (t: Target) => void }) {
  return (
    <Row
      lead={t.project && <Mark name={t.project.name} colour={t.project.color} small />}
      title={<>{t.ref} <span className="nx-thin">{t.subject}</span></>}
      sub={<span className={t.late ? "nx-bad" : undefined}>{t.late ? t.pace.words : byWords(t).replace(/^s/, "S")}</span>}
      onClick={() => onOpen(t)}
    />
  );
}

/** For whoever runs the team: what's late or behind first, otherwise what comes next. */
export function TeamTargets({ onAdd }: { onAdd?: () => void }) {
  const q = useTargets();
  const s = useEiSheet(q.list);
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
          <List>{next.slice(0, 4).map((t) => (t.kind === "send" ? <SendLine key={t.id} t={t} onOpen={s.open} /> : <TargetLine key={t.id} t={t} onOpen={s.open} />))}</List>
          {next.length > 4 && <Link className="nx-btn quiet wide" to="/targets">All {all.length} in the programme</Link>}
        </>
      )}
      {onAdd && <Btn quiet wide icon="plus" onClick={onAdd}>New task</Btn>}
      {s.sheet()}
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
  const s = useEiSheet(q.list);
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
              <button key={t.id} type="button" className="nx-row nx-mini" onClick={() => s.open(t)} aria-label={`${t.ref} ${t.subject}, ${t.project?.name ?? ""}, ${byWords(t)}${t.kind === "work" ? `, ${t.progress}%` : ""}`}>
                <b>{t.ref}</b>
                <Lane t={t} axis={axis} today={today} i={i} />
                <small className={clsx("nx-n", t.late && "nx-bad")}>{t.due ? shortDay(t.due) : ""}</small>
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="nx-btns">
        <Btn quiet grow icon="plus" onClick={onAdd}>New task</Btn>
        <Link className="nx-btn quiet grow" to={has ? "/my-tasks" : "/my-tasks?view=team"}>All tasks{open ? ` (${open} other)` : ""}</Link>
      </div>
      {s.sheet()}
    </Card>
  );
}
