// The weekly summary, for Hassan and the seniors: one week of the team's tasks, hours, attendance
// and VO log changes on a page, added up from what is already recorded (lib/weekSummary). It prints
// as a document in the same style as the weekly update report, and downloads as Excel.
import "@/styles/week.css";
import { useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import clsx from "clsx";
import { ChevronLeft, ChevronRight, ClipboardList, Download, Lock, Printer } from "lucide-react";
import { usePeople, useProjectMap, useSettings, useTasks } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { VO_STATUS } from "@/lib/constants";
import { sar } from "@/lib/format";
import { nameList, peopleOn } from "@/lib/people";
import { REPORT_BRAND } from "@/lib/reportBrand";
import { printReport } from "@/lib/reportShare";
import { errorMessage } from "@/lib/supabase";
import { addDays, fmtDate, todayISO, weekStart } from "@/lib/time";
import { useTimeReport } from "@/lib/timeReport";
import type { Task, VoStatus } from "@/lib/types";
import { saveBlob } from "@/lib/vologExcel";
import { voFollowUps } from "@/lib/volog";
import { buildWeek, useTasksFinished, useVoActivity, voChanges, type PresenceDay, type VoChange, type WeekSummary as Week } from "@/lib/weekSummary";
import { QsLogo } from "@/components/Brand";
import { PageHead } from "@/components/PageHead";
import { Avatar, CountUp, Empty, Loading, useToast } from "@/components/ui";
import { usePresenceRange, useTrackingStart } from "./attendance/shared";
import { useVariations } from "./project/api";
import { REPORT_CSS, reportVars, useReportStyles } from "./updates/ReportDocument";

const hoursText = (secs: number) => {
  const h = secs / 3600;
  return h >= 100 ? `${Math.round(h)}h` : h > 0 ? `${Math.round(h * 10) / 10}h` : "0h";
};
const dayText = (iso: string) => fmtDate(iso, { weekday: "short", day: "numeric", month: "short" });
const rangeText = (from: string, to: string) => `${dayText(from)} to ${dayText(to)} ${to.slice(0, 4)}`;
const stageLabel = (s: string) => VO_STATUS[s as VoStatus]?.label ?? s;
const CHANGE_WORD = { added: "Added", stage: "Stage moved", values: "Values changed" } as const;

export default function WeekSummary() {
  const { canAssign } = useAuth();
  const toast = useToast();
  const people = usePeople();
  const projects = useProjectMap();
  const settings = useSettings().data;
  const today = todayISO();
  const thisWeek = weekStart(today);
  const [from, setFrom] = useState(thisWeek);
  const to = addDays(from, 6);
  const current = from === thisWeek;

  const finishedQ = useTasksFinished(from, to);
  const openQ = useTasks({ openOnly: true });
  const logsQ = useTimeReport(from, to);
  const presenceQ = usePresenceRange(from, to, canAssign);
  const tracking = useTrackingStart();
  const activityQ = useVoActivity(from, to);
  const vosQ = useVariations();
  const [busy, setBusy] = useState<"excel" | "print" | null>(null);
  const docRef = useRef<HTMLDivElement>(null);
  useReportStyles();

  const week = useMemo(
    () =>
      buildWeek({
        from,
        to,
        people: people.active,
        finished: finishedQ.data ?? [],
        open: openQ.data ?? [],
        logs: logsQ.data ?? [],
        presence: (presenceQ.data ?? []) as PresenceDay[],
        workDays: settings?.work_days,
        trackingStart: tracking.data,
      }),
    [from, to, people.active, finishedQ.data, openQ.data, logsQ.data, presenceQ.data, settings?.work_days, tracking.data],
  );
  const changes = useMemo(() => voChanges(activityQ.data ?? [], stageLabel, (n) => sar(n)), [activityQ.data]);
  const needAction = useMemo(() => new Set(voFollowUps(vosQ.data ?? []).filter((f) => f.kind !== "check").map((f) => f.v.id)).size, [vosQ.data]);
  const loading = finishedQ.isLoading || openQ.isLoading || logsQ.isLoading;
  const label = rangeText(from, to) + (current ? " (so far)" : "");
  const who = (t: Task) => nameList(peopleOn(t).map((id) => people.get(id)?.short_name ?? "Someone"));
  const pkg = (id: string | null) => (id ? projects.get(id)?.name ?? "" : "");

  if (!canAssign) {
    return (
      <div className="page">
        <PageHead title="Weekly summary" />
        <div className="glass">
          <Empty icon={<Lock />} title="This page is for managers and seniors">
            It adds up the team's week: tasks, hours, attendance and the VO log.
          </Empty>
        </div>
      </div>
    );
  }

  async function onExcel() {
    setBusy("excel");
    try {
      const { buildWeekWorkbook } = await import("@/lib/weekExcel");
      const blob = await buildWeekWorkbook(week, changes, label, (id) => people.get(id), projects.byId, (ids) => nameList(ids.map((id) => people.get(id)?.short_name ?? "Someone")));
      saveBlob(blob, `QS Team week ${from} to ${to}.xlsx`);
      toast("Weekly summary downloaded");
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setBusy(null);
    }
  }
  async function onPrint() {
    if (!docRef.current) return;
    setBusy("print");
    try {
      await printReport(docRef.current.firstElementChild as HTMLElement, REPORT_CSS + PRINT_CSS, `QS Team weekly summary, ${label}`);
    } catch {
      toast("It couldn't be printed. Try the Excel file instead.", "error");
    } finally {
      setBusy(null);
    }
  }

  const strip = [
    { n: week.totals.finished, label: "Tasks finished", sub: week.totals.finishedLate ? `${week.totals.finishedLate} handed in late` : "all on time", tone: "" },
    { n: week.totals.overdue, label: "Late now", sub: `of ${week.totals.open} open`, tone: week.totals.overdue ? "late" : "" },
    { n: null, text: hoursText(week.totals.secs), label: "Hours on tasks", sub: "from the stopwatch", tone: "" },
    { n: changes.length, label: "VO log changes", sub: needAction ? `${needAction} need action now` : "nothing waiting", tone: "" },
  ];

  return (
    <div className="page week-page">
      <PageHead
        title="Weekly summary"
        sub={label}
        help="The team's week from what is already recorded: tasks, hours, attendance and the VO log."
        actions={
          <>
            <button className="btn" type="button" onClick={onPrint} disabled={busy !== null || loading}>
              <Printer /> {busy === "print" ? "Preparing..." : "Print or PDF"}
            </button>
            <button className="btn primary" type="button" onClick={onExcel} disabled={busy !== null || loading}>
              <Download /> {busy === "excel" ? "Making the file..." : "Excel"}
            </button>
          </>
        }
      />

      <div className="wk-nav" role="group" aria-label="Week">
        <button type="button" className="icon-btn small" onClick={() => setFrom(addDays(from, -7))} aria-label="The week before">
          <ChevronLeft />
        </button>
        <button type="button" className={clsx("wk-chip", current && "on")} aria-pressed={current} onClick={() => setFrom(thisWeek)}>
          This week
        </button>
        <button type="button" className={clsx("wk-chip", from === addDays(thisWeek, -7) && "on")} aria-pressed={from === addDays(thisWeek, -7)} onClick={() => setFrom(addDays(thisWeek, -7))}>
          Last week
        </button>
        <button type="button" className="icon-btn small" onClick={() => setFrom(addDays(from, 7))} disabled={current} aria-label="The week after">
          <ChevronRight />
        </button>
      </div>

      {loading ? (
        <Loading rows={6} />
      ) : (
        <>
          <div className="wk-strip glass">
            {strip.map((s) => (
              <div key={s.label} className={s.tone}>
                <b>{s.n != null ? <CountUp value={s.n} /> : s.text}</b>
                <span>{s.label}</span>
                <em>{s.sub}</em>
              </div>
            ))}
          </div>

          <section className="glass wk-card">
            <header>
              <h2>The team</h2>
              <span className="wk-hint">{week.workdays.length ? `${week.workdays.length} working ${week.workdays.length === 1 ? "day" : "days"} so far` : "No working days yet"}</span>
            </header>
            <div className="wk-scroll">
              <table className="table wk-team">
                <thead>
                  <tr>
                    <th>Person</th>
                    <th className="r">Finished</th>
                    <th className="r">Handed in late</th>
                    <th className="r">Open now</th>
                    <th className="r">Late now</th>
                    <th className="r">Hours</th>
                    <th className="r">Days in</th>
                    <th className="r">Leave</th>
                    <th className="r">Absent</th>
                  </tr>
                </thead>
                <tbody>
                  {week.people.map((p) => (
                    <tr key={p.person.id}>
                      <td>
                        <Link to={`/people/${p.person.id}`} className="wk-person">
                          <Avatar person={p.person} size={26} />
                          <span>{p.person.full_name}</span>
                        </Link>
                      </td>
                      <td className="r num">{p.finished || <span className="faint">–</span>}</td>
                      <td className={clsx("r num", p.finishedLate > 0 && "warn")}>{p.finishedLate || <span className="faint">–</span>}</td>
                      <td className="r num">{p.open || <span className="faint">–</span>}</td>
                      <td className={clsx("r num", p.overdue > 0 && "late")}>{p.overdue || <span className="faint">–</span>}</td>
                      <td className="r num">{p.secs ? hoursText(p.secs) : <span className="faint">–</span>}</td>
                      <td className="r num">{p.daysIn == null ? <span className="faint">n/a</span> : `${p.daysIn} of ${week.workdays.length}`}</td>
                      <td className="r num">{p.leave ? p.leave : <span className="faint">–</span>}</td>
                      <td className={clsx("r num", (p.absent ?? 0) > 0 && "late")}>{p.absent ? p.absent : <span className="faint">–</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="wk-people-cards">
              {week.people.map((p) => (
                <li key={p.person.id}>
                  <Link to={`/people/${p.person.id}`} className="wk-person">
                    <Avatar person={p.person} size={30} />
                    <span>{p.person.full_name}</span>
                  </Link>
                  <dl>
                    <div><dt>Finished</dt><dd>{p.finished}{p.finishedLate ? <small className="warn"> {p.finishedLate} late</small> : null}</dd></div>
                    <div><dt>Open</dt><dd>{p.open}{p.overdue ? <small className="late"> {p.overdue} late</small> : null}</dd></div>
                    <div><dt>Hours</dt><dd>{hoursText(p.secs)}</dd></div>
                    <div><dt>Days in</dt><dd>{p.daysIn == null ? "n/a" : `${p.daysIn} of ${week.workdays.length}`}{p.absent ? <small className="late"> {p.absent} absent</small> : p.leave ? <small> {p.leave} leave</small> : null}</dd></div>
                  </dl>
                </li>
              ))}
            </ul>
          </section>

          <div className="wk-two">
            <section className="glass wk-card">
              <header>
                <h2>Late now <em>{week.late.length}</em></h2>
                <span className="wk-hint">Open tasks past their due date</span>
              </header>
              {week.late.length === 0 ? (
                <p className="wk-none">Nothing is late.</p>
              ) : (
                <ul className="wk-list">
                  {week.late.slice(0, 12).map((l) => (
                    <li key={l.task.id}>
                      <Link to={`/tasks/${l.task.id}`}>
                        <span className="wk-t">{l.task.title}</span>
                        <span className="wk-m">
                          <span>{who(l.task) || "Nobody yet"}</span>
                          {pkg(l.task.project_id) && <span>{pkg(l.task.project_id)}</span>}
                          <b className="late">{l.days} {l.days === 1 ? "day" : "days"} late</b>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              {week.late.length > 12 && <p className="wk-more">And {week.late.length - 12} more, in the Excel file and on Tasks.</p>}
            </section>

            <section className="glass wk-card">
              <header>
                <h2>Finished <em>{week.finished.length}</em></h2>
                <span className="wk-hint">Tasks finished in this week</span>
              </header>
              {week.finished.length === 0 ? (
                <p className="wk-none">Nothing has been finished in this week yet.</p>
              ) : (
                <ul className="wk-list">
                  {week.finished.slice(0, 12).map((f) => (
                    <li key={f.task.id}>
                      <Link to={`/tasks/${f.task.id}`}>
                        <span className="wk-t">{f.task.title}</span>
                        <span className="wk-m">
                          <span>{who(f.task) || "Nobody"}</span>
                          {pkg(f.task.project_id) && <span>{pkg(f.task.project_id)}</span>}
                          <span>{dayText(f.on)}</span>
                          {f.lateBy > 0 && <b className="warn">{f.lateBy} {f.lateBy === 1 ? "day" : "days"} late</b>}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              {week.finished.length > 12 && <p className="wk-more">And {week.finished.length - 12} more, in the Excel file.</p>}
            </section>
          </div>

          <section className="glass wk-card">
            <header>
              <h2>VO log <em>{changes.length}</em></h2>
              <span className="wk-hint">What changed in this week</span>
              <Link to="/vo-log?view=action" className="wk-link">
                <ClipboardList aria-hidden /> {needAction ? `${needAction} need action now` : "Needs action"}
              </Link>
            </header>
            {changes.length === 0 ? (
              <p className="wk-none">Nothing in the VO log changed in this week.</p>
            ) : (
              <ChangeList changes={changes} pkg={pkg} name={(id) => people.get(id)?.short_name ?? ""} />
            )}
          </section>
        </>
      )}

      {/* The same week as a document, for Print or PDF (never shown on screen). */}
      <div className="wk-print-holder" aria-hidden ref={docRef}>
        <PrintDoc week={week} changes={changes} label={label} who={who} pkg={pkg} name={(id) => people.get(id)?.short_name ?? ""} needAction={needAction} />
      </div>
    </div>
  );
}

/** A big reload of the log (dozens added at once) is said in one line instead of dozens. */
function ChangeList({ changes, pkg, name }: { changes: VoChange[]; pkg: (id: string | null) => string; name: (id: string | null) => string }) {
  const added = changes.filter((c) => c.kind === "added");
  const rest = changes.filter((c) => c.kind !== "added");
  const fold = added.length > 8;
  const rows = fold ? rest : changes;
  return (
    <ul className="wk-list wk-changes">
      {fold && (
        <li>
          <div>
            <span className="wk-t">{added.length} entries added to the log</span>
            <span className="wk-m">
              <span>{[...new Set(added.map((c) => pkg(c.projectId)).filter(Boolean))].join(", ")}</span>
              <span>{dayText(added[added.length - 1].at.slice(0, 10))}</span>
            </span>
          </div>
        </li>
      )}
      {rows.slice(0, 20).map((c) => (
        <li key={c.id}>
          <Link to={c.voId ? `/vo-log?vo=${c.voId}` : "/vo-log"}>
            <span className="wk-t">
              <b>{c.ref}</b> {c.text}
            </span>
            <span className="wk-m">
              <span>{CHANGE_WORD[c.kind]}</span>
              {pkg(c.projectId) && <span>{pkg(c.projectId)}</span>}
              <span>{dayText(c.at.slice(0, 10))}</span>
              {name(c.actor) && <span>by {name(c.actor)}</span>}
            </span>
          </Link>
        </li>
      ))}
      {rows.length > 20 && <li className="wk-more">And {rows.length - 20} more, in the Excel file.</li>}
    </ul>
  );
}

/* ------------------------------------------------------------------ the printed document */

const PRINT_CSS = `
.rp-doc .wkp-table { width: 100%; border-collapse: collapse; font-size: 12px; }
.rp-doc .wkp-table th { text-align: left; font-weight: 700; font-size: 10.5px; letter-spacing: 0.04em; text-transform: uppercase; color: var(--rp-muted); padding: 6px; border-bottom: 2px solid var(--rp-primary); }
.rp-doc .wkp-table td { padding: 6px; border-bottom: 1px solid var(--rp-line); vertical-align: top; }
.rp-doc .wkp-table .num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
.rp-doc .wkp-table tr { break-inside: avoid; }
.rp-doc .wkp-late { color: #b3261e; font-weight: 700; }
.rp-doc .wkp-muted { color: var(--rp-muted); }
`;

function PrintDoc({ week, changes, label, who, pkg, name, needAction }: { week: Week; changes: VoChange[]; label: string; who: (t: Task) => string; pkg: (id: string | null) => string; name: (id: string | null) => string; needAction: number }) {
  const added = changes.filter((c) => c.kind === "added");
  const fold = added.length > 8;
  const rows = fold ? changes.filter((c) => c.kind !== "added") : changes;
  return (
    <article className="rp-doc" style={reportVars()}>
      <header className="rp-head">
        <div className="rp-logos">
          <span className="rp-nc">
            <QsLogo size={62} print tone="blue" />
          </span>
        </div>
        <div className="rp-head-text">
          <h1>Weekly summary</h1>
          <p className="rp-period">{label}</p>
          <p className="rp-by">{REPORT_BRAND.preparedBy}</p>
        </div>
      </header>
      <div className="rp-rule" />
      <div className="rp-body">
        <section className="rp-section">
          <div className="rp-stats">
            <div className="rp-stat"><b>{week.totals.finished}</b><span>Tasks finished</span></div>
            <div className="rp-stat"><b>{week.totals.overdue}</b><span>Late now, of {week.totals.open} open</span></div>
            <div className="rp-stat"><b>{hoursText(week.totals.secs)}</b><span>Hours on tasks</span></div>
            <div className="rp-stat"><b>{changes.length}</b><span>VO log changes</span></div>
          </div>
        </section>
        <section className="rp-section">
          <div className="rp-section-head"><h2>The team</h2></div>
          <table className="wkp-table">
            <thead>
              <tr><th>Person</th><th className="num">Finished</th><th className="num">Handed in late</th><th className="num">Open now</th><th className="num">Late now</th><th className="num">Hours</th><th className="num">Days in</th><th className="num">Leave</th><th className="num">Absent</th></tr>
            </thead>
            <tbody>
              {week.people.map((p) => (
                <tr key={p.person.id}>
                  <td>{p.person.full_name}</td>
                  <td className="num">{p.finished}</td>
                  <td className="num">{p.finishedLate || ""}</td>
                  <td className="num">{p.open}</td>
                  <td className={clsx("num", p.overdue > 0 && "wkp-late")}>{p.overdue || ""}</td>
                  <td className="num">{p.secs ? hoursText(p.secs) : ""}</td>
                  <td className="num">{p.daysIn == null ? "n/a" : `${p.daysIn} of ${week.workdays.length}`}</td>
                  <td className="num">{p.leave || ""}</td>
                  <td className={clsx("num", (p.absent ?? 0) > 0 && "wkp-late")}>{p.absent || ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section className="rp-section">
          <div className="rp-section-head"><h2>Late now</h2><span className="rp-note">{week.late.length} open {week.late.length === 1 ? "task" : "tasks"} past the due date</span></div>
          {week.late.length === 0 ? (
            <p className="rp-note">Nothing is late.</p>
          ) : (
            <table className="wkp-table">
              <thead><tr><th>Task</th><th>Who</th><th>Project</th><th className="num">Due</th><th className="num">Days late</th></tr></thead>
              <tbody>
                {week.late.map((l) => (
                  <tr key={l.task.id}><td>{l.task.title}</td><td>{who(l.task)}</td><td>{pkg(l.task.project_id)}</td><td className="num">{fmtDate(l.task.due_date)}</td><td className="num wkp-late">{l.days}</td></tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
        <section className="rp-section">
          <div className="rp-section-head"><h2>Finished</h2><span className="rp-note">{week.finished.length} in this week</span></div>
          {week.finished.length === 0 ? (
            <p className="rp-note">Nothing was finished in this week.</p>
          ) : (
            <table className="wkp-table">
              <thead><tr><th>Task</th><th>Who</th><th>Project</th><th className="num">Handed in</th><th className="num">Days late</th></tr></thead>
              <tbody>
                {week.finished.map((f) => (
                  <tr key={f.task.id}><td>{f.task.title}</td><td>{who(f.task)}</td><td>{pkg(f.task.project_id)}</td><td className="num">{fmtDate(f.on)}</td><td className="num">{f.lateBy || ""}</td></tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
        <section className="rp-section">
          <div className="rp-section-head"><h2>VO log</h2><span className="rp-note">{changes.length} {changes.length === 1 ? "change" : "changes"} in this week{needAction ? `, ${needAction} need action now` : ""}</span></div>
          {changes.length === 0 ? (
            <p className="rp-note">Nothing in the VO log changed in this week.</p>
          ) : (
            <table className="wkp-table">
              <thead><tr><th>When</th><th>Package</th><th>Reference</th><th>What changed</th><th>By</th></tr></thead>
              <tbody>
                {fold && (
                  <tr><td>{fmtDate(added[added.length - 1].at.slice(0, 10))}</td><td>{[...new Set(added.map((c) => pkg(c.projectId)).filter(Boolean))].join(", ")}</td><td className="wkp-muted">{added.length} entries</td><td>Added to the log</td><td>{name(added[0].actor)}</td></tr>
                )}
                {rows.map((c) => (
                  <tr key={c.id}><td>{fmtDate(c.at.slice(0, 10))}</td><td>{pkg(c.projectId)}</td><td>{c.ref}</td><td>{CHANGE_WORD[c.kind]}: {c.text}</td><td>{name(c.actor)}</td></tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </article>
  );
}
