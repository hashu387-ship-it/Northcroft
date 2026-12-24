// VOs: Northcroft's EIs and VOs, sorted by what matters now: the date, the amount, the project or the
// stage. Tap one to open its page. The full log, with its Excel, is one tap away.
import { useMemo, useState } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { usePeople, useProjectMap } from "@/lib/api";
import { errorMessage } from "@/lib/supabase";
import type { Variation } from "@/lib/types";
import { useVoAmounts } from "@/lib/voAmounts";
import { isNorthcroft, lastSent, qsStage, sortVos, voStatusText, type QsStage } from "@/lib/volog";
import { useVariations } from "@/pages/project/api";
import { amountText, shortAmount, shortSubject } from "./figures";
import { Icon, Mark } from "./icons";
import { shortDay } from "./target";
import { PaceChip, byWords } from "./targets";
import { Card, List, Page, Row, Seg, Waiting } from "./ui";
import { eiPath, useDriveFolders } from "./useEi";
import { refOf, useTargets, type Target } from "./useTargets";
import { count } from "./words";

type Sort = "date" | "amount" | "project" | "stage";
const SORTS: { value: Sort; label: string }[] = [
  { value: "date", label: "Date" },
  { value: "amount", label: "Amount" },
  { value: "project", label: "Project" },
  { value: "stage", label: "Stage" },
];
export const STAGE: Record<QsStage, { label: string; colour: string }> = {
  in_progress: { label: "Being prepared", colour: "var(--nx-wait)" },
  completed: { label: "To submit", colour: "var(--nx-task)" },
  submitted: { label: "Submitted", colour: "var(--nx-good)" },
  to_start: { label: "To start", colour: "var(--nx-slate)" },
  closed_out: { label: "Closed out", colour: "var(--nx-off)" },
};
const ORDER: QsStage[] = ["to_start", "in_progress", "completed", "submitted", "closed_out"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

interface Line {
  id: string;
  vo: Variation;
  subject: string;
  t: Target | null;
  stage: QsStage;
  /** What it's worth: submitted, or the estimate. Null when nobody has put a figure on it. */
  amount: number | null;
  sent: string | null;
}

export default function Vos() {
  const { search } = useLocation();
  const p = new URLSearchParams(search);
  // Links from before: one EI opens its page; a view or a filter opens the full log.
  if (p.get("vo") && !p.has("view")) return <Navigate to={eiPath(p.get("vo")!)} replace />;
  if (search) return <Navigate to={`/vo-log/full${search}`} replace />;
  return <Front />;
}

const kept = "nx-vo-sort";
/** The stage picked, kept while an EI is open so coming back shows the same list. */
let lastStage: QsStage | null = null;
function Front() {
  const projects = useProjectMap();
  const log = useVariations();
  const money = useVoAmounts();
  const targets = useTargets();
  useDriveFolders();
  const [sort, setSort] = useState<Sort>(() => (SORTS.some((x) => x.value === localStorage.getItem(kept)) ? (localStorage.getItem(kept) as Sort) : "date"));
  const [stage, setStage] = useState<QsStage | null>(lastStage);
  const lines = useMemo<Line[]>(() => {
    const worth = new Map(money.groups.flatMap((g) => g.rows).filter((r) => r.vo).map((r) => [r.vo!.id, r]));
    const goal = new Map(targets.list.map((t) => [t.id, t]));
    return sortVos((log.data ?? []).filter(isNorthcroft), projects).map((vo) => {
      const w = worth.get(vo.id);
      const t = goal.get(vo.id) ?? null;
      return { id: vo.id, vo, subject: t?.subject ?? shortSubject(vo.title), t, stage: qsStage(vo), amount: w ? w.submitted ?? w.estimated : vo.submitted_value ?? null, sent: lastSent(vo) };
    });
  }, [log.data, money.groups, targets.list, projects]);
  const stages = ORDER.map((k) => ({ k, n: lines.filter((l) => l.stage === k).length })).filter((x) => x.n);
  const shown = stage ? lines.filter((l) => l.stage === stage) : lines;
  const groups = useMemo(() => groupBy(shown, sort, (id) => projects.get(id)?.name ?? "Other"), [shown, sort, projects]);
  const total = shown.reduce((n, l) => n + (l.amount ?? 0), 0);
  const pick = (v: Sort) => {
    setSort(v);
    localStorage.setItem(kept, v);
  };
  const error = log.error ?? money.error ?? targets.error;
  return (
    <Page title="VOs" sub="Northcroft's EIs and VOs">
      {log.isLoading || targets.loading || money.loading ? (
        <Card><Waiting rows={4} /></Card>
      ) : error ? (
        <Card><p className="nx-err" role="alert">{errorMessage(error)}</p></Card>
      ) : !lines.length ? (
        <Card><p>No EIs or VOs in the log yet.</p></Card>
      ) : (
        <>
          <div className="nx-vo-top">
            <Card label="Where they stand">
              <div className="nx-duo2">
                <div>
                  <div className="nx-big">{shown.length}</div>
                  <p>{stage ? STAGE[stage].label.toLowerCase() : "in the log"}</p>
                </div>
                <div>
                  <div className="nx-big m">{shortAmount(total)}</div>
                  <p>riyals for {shown.length === 1 ? "this one" : `these ${shown.length}`}{stage === "submitted" ? "" : ", with estimates"}</p>
                </div>
              </div>
              <div className="nx-split" aria-hidden>
                {stages.map((x) => <i key={x.k} style={{ ["--n" as string]: x.n, ["--c" as string]: STAGE[x.k].colour, opacity: stage && stage !== x.k ? 0.3 : 1 }} />)}
              </div>
              <div className="nx-picks" role="group" aria-label="Show one stage">
                {stages.map((x) => (
                  <button key={x.k} type="button" aria-pressed={stage === x.k} onClick={() => setStage((lastStage = stage === x.k ? null : x.k))}>
                    <i style={{ ["--c" as string]: STAGE[x.k].colour }} />
                    {STAGE[x.k].label} <b className="nx-n">{x.n}</b>
                  </button>
                ))}
              </div>
              <div className="nx-btns">
                <Link className="nx-btn quiet grow" to="/vo-log/full?view=register"><Icon n="table" />Full log</Link>
                <Link className="nx-btn quiet grow" to="/vo-amounts"><Icon n="coins" />Amounts</Link>
              </div>
            </Card>
          </div>
          <div className="nx-bar2 one">
            <Seg<Sort> label="Sort by" value={sort} options={SORTS} onChange={pick} />
          </div>
          <div className="nx-cols two">
            {groups.map((g) => (
              <Card key={g.key} label={g.title}>
                <div className="nx-hd">
                  <h2 className={g.bad ? "nx-bad" : undefined}>{g.title}</h2>
                  <span className="side nx-n">{count(g.list.length, "EI")}{g.sum ? `, ${shortAmount(g.sum)}` : ""}</span>
                </div>
                <List>
                  {g.list.map((l) => <VoRow key={l.id} l={l} project={sort === "project" ? undefined : projects.get(l.vo.project_id)} showStage={sort !== "stage"} />)}
                </List>
              </Card>
            ))}
          </div>
        </>
      )}
    </Page>
  );
}

function VoRow({ l, project, showStage }: { l: Line; project?: { name: string; color: string }; showStage: boolean }) {
  const people = usePeople();
  const names = (l.t?.people ?? l.vo.owners ?? []).map((id) => people.get(id)?.short_name).filter(Boolean).join(", ");
  const sent = l.stage === "submitted";
  const when = l.t && l.t.kind !== "free" ? byWords(l.t).replace(/^./, (c) => c.toUpperCase()) : sent ? (l.sent ? `Sent ${shortDay(l.sent)}` : "Sent") : "No date yet";
  const chip = l.t && !["ontrack", "fresh", "ahead", "undated"].includes(l.t.pace.state);
  return (
    <Row
      lead={project && <Mark name={project.name} colour={project.color} small />}
      title={<>{refOf(l.vo)} <span className="nx-thin">{l.subject}</span></>}
      to={eiPath(l.id)}
      under={
        <>
          <span className="nx-foot">
            <span className={l.t?.late ? "nx-bad" : undefined}>{when}{l.t?.kind === "work" && `, ${l.t.progress}%`}</span>
            <b className="nx-n nx-amt">{l.amount == null ? "No amount" : amountText(l.amount)}</b>
          </span>
          {(names || sent) && <small>{sent && showStage ? voStatusText(l.vo).replace(/^Submitted, w/, "W") : names}</small>}
          {chip && l.t && <span className="nx-chips"><PaceChip t={l.t} /></span>}
        </>
      }
    />
  );
}

interface Group {
  key: string;
  title: string;
  bad?: boolean;
  list: Line[];
  sum: number;
}
function groupBy(lines: Line[], sort: Sort, projectName: (id: string) => string): Group[] {
  const due = (l: Line) => l.t?.due ?? null;
  const num = (l: Line) => refOf(l.vo);
  const make = (key: string, title: string, list: Line[], bad?: boolean): Group => ({ key, title, bad, list, sum: list.reduce((n, l) => n + (l.amount ?? 0), 0) });
  const into = (key: (l: Line) => string) => {
    const m = new Map<string, Line[]>();
    for (const l of lines) m.set(key(l), [...(m.get(key(l)) ?? []), l]);
    return m;
  };
  if (sort === "amount") {
    // The biggest first, omissions by their size too; the ones without a figure at the end.
    const list = [...lines].sort((a, b) => Math.abs(b.amount ?? 0) - Math.abs(a.amount ?? 0) || num(a).localeCompare(num(b), undefined, { numeric: true }));
    const some = list.filter((l) => l.amount != null);
    const none = list.filter((l) => l.amount == null);
    return [make("amount", "Largest first", some), ...(none.length ? [make("none", "No amount yet", none)] : [])].filter((g) => g.list.length);
  }
  const dated = [...lines].sort((a, b) => (due(a) ?? "9999").localeCompare(due(b) ?? "9999") || num(a).localeCompare(num(b), undefined, { numeric: true }));
  const inOrder = (list: Line[]) => dated.filter((l) => list.includes(l));
  if (sort === "project") return [...into((l) => projectName(l.vo.project_id))].sort((a, b) => a[0].localeCompare(b[0])).map(([k, l]) => make(k, k, inOrder(l)));
  if (sort === "stage") {
    const m = into((l) => l.stage);
    return ORDER.filter((k) => m.has(k)).map((k) => make(k, STAGE[k].label, inOrder(m.get(k)!)));
  }
  const m = into((l) => (l.t?.late ? "0" : due(l) ? due(l)!.slice(0, 7) : l.stage === "submitted" ? "sent" : "none"));
  return [...m]
    .sort((a, b) => rank(a[0]).localeCompare(rank(b[0])))
    .map(([k, l]) =>
      k === "0" ? make(k, "Late", inOrder(l), true)
        : k === "none" ? make(k, "No date yet", inOrder(l))
          : k === "sent" ? make(k, "Submitted", [...l].sort((a, b) => (b.sent ?? "").localeCompare(a.sent ?? "")))
            : make(k, `${MONTHS[+k.slice(5, 7) - 1]} ${k.slice(0, 4)}`, inOrder(l)),
    );
}
const rank = (k: string) => (k === "0" ? "0" : k === "none" ? "0z" : k === "sent" ? "9999" : k);
