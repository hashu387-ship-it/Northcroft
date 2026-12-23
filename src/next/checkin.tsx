// Checking in and out: one card on Today, and the check-out sheet with today's update already filled
// in from the tasks. The order matters: the update goes first, then the check-out. If the check-out is
// refused (not at the office) the update stays sent, the words stay, and trying again only checks out.
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { errorMessage } from "@/lib/supabase";
import { fmtClock, fmtDuration, fmtMinutes, fmtTime12 } from "@/lib/time";
import type { RecordPhase } from "@/lib/recordAttendance";
import { useNow } from "@/pages/attendance/shared";
import type { Day, DayTask } from "./day";
import { Icon, Tile } from "./icons";
import { lateLevel, lateWords, minutesLate } from "./late";
import { Bar, Btn, Card, Sheet, Status, Waiting, hush, say } from "./ui";
import { dueWords } from "./words";

const PHASE: Record<RecordPhase, string> = { locating: "Finding where you are", saving: "Saving" };
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
/** "9 h 07 min" of the day, from a check-in. */
const lengthOf = (from: string, to: string | null) => fmtDuration(from, to);

/** One bar per working hour, filled as the day goes. */
function Hours({ day, now }: { day: Day; now: number }) {
  const total = Math.max(1, Math.round((minutes(day.workEnd) - minutes(day.workStart)) / 60));
  const worked = (Date.parse(day.outAt ?? new Date(now).toISOString()) - Date.parse(day.inAt!)) / 3_600_000;
  return (
    <div className="nx-parts" role="img" aria-label={`${Math.min(total, Math.max(0, Math.floor(worked)))} of ${total} hours`}>
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className="nx-bar" style={{ ["--c" as string]: "var(--nx-good)", ["--v" as string]: `${Math.round(Math.max(0, Math.min(1, worked - i)) * 100)}%` }} />
      ))}
    </div>
  );
}

/** What went wrong, with what to do about it. */
type Trouble = { kind: "no-location" | "refused" | "error"; message: string };

function useRecord(day: Day) {
  const [phase, setPhase] = useState<RecordPhase | null>(null);
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  /** True once it's saved, or kept on the phone. */
  async function record(entry: "in" | "out", note: string, withLocation = true): Promise<boolean> {
    setTrouble(null);
    setPhase(day.officeOnly || withLocation ? "locating" : "saving");
    try {
      const r = await day.record(entry, { note, withLocation, onPhase: setPhase });
      if (r.kind !== "saved" && r.kind !== "queued") {
        hush();
        setTrouble(r);
        return false;
      }
      const at = fmtTime12(r.kind === "queued" ? r.at : entry === "in" ? r.row.check_in_at : r.row.check_out_at);
      const done = entry === "in" ? "Checked in" : "Checked out";
      if (r.kind === "queued") say(`${done} at ${at}. No signal, so it's kept on this phone and sent by itself later${entry === "out" && day.owesUpdate ? ". Today's update still has to be sent" : ""}`, { ms: 8000 });
      else {
        const where = entry === "in" ? r.row.in_place_name : r.row.out_place_name;
        say(`${done} at ${at}${where ? `, ${where}` : ""}`, entry === "out" ? { undo: () => void day.undoOut().then(() => say("You're checked in again"), (e) => say(errorMessage(e), { bad: true })) } : {});
      }
      await day.refresh();
      return true;
    } catch (e) {
      setTrouble({ kind: "error", message: errorMessage(e) });
      return false;
    } finally {
      setPhase(null);
    }
  }
  return { phase, trouble, setTrouble, record };
}

function TroubleNote({ trouble, entry, day, busy, retry }: { trouble: Trouble; entry: "in" | "out"; day: Day; busy: boolean; retry: (withLocation: boolean) => void }) {
  const verb = entry === "in" ? "Check in" : "Check out";
  return (
    <div className="nx-well" role="alert" style={{ display: "grid", gap: 10 }}>
      <b className="nx-bad">{trouble.kind === "no-location" ? "We couldn't get your location" : entry === "in" ? "Not checked in" : "Not checked out"}</b>
      <p>
        {trouble.message}
        {trouble.kind === "no-location" && (day.officeOnly ? " Turn location on for Northcroft and try again." : ` You can still ${verb.toLowerCase()}. It's recorded without a location.`)}
      </p>
      <div className="nx-btns">
        <Btn quiet disabled={busy} onClick={() => retry(true)}>Try again</Btn>
        {trouble.kind === "no-location" && !day.officeOnly && (
          <Btn quiet disabled={busy} onClick={() => retry(false)}>{verb} without it</Btn>
        )}
      </div>
    </div>
  );
}

export function DayCard({ day }: { day: Day }) {
  const now = useNow(30_000).getTime();
  const r = useRecord(day);
  const [note, setNote] = useState("");
  const [writing, setWriting] = useState(false);
  const [leaving, setLeaving] = useState(false);

  async function go(entry: "in" | "out", withLocation = true) {
    if (await r.record(entry, note, withLocation)) {
      setNote("");
      setWriting(false);
    }
  }
  const noteField = writing ? (
    <textarea autoFocus rows={2} maxLength={500} aria-label="A note with your check-in or check-out" placeholder="A note, if you like" value={note} onChange={(e) => setNote(e.target.value)} />
  ) : null;
  const busy = r.phase !== null;
  // Not in yet and past the start: the card says so, and by how much.
  const lateNow = !day.inAt && day.expected && now < Date.parse(`${day.date}T${day.workEnd}+03:00`) ? minutesLate(now, day.workStart) : 0;
  let body;
  if (day.loading) body = <Waiting />;
  else if (!day.inAt)
    body = (
      <>
        <div className="nx-r">
          <Tile n={lateNow ? "alert" : "clock"} tone={lateNow > 5 ? "bad" : lateNow ? "wait" : "good"} />
          <div className="nx-g">
            <h2 className="nx-h2">{lateNow ? <span className="nx-lateness" data-level={lateLevel(lateNow)}>{lateWords(lateNow)} late</span> : "Not checked in yet"}</h2>
            <p>Work {lateNow ? "started" : "starts"} at {fmtClock(day.workStart)}{lateNow ? ". Check in now." : ""}</p>
          </div>
        </div>
        {noteField}
        {r.trouble && <TroubleNote trouble={r.trouble} entry="in" day={day} busy={busy} retry={(w) => void go("in", w)} />}
        <div className="nx-btns">
          {!writing && <Btn quiet disabled={busy} onClick={() => setWriting(true)}>Add a note</Btn>}
          <Btn grow busy={busy} icon="pin" onClick={() => void go("in")}>{r.phase ? PHASE[r.phase] : "Check in"}</Btn>
        </div>
        {day.startedLongAgo(now) && <Link className="nx-link" to="/attendance">In, but couldn't check in? Ask to have it recorded</Link>}
      </>
    );
  else
    body = (
      <>
        <div className="nx-r">
          <Tile n={day.outAt ? "out" : "clock"} tone="good" />
          <div className="nx-g">
            <h2 className="nx-h2">{day.outAt ? `Out at ${fmtTime12(day.outAt)}` : `In at ${fmtTime12(day.inAt)}`}</h2>
            <p>{day.outAt ? (day.updateSent ? "Update sent. See you tomorrow." : "See you tomorrow.") : day.place ?? "Have a good day"}</p>
          </div>
          <div className="nx-big m" style={{ whiteSpace: "nowrap" }}>{lengthOf(day.inAt, day.outAt)}</div>
        </div>
        <Hours day={day} now={now} />
        <div className="nx-btns" style={{ flexWrap: "wrap" }}>
          {day.waiting && <Status kind="wait" icon="offline">On this phone, sends later</Status>}
          {day.lateMinutes > 0 ? <Status kind={day.lateMinutes > 5 ? "bad" : "wait"}>{fmtMinutes(day.lateMinutes)} late</Status> : !day.waiting && <Status kind="good">On time</Status>}
          {day.updateSent && !day.outAt && <Status kind="good">Update sent</Status>}
        </div>
        {!day.outAt && (
          <>
            {noteField}
            {r.trouble && <TroubleNote trouble={r.trouble} entry="out" day={day} busy={busy} retry={(w) => void go("out", w)} />}
            <div className="nx-btns">
              {!writing && !day.wantsUpdate() && <Btn quiet disabled={busy} onClick={() => setWriting(true)}>Add a note</Btn>}
              <Btn grow busy={busy} icon="out" onClick={() => (day.wantsUpdate() ? (hush(), setLeaving(true)) : void go("out"))}>{r.phase ? PHASE[r.phase] : "Check out"}</Btn>
            </div>
          </>
        )}
      </>
    );
  return (
    <Card label="Your day">
      {body}
      {day.outAt && day.owesUpdate && (
        <Link className="nx-well nx-r" to="/updates">
          <Icon n="note" />
          <span className="nx-g"><b>Today's update isn't sent</b><small>It takes a minute</small></span>
        </Link>
      )}
      {day.failed && (
        <Link className="nx-well nx-r" to="/attendance">
          <Icon n="alert" />
          <span className="nx-g"><b>One of your entries wasn't accepted</b><small>Open Attendance to send it again or take it away</small></span>
        </Link>
      )}
      <Sheet open={leaving} onClose={() => setLeaving(false)} title="Check out">
        <CheckOut day={day} onDone={() => setLeaving(false)} />
      </Sheet>
    </Card>
  );
}

interface Line {
  progress: number;
  note: string;
}

/** What goes in: every tracked task with steps, and anything moved or written about. */
export function linesToSend(tasks: DayTask[], lines: Record<string, Line>) {
  return tasks
    .map((t) => {
      const l = lines[t.id];
      const progress = t.steps.length ? Math.round((100 * t.steps.filter((s) => s.done).length) / t.steps.length) : l?.progress ?? t.progress;
      return { task_id: t.id, progress, note: l?.note ?? "", send: t.steps.length > 0 || (!!l && (l.progress !== t.progress || l.note.trim() !== "")) };
    })
    .filter((l) => l.send)
    .map(({ send: _, ...l }) => l);
}

function CheckOut({ day, onDone }: { day: Day; onDone: () => void }) {
  const r = useRecord(day);
  const [lines, setLines] = useState<Record<string, Line>>({});
  const [open, setOpen] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const [other, setOther] = useState("");
  const [blockers, setBlockers] = useState("");
  const [stage, setStage] = useState<"update" | "out" | null>(null);
  const [sent, setSent] = useState(day.updateSent);
  const [error, setError] = useState<string | null>(null);
  const [ticking, setTicking] = useState<string | null>(null);
  const shown = useMemo(() => (more ? day.tasks : day.tasks.filter((t) => t.underWay || lines[t.id])), [day.tasks, more, lines]);
  const rest = day.tasks.length - shown.length;
  const at = (t: DayTask) => lines[t.id] ?? { progress: t.progress, note: "" };
  const change = (t: DayTask, patch: Partial<Line>) => {
    setError(null);
    setLines((c) => ({ ...c, [t.id]: { ...at(t), ...patch } }));
  };
  const busy = stage !== null;

  async function leave(withLocation = true) {
    setStage("out");
    try {
      // A note written here is part of the update, not of the check-out.
      if (await r.record("out", "", withLocation)) onDone();
    } finally {
      setStage(null);
    }
  }
  async function sendAndLeave() {
    setError(null);
    r.setTrouble(null);
    if (!sent) {
      const out = linesToSend(day.tasks, lines);
      if (!out.length && !other.trim()) return setError("Say what you did today on one task, or under Other work.");
      setStage("update");
      try {
        await day.sendUpdate(out, other, blockers);
        setSent(true);
      } catch (e) {
        setStage(null);
        return setError(`${errorMessage(e)} Your words are still here.`);
      }
    }
    await leave();
  }

  return (
    <>
      <p>{sent ? "Your update is sent. Only the check-out is left." : "Tap a task to say how far it got today. Then go."}</p>
      {!sent && (
        <>
          <div className="nx-well" style={{ padding: "4px 6px" }}>
            {shown.map((t) => {
              const l = at(t);
              const done = t.steps.filter((s) => s.done).length;
              const isOpen = open === t.id;
              return (
                <div key={t.id}>
                  <button type="button" className="nx-row" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : t.id)}>
                    <span className="nx-r">
                      <span className="nx-g">
                        <b>{t.title}</b>
                        <small>{[t.project, dueWords(t.due, day.date)].filter(Boolean).join(", ")}</small>
                      </span>
                      <b className="nx-n">{t.steps.length ? `${done} of ${t.steps.length}` : `${l.progress}%`}</b>
                    </span>
                    <Bar label={t.title} value={t.steps.length ? (100 * done) / t.steps.length : l.progress} colour={l.progress === 100 ? "var(--nx-good)" : undefined} />
                  </button>
                  {isOpen && (
                    <div style={{ display: "grid", gap: 8, padding: "2px 10px 14px" }}>
                      {t.steps.length ? (
                        t.steps.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            className="nx-r nx-step"
                            role="checkbox"
                            aria-checked={s.done}
                            disabled={ticking === s.id}
                            onClick={() => {
                              setTicking(s.id);
                              day.tick(t, s).catch((e) => setError(errorMessage(e))).finally(() => setTicking(null));
                            }}
                          >
                            <span className="nx-tick">{s.done && <Icon n="check" />}</span>
                            <span className="nx-g">{s.text}</span>
                          </button>
                        ))
                      ) : (
                        <input className="nx-range" type="range" min={0} max={100} step={5} value={l.progress} aria-label={`How far is ${t.title}`} aria-valuetext={`${l.progress} percent`} style={{ ["--p" as string]: `${l.progress}%` }} onChange={(e) => change(t, { progress: Number(e.target.value) })} />
                      )}
                      <textarea rows={2} aria-label={`What you did today on ${t.title}`} placeholder="What you did on it today" value={l.note} onChange={(e) => change(t, { note: e.target.value })} />
                      {(t.steps.length ? done === t.steps.length : l.progress === 100) && <small>All done: it goes in to be checked when you send this.</small>}
                    </div>
                  )}
                </div>
              );
            })}
            {!shown.length && <p style={{ padding: 10 }}>{day.tasks.length ? "None of your tasks has been started." : "You have no open tasks."}</p>}
          </div>
          {rest > 0 && <Btn quiet wide onClick={() => setMore(true)}>Show {rest} not started</Btn>}
          <textarea rows={2} aria-label="Other work today" placeholder="Other work today, if any" value={other} onChange={(e) => (setError(null), setOther(e.target.value))} />
          <textarea rows={2} aria-label="Anything holding you up" placeholder="Anything holding you up?" value={blockers} onChange={(e) => setBlockers(e.target.value)} />
        </>
      )}
      {error && <p className="nx-err" role="alert">{error}</p>}
      {r.trouble && <TroubleNote trouble={r.trouble} entry="out" day={day} busy={busy} retry={(w) => void leave(w)} />}
      {(!sent || !r.trouble) && (
        <Btn wide busy={busy} icon="out" onClick={() => void sendAndLeave()}>
          {stage === "update" ? "Sending your update" : r.phase ? PHASE[r.phase] : sent ? "Check out" : "Send and check out"}
        </Btn>
      )}
      {!sent && (
        <Btn quiet wide disabled={busy} onClick={() => void leave()}>
          Check out without an update
        </Btn>
      )}
    </>
  );
}
