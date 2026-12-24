// The VO log: the team's EI & VO tracker in the app, laid out like its sheets.
//
//   Summary        Northcroft QS progress (submitted, completed, in progress, to start), then the
//                  package, status and prepared-by totals; tap a line to see those entries
//   Register       every entry with the tracker's column groups (instruction details, time bar,
//                  Salam submissions, ECJV review, valuation and status), by package
//   ECJV replies   what ECJV answered to each submission, in full
//   Explanations   what each variation with Northcroft QS covers
//
// Filters (package, status, with Northcroft, search) are kept in the address, so a view can be
// shared or come back to. Opening an entry shows the same form as a project's Variations tab.
// Managers and seniors can download it as the tracker Excel and update it from one.
import "@/styles/tasks.css";
import "@/styles/volog.css";
import "@/styles/submissions.css";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { BellRing, CircleAlert, CircleCheck, Coins, FileDown, FileDiff, FileUp, Paperclip, Search, X } from "lucide-react";
import clsx from "clsx";
import { useInvalidate, usePeople, useProjectMap } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { usePhone } from "@/lib/useMedia";
import { useNewApp } from "@/next/flag";
import { plural } from "@/lib/format";
import { nameList } from "@/lib/people";
import type { ViewState } from "@/lib/savedViews";
import { errorMessage, supabase } from "@/lib/supabase";
import { fmtDate, timeAgo } from "@/lib/time";
import type { Profile, Project, Variation, VoSubmission } from "@/lib/types";
import {
  FOLLOW_UP,
  FOLLOW_UP_ORDER,
  VO_BUCKET,
  VO_BUCKETS,
  daysLate,
  isNorthcroft,
  keyDate,
  sortPackages,
  sortVos,
  totalsOf,
  useVoFileCounts,
  voBucket,
  voChecks,
  voFollowUps,
  voMatches,
  voRef,
  voRounds,
  voSummary,
  type FollowUp,
  type Totals,
  type VoBucket,
} from "@/lib/volog";
import { buildVoLogWorkbook, hasExplanation, hasReply, saveBlob, voLogFileName } from "@/lib/vologExcel";
import { PageHead } from "@/components/PageHead";
import { VoStatusPill } from "@/components/VoStatus";
import { SavedViews, useRememberView } from "@/components/SavedViews";
import { AvatarStack, CountUp, Empty, Loading, Pill, Segmented, useToast } from "@/components/ui";
import { VoSheet } from "./project/Variations";
import { useVariations } from "./project/api";
import { VoImportSheet } from "./volog/ImportSheet";

type View = "summary" | "action" | "register" | "replies" | "explain";
const VIEWS: View[] = ["summary", "action", "register", "replies", "explain"];
const VIEW_LABEL: Record<View, string> = { summary: "Summary", action: "Needs action", register: "Register", replies: "ECJV replies", explain: "Explanations" };

const day = (iso: string | null | undefined) => (iso ? fmtDate(iso, { day: "numeric", month: "short", year: "2-digit" }) : "");
const money2 = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 });
/** An amount to two places; nothing for none, and an omission in brackets like the tracker. */
function Money({ n, zero }: { n: number | null | undefined; zero?: boolean }) {
  if (n == null || (n === 0 && !zero)) return <span className="faint">–</span>;
  return <span className={clsx("vl-money", n < 0 && "neg")}>{n < 0 ? `(${money2.format(-n)})` : money2.format(n)}</span>;
}
const sentCell = (r: VoSubmission | null) => (r ? day(r.sent) || r.sent_note || "" : "");
const replyCell = (r: VoSubmission | null) => (r ? day(r.response_on) || r.response_on_note || "" : "");

export default function VoLogPage() {
  const { canAssign } = useAuth();
  const newApp = useNewApp();
  const toast = useToast();
  const projects = useProjectMap();
  const { data: all = [], isLoading } = useVariations();
  const counts = useVoFileCounts();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [importing, setImporting] = useState(false);

  const view = (VIEWS.includes(params.get("view") as View) ? params.get("view") : "summary") as View;
  const pkg = params.get("p") ?? "";
  const status = (VO_BUCKETS.includes(params.get("s") as VoBucket) ? params.get("s") : "") as VoBucket | "";
  const mine = params.get("nq") === "1";
  const q = params.get("q") ?? "";
  const voParam = params.get("vo");

  const patch = (next: Record<string, string | null>, replace = true) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) {
      if (v) p.set(k, v);
      else p.delete(k);
    }
    setParams(p, { replace });
  };

  const vos = useMemo(() => sortVos(all, projects), [all, projects]);
  const open = voParam ? vos.find((v) => v.id === voParam) ?? null : null;
  const packages = useMemo(() => {
    const ids = new Set(vos.map((v) => v.project_id));
    return sortPackages(projects.list.filter((p) => ids.has(p.id)));
  }, [vos, projects.list]);

  // Package, "with Northcroft" and search narrow everything; the status narrows the lists.
  const scoped = useMemo(
    () => vos.filter((v) => (!pkg || v.project_id === pkg) && (!mine || isNorthcroft(v)) && voMatches(v, projects.get(v.project_id), q)),
    [vos, pkg, mine, q, projects],
  );
  const shown = useMemo(() => (status ? scoped.filter((v) => voBucket(v) === status) : scoped), [scoped, status]);
  const summary = useMemo(() => voSummary(scoped, projects), [scoped, projects]);
  const checks = useMemo(() => shown.flatMap((v) => voChecks(v).map((text) => ({ v, text }))), [shown]);
  const filtered = !!(pkg || status || mine || q);
  // What needs someone: within the package, "with Northcroft" and search filters (not the status one).
  const followUps = useMemo(() => voFollowUps(scoped), [scoped]);
  const needAction = useMemo(() => new Set(followUps.map((f) => f.v.id)).size, [followUps]);

  // Saved views, and coming back to the filters you left (search text isn't restored).
  const viewState: ViewState = { view: view === "summary" ? "" : view, p: pkg, s: status, nq: mine ? "1" : "", q };
  const applyView = (state: ViewState) => setParams(new URLSearchParams(Object.entries(state).filter(([, v]) => v)), { replace: true });
  useRememberView("vo-log", { view: viewState.view, p: pkg, s: status, nq: viewState.nq }, ["view", "p", "s", "nq", "q", "vo"].some((k) => params.has(k)), applyView);
  const viewName = [packages.find((x) => x.id === pkg)?.name, status ? VO_BUCKET[status].label : null, mine ? "Northcroft QS" : null, q ? `"${q}"` : null, view !== "summary" ? VIEW_LABEL[view] : null]
    .filter(Boolean)
    .join(", ");

  // In the new app an EI has its own page, with this entry one tap further.
  const openVo = (v: Variation) => (newApp ? navigate(`/ei/${v.id}`) : patch({ vo: v.id }, false));
  // Opened from the EI's page: closing goes back there.
  const left = useRef(false);
  const closeVo = () => {
    if (left.current) return;
    if (params.get("from") !== "ei" || !((window.history.state as { idx?: number } | null)?.idx ?? 0)) return patch({ vo: null, from: null });
    left.current = true;
    navigate(-1);
  };
  // A link to a VO that has gone (deleted) just shows the log.
  useEffect(() => {
    if (voParam && !isLoading && vos.length && !open) closeVo();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voParam, isLoading, vos.length, open]);

  async function download() {
    setBusy(true);
    try {
      const blob = await buildVoLogWorkbook(shown, projects.byId);
      saveBlob(blob, voLogFileName());
      toast(`Tracker downloaded, ${plural(shown.length, "entry", "entries")}`);
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setBusy(false);
    }
  }

  const files = (v: Variation) => counts.data?.get(v.id) ?? 0;
  const pkgName = (v: Variation) => projects.get(v.project_id)?.name ?? "";
  const rowProps = (v: Variation) => ({
    className: "clickable",
    onClick: () => openVo(v),
    tabIndex: 0,
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === "Enter") openVo(v);
    },
  });

  return (
    <div className="page vlog-page">
      <PageHead
        title="VO log"
        help="Engineering instructions and variation orders for the KSKD fit-out packages, laid out like the team's tracker."
        actions={
          <>
            {newApp && (
              <Link className="btn" to="/vo-amounts">
                <Coins /> Amounts by package
              </Link>
            )}
            {canAssign && (
              <button className="btn" type="button" onClick={() => setImporting(true)}>
                <FileUp /> Update from Excel
              </button>
            )}
            <button className="btn primary" type="button" onClick={download} disabled={busy || !shown.length}>
              <FileDown /> {busy ? "Preparing..." : "Download Excel"}
            </button>
          </>
        }
      />

      <div className="vl-strip glass" role="group" aria-label="The log at a glance">
        <button type="button" onClick={() => patch({ view: "register", s: null })}>
          <b><CountUp value={scoped.length} /></b>
          <span>{plural(scoped.length, "entry", "entries").replace(/^\d+ /, "")}{filtered && scoped.length !== vos.length ? ` of ${vos.length}` : ""}</span>
        </button>
        <button type="button" onClick={() => patch({ view: "summary" })}>
          <b>{compact.format(summary.all.net)}</b>
          <span>Net in this log, SAR</span>
        </button>
        <button type="button" className={clsx(mine && "on")} onClick={() => patch({ nq: mine ? null : "1" })} aria-pressed={mine}>
          <b><CountUp value={vos.filter((v) => (!pkg || v.project_id === pkg) && isNorthcroft(v)).length} /></b>
          <span>With Northcroft QS</span>
        </button>
        <button type="button" className={clsx(status === "open" && "on")} onClick={() => patch({ view: "register", s: status === "open" ? null : "open" })} aria-pressed={status === "open"}>
          <b className="warn"><CountUp value={scoped.filter((v) => voBucket(v) === "open").length} /></b>
          <span>Open</span>
        </button>
      </div>

      <div className="vl-bar">
        <Segmented<View>
          value={view}
          onChange={(v) => patch({ view: v === "summary" ? null : v }, false)}
          options={[
            { value: "summary", label: "Summary" },
            { value: "action", label: "Needs action", count: needAction },
            { value: "register", label: "Register", count: shown.length },
            { value: "replies", label: "ECJV replies", count: shown.filter(hasReply).length },
            { value: "explain", label: "Explanations", count: shown.filter((v) => hasExplanation(v) || isNorthcroft(v)).length },
          ]}
        />
        <label className="vlog-search">
          <Search aria-hidden />
          <input className="input" type="search" value={q} onChange={(e) => patch({ q: e.target.value || null })} placeholder="Search reference, subject, scope, remarks or replies" aria-label="Search the VO log" />
          {q && (
            <button type="button" className="icon-btn small plain" onClick={() => patch({ q: null })} aria-label="Clear the search">
              <X />
            </button>
          )}
        </label>
      </div>

      <div className="vl-filters">
        <div className="vl-chips" role="group" aria-label="Package">
          <button type="button" className={clsx("vl-chip", !pkg && "on")} aria-pressed={!pkg} onClick={() => patch({ p: null })}>
            All packages
          </button>
          {packages.map((p) => (
            <button key={p.id} type="button" className={clsx("vl-chip", pkg === p.id && "on")} aria-pressed={pkg === p.id} onClick={() => patch({ p: pkg === p.id ? null : p.id })}>
              <i style={{ background: p.color ?? "var(--text-3)" }} />
              {p.name}
              <em>{vos.filter((v) => v.project_id === p.id).length}</em>
            </button>
          ))}
        </div>
        <select className="select vl-status" value={status} onChange={(e) => patch({ s: e.target.value || null })} aria-label="Status">
          <option value="">All statuses</option>
          {VO_BUCKETS.map((b) => (
            <option key={b} value={b}>
              {VO_BUCKET[b].long} ({scoped.filter((v) => voBucket(v) === b).length})
            </option>
          ))}
        </select>
        {filtered && (
          <button type="button" className="btn small plain" onClick={() => patch({ p: null, s: null, nq: null, q: null })}>
            Clear filters
          </button>
        )}
      </div>
      <SavedViews screen="vo-log" state={viewState} suggest={viewName} canSave={filtered} onApply={applyView} />

      {checks.length > 0 && view !== "summary" && view !== "action" && (
        <details className="vl-checks">
          <summary>
            <CircleAlert aria-hidden />
            <b>{plural(checks.length, "date")} to check</b>
            <span>Show</span>
          </summary>
          {checks.map((c, i) => (
            <button key={i} type="button" onClick={() => openVo(c.v)}>
              {pkgName(c.v)} {voRef(c.v)}: {c.text}.
            </button>
          ))}
        </details>
      )}

      {isLoading ? (
        <Loading rows={6} />
      ) : vos.length === 0 ? (
        <div className="glass">
          <Empty icon={<FileDiff />} title="The VO log is empty">
            {canAssign ? "Use Update from Excel to load the tracker, or add VOs in a project's Variations tab." : "VOs added in a project's Variations tab show here."}
          </Empty>
        </div>
      ) : view === "summary" ? (
        <SummaryView summary={summary} projects={projects} onOpen={openVo} onStatus={(b) => patch({ view: "register", s: b }, false)} onPackage={(id) => patch({ view: "register", p: id }, false)} onMine={() => patch({ view: "register", nq: "1" }, false)} />
      ) : view === "action" ? (
        <FollowUps items={followUps} pkgName={pkgName} onOpen={openVo} canRemind={canAssign} filtered={!!(pkg || mine || q)} />
      ) : shown.length === 0 ? (
        <div className="glass">
          <Empty icon={<FileDiff />} title="Nothing matches">Try another package or status, or clear the filters.</Empty>
        </div>
      ) : view === "register" ? (
        <Register vos={shown} packages={packages.filter((p) => shown.some((v) => v.project_id === p.id))} files={files} rowProps={rowProps} onOpen={openVo} />
      ) : view === "replies" ? (
        <Replies vos={shown.filter(hasReply)} pkgName={pkgName} onOpen={openVo} />
      ) : (
        <Explanations vos={shown.filter((v) => hasExplanation(v) || isNorthcroft(v))} pkgName={pkgName} rowProps={rowProps} />
      )}

      {open && projects.get(open.project_id) && (
        <VoSheet open onClose={closeVo} project={projects.get(open.project_id)!} vo={open} suggestedNumber={open.vo_number} canDelete={canAssign} />
      )}
      {canAssign && <VoImportSheet open={importing} onClose={() => setImporting(false)} projects={projects.list} existing={all} />}
    </div>
  );
}

/* ------------------------------------------------------------------ Needs action */

function FollowUps({ items, pkgName, onOpen, canRemind, filtered }: { items: FollowUp[]; pkgName: (v: Variation) => string; onOpen: (v: Variation) => void; canRemind: boolean; filtered: boolean }) {
  const people = usePeople();
  const toast = useToast();
  const invalidate = useInvalidate();
  const [busy, setBusy] = useState<string | null>(null);

  async function remind(f: FollowUp) {
    setBusy(f.v.id + f.kind);
    try {
      const { data, error } = await supabase.rpc("nudge_variation", { p_id: f.v.id, p_note: `${FOLLOW_UP[f.kind].label}: ${f.text}${f.also ? `, ${f.also}` : ""}.` });
      if (error) throw error;
      const names = (f.v.owners ?? []).map((id) => people.get(id)?.short_name).filter(Boolean) as string[];
      toast(Number(data) > 0 ? `Reminder sent to ${nameList(names)}` : "No one else to remind: you are the only owner", Number(data) > 0 ? "success" : "info");
      invalidate("variations");
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setBusy(null);
    }
  }

  if (!items.length) {
    return (
      <div className="glass">
        <Empty icon={<CircleCheck />} title="Nothing needs action">
          {filtered ? "Nothing in this selection is past a date, waiting on a reply or ready to send." : "Nothing is past a date, waiting on a reply or ready to send."}
        </Empty>
      </div>
    );
  }
  return (
    <div className="vl-action">
      {FOLLOW_UP_ORDER.map((kind) => {
        const list = items.filter((f) => f.kind === kind);
        if (!list.length) return null;
        return (
          <section key={kind} className="glass vl-card vl-fu">
            <header>
              <h2>
                <i className={`vl-fu-dot tone-${FOLLOW_UP[kind].tone}`} aria-hidden />
                {FOLLOW_UP[kind].label} <em>{list.length}</em>
              </h2>
              <span className="vl-fu-hint">{FOLLOW_UP[kind].hint}</span>
            </header>
            {list.map((f) => {
              const owners = (f.v.owners ?? []).map((id) => people.get(id)).filter(Boolean) as Profile[];
              return (
                <div key={f.v.id} className="vl-fu-row">
                  <button type="button" className="vl-fu-main" onClick={() => onOpen(f.v)}>
                    <span className="vl-fu-top">
                      <b>{voRef(f.v)}</b>
                      <span className="vl-fu-title">{f.v.title}</span>
                    </span>
                    <span className="vl-fu-meta">
                      <span>{pkgName(f.v)}</span>
                      <VoStatusPill v={f.v} />
                      <span className={clsx("vl-fu-why", kind === "overdue" && "late")}>
                        {f.text}
                        {f.since && kind !== "waiting" ? ` (${day(f.since)})` : ""}
                        {f.also ? `, ${f.also}` : ""}
                      </span>
                    </span>
                  </button>
                  <span className="vl-fu-side">
                    {owners.length > 0 ? <AvatarStack people={owners} size={24} max={3} /> : <span className="vl-fu-none">No owner</span>}
                    {canRemind && kind !== "check" &&
                      (owners.length > 0 ? (
                        <button type="button" className="btn small" onClick={() => remind(f)} disabled={busy === f.v.id + f.kind} title={f.v.nudged_at ? `Last reminder ${timeAgo(f.v.nudged_at)}` : undefined}>
                          <BellRing /> {busy === f.v.id + f.kind ? "Sending..." : "Remind"}
                        </button>
                      ) : (
                        <button type="button" className="btn small plain" onClick={() => onOpen(f.v)}>
                          Add owner
                        </button>
                      ))}
                  </span>
                </div>
              );
            })}
          </section>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ Summary */

function TotalsCells({ t, zero }: { t: Totals; zero?: boolean }) {
  return (
    <>
      <td className="r num">{t.items}</td>
      <td className="r"><Money n={t.addition} /></td>
      <td className="r"><Money n={t.omission} /></td>
      <td className="r bold"><Money n={t.net} zero={zero} /></td>
    </>
  );
}

function SummaryView({
  summary,
  projects,
  onOpen,
  onStatus,
  onPackage,
  onMine,
}: {
  summary: ReturnType<typeof voSummary>;
  projects: { get: (id: string) => Project | undefined };
  onOpen: (v: Variation) => void;
  onStatus: (b: VoBucket) => void;
  onPackage: (id: string) => void;
  onMine: () => void;
}) {
  const phone = usePhone();
  const press = (fn: () => void) => ({
    className: "clickable",
    onClick: fn,
    tabIndex: 0,
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === "Enter") fn();
    },
  });
  return (
    <div className="vl-summary">
      <section className="glass vl-card">
        <header>
          <h2>Northcroft QS progress</h2>
          <button type="button" className="link" onClick={onMine}>
            See all {summary.qsTotals.items}
          </button>
        </header>
        {phone ? (
          <div className="vl-qs-list">
            {summary.qs.map((g) => (
              <Fragment key={g.key}>
                <div className="vl-qs-group">
                  <span>
                    {g.label} <em>{g.rows.length}</em>
                  </span>
                  <Money n={g.totals.net} zero />
                </div>
                {g.rows.length === 0 && <div className="vl-qs-none faint">None</div>}
                {g.rows.map((v) => (
                  <button key={v.id} type="button" className="vl-qs-item" onClick={() => onOpen(v)}>
                    <span className="vl-qs-top">
                      <b>{voRef(v)}</b>
                      <Money n={v.submitted_value} />
                    </span>
                    <span className="vl-qs-desc">{v.scope_changes || v.title}</span>
                    <span className="vl-qs-meta">
                      <VoStatusPill v={v} />
                      <span>{projects.get(v.project_id)?.name}</span>
                      {keyDate(v) && <span>{day(keyDate(v))}</span>}
                    </span>
                  </button>
                ))}
              </Fragment>
            ))}
            <div className="vl-qs-group total">
              <span>Total, Northcroft QS ({summary.qsTotals.items})</span>
              <Money n={summary.qsTotals.net} zero />
            </div>
          </div>
        ) : (
        <div className="vl-scroll">
          <table className="table vl-sum vl-qs">
            <thead>
              <tr>
                <th>Ref.</th>
                <th>Description</th>
                <th>Package</th>
                <th>Status</th>
                <th>Key date</th>
                <th className="r">Addition</th>
                <th className="r">Omission</th>
                <th className="r">Net amount</th>
              </tr>
            </thead>
            <tbody>
              {summary.qs.map((g) => (
                <Fragment key={g.key}>
                  <tr className="vl-group">
                    <td colSpan={5}>
                      {g.label} <em>{g.rows.length}</em>
                    </td>
                    <td className="r"><Money n={g.totals.addition} /></td>
                    <td className="r"><Money n={g.totals.omission} /></td>
                    <td className="r"><Money n={g.totals.net} zero /></td>
                  </tr>
                  {g.rows.length === 0 && (
                    <tr>
                      <td colSpan={8} className="faint">None</td>
                    </tr>
                  )}
                  {g.rows.map((v) => (
                    <tr key={v.id} {...press(() => onOpen(v))}>
                      <td className="nowrap bold">{voRef(v)}</td>
                      <td className="vl-desc">{v.scope_changes || v.title}</td>
                      <td className="nowrap">{projects.get(v.project_id)?.name}</td>
                      <td><VoStatusPill v={v} /></td>
                      <td className="nowrap">{day(keyDate(v)) || <span className="faint">–</span>}</td>
                      <td className="r"><Money n={(v.submitted_value ?? 0) > 0 ? v.submitted_value : null} /></td>
                      <td className="r"><Money n={(v.submitted_value ?? 0) < 0 ? v.submitted_value : null} /></td>
                      <td className="r bold"><Money n={v.submitted_value} /></td>
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={5}>Total, Northcroft QS ({summary.qsTotals.items})</td>
                <td className="r"><Money n={summary.qsTotals.addition} /></td>
                <td className="r"><Money n={summary.qsTotals.omission} /></td>
                <td className="r"><Money n={summary.qsTotals.net} zero /></td>
              </tr>
            </tfoot>
          </table>
        </div>
        )}
      </section>

      <div className="vl-three">
        <section className="glass vl-card">
          <header><h2>Packages</h2></header>
          <div className="vl-scroll">
            <table className="table vl-sum">
              <thead>
                <tr><th>Package</th><th className="r">Items</th><th className="r">Addition</th><th className="r">Omission</th><th className="r">Net amount</th></tr>
              </thead>
              <tbody>
                {summary.packages.map((p) => (
                  <tr key={p.project.id} {...press(() => onPackage(p.project.id))}>
                    <td><span className="vlog-dot" style={{ background: p.project.color ?? "var(--text-3)" }} />{p.title}</td>
                    <TotalsCells t={p.totals} />
                  </tr>
                ))}
              </tbody>
              <tfoot><tr><td>All packages</td><TotalsCells t={summary.all} zero /></tr></tfoot>
            </table>
          </div>
        </section>
        <section className="glass vl-card">
          <header><h2>Status</h2></header>
          <div className="vl-scroll">
            <table className="table vl-sum">
              <thead>
                <tr><th>Status</th><th className="r">Items</th><th className="r">Addition</th><th className="r">Omission</th><th className="r">Net amount</th></tr>
              </thead>
              <tbody>
                {summary.statuses.map((s) => (
                  <tr key={s.bucket} {...press(() => onStatus(s.bucket))}>
                    <td><Pill tone={VO_BUCKET[s.bucket].tone}>{VO_BUCKET[s.bucket].label}</Pill> <span className="vl-long">{VO_BUCKET[s.bucket].long.split(" – ")[1] ?? ""}</span></td>
                    <TotalsCells t={s.totals} />
                  </tr>
                ))}
              </tbody>
              <tfoot><tr><td>All statuses</td><TotalsCells t={summary.all} zero /></tr></tfoot>
            </table>
          </div>
        </section>
        <section className="glass vl-card">
          <header><h2>Prepared by</h2></header>
          <div className="vl-scroll">
            <table className="table vl-sum">
              <thead>
                <tr><th>Who</th><th className="r">Items</th><th className="r">Addition</th><th className="r">Omission</th><th className="r">Net amount</th></tr>
              </thead>
              <tbody>
                {summary.preparedBy.map((p) => (
                  <tr key={p.label}>
                    <td>{p.label}</td>
                    <TotalsCells t={p.totals} />
                  </tr>
                ))}
              </tbody>
              <tfoot><tr><td>Total</td><TotalsCells t={summary.all} zero /></tr></tfoot>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ Register */

type RowProps = (v: Variation) => { className: string; onClick: () => void; tabIndex: number; onKeyDown: (e: React.KeyboardEvent) => void };

function Register({ vos, packages, files, rowProps, onOpen }: { vos: Variation[]; packages: Project[]; files: (v: Variation) => number; rowProps: RowProps; onOpen: (v: Variation) => void }) {
  const received = vos.some((v) => v.received_date);
  const email = vos.some((v) => v.email_record);
  const cols = 21 + (received ? 1 : 0) + (email ? 1 : 0);
  return (
    <>
      <div className="solid vlog-table">
        <div className="vlog-wrap">
          <table className="table vlog">
            <thead>
              <tr className="vl-bands">
                <th colSpan={2} className="b-details b-first">Instruction details</th>
                <th colSpan={3} className="b-details" aria-hidden />
                <th colSpan={received ? 3 : 2} className="b-time"><span>Time bar</span></th>
                <th colSpan={5} className="b-salam"><span>Salam submissions</span></th>
                <th colSpan={3} className="b-ecjv"><span>ECJV review</span></th>
                <th colSpan={5} className="b-value"><span>Valuation and status</span></th>
                {email && <th className="b-details">Email record</th>}
                <th className="b-details" aria-label="Files" />
              </tr>
              <tr>
                <th className="c-sr">Sr.</th>
                <th className="c-ref">Reference No.</th>
                <th>Subject / Description</th>
                <th>Scope</th>
                <th>Scope of work / changes</th>
                <th>EI date</th>
                {received && <th>Received</th>}
                <th>Due date (35 days)</th>
                <th>1st sub.</th>
                <th>2nd sub.</th>
                <th>3rd sub.</th>
                <th>Latest revised</th>
                <th className="r">Days late</th>
                <th>ECJV R1</th>
                <th>ECJV R2</th>
                <th>ECJV response (summary)</th>
                <th className="r">Amount</th>
                <th>Expected completion</th>
                <th>Status</th>
                <th>Prepared by</th>
                <th>QS remarks</th>
                {email && <th>Email record</th>}
                <th className="r">Files</th>
              </tr>
            </thead>
            {packages.map((p) => {
              const list = vos.filter((v) => v.project_id === p.id);
              const t = totalsOf(list);
              return (
                <tbody key={p.id}>
                  <tr className="vl-pkg">
                    <td colSpan={cols}>
                      <span className="vl-pkg-label">
                        <span className="vlog-dot" style={{ background: p.color ?? "var(--text-3)" }} />
                        {p.name} <em>{plural(list.length, "entry", "entries")}</em>
                      </span>
                    </td>
                  </tr>
                  {list.map((v) => {
                    const r = voRounds(v);
                    const late = daysLate(v);
                    const flagged = voChecks(v).length > 0;
                    return (
                      <tr key={v.id} {...rowProps(v)}>
                        <td className="c-sr num">{v.log_sr ?? ""}</td>
                        <td className="c-ref"><b className="vlog-ref">{voRef(v)}</b></td>
                        <td className="c-long"><div className="clamp-3" title={v.title}>{v.title}</div></td>
                        <td className="c-mid"><div className="clamp-3" title={v.scope ?? ""}>{v.scope}</div></td>
                        <td className="c-long"><div className="clamp-3" title={v.scope_changes ?? ""}>{v.scope_changes}</div></td>
                        <td className="nowrap">{day(v.instruction_date)}</td>
                        {received && <td className="nowrap">{day(v.received_date)}</td>}
                        <td className="nowrap">{day(v.contract_due)}</td>
                        <td className={clsx("nowrap", flagged && "vl-flag")}>{sentCell(r.first)}</td>
                        <td className={clsx("nowrap", flagged && "vl-flag")}>{sentCell(r.second)}</td>
                        <td className="nowrap">{sentCell(r.third)}</td>
                        <td className="nowrap">{sentCell(r.latest)}</td>
                        <td className={clsx("r num", late != null && late > 0 && "vl-late")}>{late ?? ""}</td>
                        <td className={clsx("nowrap", flagged && "vl-flag")}>{replyCell(r.first)}</td>
                        <td className="nowrap">{replyCell(r.second)}</td>
                        <td className="c-long"><div className="clamp-3" title={v.ecjv_summary ?? ""}>{v.ecjv_summary}</div></td>
                        <td className="r nowrap bold"><Money n={v.submitted_value} /></td>
                        <td className="nowrap">{day(v.expected_completion)}</td>
                        <td><VoStatusPill v={v} /></td>
                        <td className="nowrap">{v.prepared_by}</td>
                        <td className="c-long"><div className="clamp-3 vl-remark" title={v.qs_remarks ?? ""}>{v.qs_remarks}</div></td>
                        {email && <td className="c-long"><div className="clamp-3" title={v.email_record ?? ""}>{v.email_record}</div></td>}
                        <td className="r nowrap">
                          {files(v) > 0 && (
                            <span className="vlog-files" title={plural(files(v), "file or link", "files and links")}>
                              <Paperclip size={13} /> {files(v)}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  <tr className="vl-total">
                    <td className="c-sr" />
                    <td className="c-ref">Total</td>
                    <td colSpan={10 + (received ? 1 : 0)}>{p.name}</td>
                    <td colSpan={3} />
                    <td className="r nowrap"><Money n={t.net} zero /></td>
                    <td colSpan={cols - 16 - (received ? 1 : 0)} />
                  </tr>
                </tbody>
              );
            })}
          </table>
        </div>
      </div>

      <div className="vlog-cards">
        {packages.map((p) => (
          <Fragment key={p.id}>
            <h2 className="vl-pkg-h">
              <span className="vlog-dot" style={{ background: p.color ?? "var(--text-3)" }} />
              {p.name}
            </h2>
            {vos
              .filter((v) => v.project_id === p.id)
              .map((v) => {
                const r = voRounds(v);
                const late = daysLate(v);
                const sent = [r.first, r.second, r.third, r.latest].filter((x): x is VoSubmission => !!x && !!(x.sent || x.sent_note));
                return (
                  <button key={v.id} type="button" className="vo-card vlog-card" onClick={() => onOpen(v)}>
                    <div className="row wrap" style={{ gap: 6 }}>
                      <b className="vlog-ref">{voRef(v)}</b>
                      <VoStatusPill v={v} />
                      <span className="spacer" />
                      {files(v) > 0 && (
                        <span className="vlog-files">
                          <Paperclip size={13} /> {files(v)}
                        </span>
                      )}
                    </div>
                    <div className="clamp-2" style={{ fontWeight: 550 }}>{v.title}</div>
                    {v.scope_changes && <div className="small muted clamp-2">{v.scope_changes}</div>}
                    <div className="faint tiny vl-meta">
                      {v.instruction_date && <span>EI {day(v.instruction_date)}</span>}
                      {v.contract_due && <span>Due {day(v.contract_due)}</span>}
                      {sent.length > 0 && <span>{plural(sent.length, "submission")}, last {sentCell(sent[sent.length - 1])}</span>}
                      {late != null && <span className="vl-late">{late} days late</span>}
                    </div>
                    <div className="vals">
                      <span>Amount<b><Money n={v.submitted_value} /></b></span>
                      <span>Expected<b>{day(v.expected_completion) || "–"}</b></span>
                      <span>Prepared by<b>{v.prepared_by || "–"}</b></span>
                    </div>
                    {v.qs_remarks && <div className="small clamp-2 vl-remark">{v.qs_remarks}</div>}
                    {voChecks(v).length > 0 && <div className="small vl-flag">Check {voChecks(v).length === 1 ? "a date" : "dates"}: {voChecks(v)[0]}</div>}
                  </button>
                );
              })}
          </Fragment>
        ))}
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ ECJV replies */

function Reply({ n, round }: { n: string; round: VoSubmission | null }) {
  const [more, setMore] = useState(false);
  if (!round || !(round.sent || round.sent_note || round.response || round.response_on || round.response_on_note)) return null;
  const long = (round.response ?? "").length > 420;
  return (
    <div className="vl-reply">
      <div className="vl-reply-head">
        <b>{n} submission</b>
        <span>{sentCell(round) || "no date"}</span>
        <i aria-hidden>→</i>
        <b>ECJV</b>
        <span className={clsx(round.response_on_note && !round.response_on && "vl-flag")}>{replyCell(round) || "no reply date"}</span>
      </div>
      {round.response ? (
        <>
          <p className={clsx("vl-reply-text", long && !more && "cut")}>{round.response}</p>
          {long && (
            <button
              type="button"
              className="link small"
              onClick={(e) => {
                e.stopPropagation();
                setMore(!more);
              }}
            >
              {more ? "Show less" : "Show the whole reply"}
            </button>
          )}
        </>
      ) : (
        <p className="faint small">No reply text recorded.</p>
      )}
    </div>
  );
}

function Replies({ vos, pkgName, onOpen }: { vos: Variation[]; pkgName: (v: Variation) => string; onOpen: (v: Variation) => void }) {
  if (!vos.length) {
    return (
      <div className="glass">
        <Empty icon={<FileDiff />} title="No ECJV replies here">Replies show once a submission has ECJV's response or response date.</Empty>
      </div>
    );
  }
  return (
    <div className="vl-replies">
      {vos.map((v) => {
        const r = voRounds(v);
        return (
          <article key={v.id} className="glass vl-card vl-corr">
            <header>
              <div className="grow">
                <div className="row wrap" style={{ gap: 8 }}>
                  <span className="faint small">{pkgName(v)}{v.log_sr ? ` · Sr. ${v.log_sr}` : ""}</span>
                  <b>{voRef(v)}</b>
                  <VoStatusPill v={v} />
                </div>
                <h3>{v.title}</h3>
                {v.ecjv_summary && <p className="vl-sumline">{v.ecjv_summary}</p>}
              </div>
              <button type="button" className="btn small" onClick={() => onOpen(v)} aria-label={`View ${voRef(v)}`}>
                View
              </button>
            </header>
            <div className="vl-reply-grid">
              <Reply n="1st" round={r.first} />
              <Reply n="2nd" round={r.second} />
            </div>
          </article>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ Explanations */

function Explanations({ vos, pkgName, rowProps }: { vos: Variation[]; pkgName: (v: Variation) => string; rowProps: RowProps }) {
  if (!vos.length) {
    return (
      <div className="glass">
        <Empty icon={<FileDiff />} title="No explanations here">Open a VO and fill in "What the variation covers" to add one.</Empty>
      </div>
    );
  }
  return (
    <section className="glass vl-card">
      <header>
        <h2>What each variation covers</h2>
        <span className="faint small">{plural(vos.length, "variation")}</span>
      </header>
      <div className="vl-scroll">
        <table className="table vl-sum vl-explain">
          <thead>
            <tr>
              <th className="r">Sr.</th>
              <th>Package</th>
              <th>Reference No.</th>
              <th>Description of the variation</th>
              <th>Type of change</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {vos.map((v, i) => (
              <tr key={v.id} {...rowProps(v)}>
                <td className="r num">{i + 1}</td>
                <td className="nowrap">{pkgName(v)}</td>
                <td className="nowrap bold">{voRef(v)}</td>
                <td className="vl-desc">{v.explanation || v.scope_changes || <span className="faint">Not written yet</span>}</td>
                <td className="nowrap">{v.change_type || <span className="faint">–</span>}</td>
                <td><VoStatusPill v={v} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
