import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useNewApp } from "@/next/flag";
import { FileClock, FileDiff, Plus, Trash2 } from "lucide-react";
import clsx from "clsx";
import { useInvalidate, usePeople } from "@/lib/api";
import { useProjectTeams } from "@/lib/projectTeam";
import { canEditSubmissions, sortSubmissions, useSubmissions } from "@/lib/submissions";
import { useAuth, useMe } from "@/lib/auth";
import { VO_STATUS, VO_STATUS_ORDER } from "@/lib/constants";
import { num, parseMoney, pct, plural, sar } from "@/lib/format";
import { errorMessage, supabase } from "@/lib/supabase";
import { dateOf, dueState, fmtDate, fmtDue, todayISO } from "@/lib/time";
import type { Priority, Project, Submission, Variation, VoStatus } from "@/lib/types";
import { SubmissionRow, SubmissionSheet } from "@/components/Submission";
import { Avatar, AvatarStack, Empty, Field, Loading, PeopleSelect, PriorityFlag, PriorityPicker, Segmented, Sheet, useConfirm, useToast, PersonName } from "@/components/ui";
import { VO_APPROVED, VO_PENDING, dueInline, nextVoNumber, useVariations, voTotals } from "./api";
import { ownersOf } from "@/lib/people";
import { VoLogFields, mergeRounds, voLogForm, voLogLine, voLogRow, type VoLogForm } from "./VoLog";
import { VoStatusPill } from "@/components/VoStatus";
import { sortVos, stageForStatus } from "@/lib/volog";

type Filter = "all" | "pending" | "approved" | "closed_out";
const INITIATORS = ["Client", "Engineer", "Contractor", "Consultant", "Other"];

/** Cumulative VOs as a share of the contract, against the 10% and 20% marks. */
export function VoMeter({ approved, pending, contract }: { approved: number; pending: number; contract: number | null }) {
  if (!contract) return <p className="muted small">Add a contract value to the project to see VOs as a percentage of the contract.</p>;
  const scale = Math.max(25, Math.ceil(((approved + pending) / contract) * 100 / 5) * 5 + 5);
  const aPct = (approved / contract) * 100;
  const pPct = (Math.max(0, pending) / contract) * 100;
  const total = aPct + pPct;
  const w = (v: number) => `${Math.max(0, Math.min(100, (v / scale) * 100))}%`;
  const over = total > 20 ? "var(--red)" : total > 10 ? "var(--orange)" : "var(--green)";
  return (
    <div>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
        <span className="small muted">VOs as % of contract value</span>
        <b className="num" style={{ color: over }}>{pct(total)}</b>
      </div>
      <div className="vo-meter">
        <div className="mark" style={{ left: w(10) }}>
          <span>10%</span>
        </div>
        <div className="mark" style={{ left: w(20) }}>
          <span>20%</span>
        </div>
        <div className="track">
          <i style={{ width: w(aPct), background: "var(--green)" }} />
          <i style={{ width: w(pPct), background: "var(--orange)", opacity: 0.75 }} />
        </div>
      </div>
      <div className="vo-legend">
        <span><i style={{ background: "var(--green)" }} />Approved {pct(aPct)}</span>
        <span><i style={{ background: "var(--orange)", opacity: 0.75 }} />Pending {pct(pPct)}</span>
        <span>The new procurement law lifts the cap on increases from 10% to 20% of the contract value.</span>
      </div>
    </div>
  );
}

export function Variations({ project }: { project: Project }) {
  const { canAssign } = useAuth();
  const people = usePeople();
  const { data: vos = [], isLoading } = useVariations(project.id);
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const nextApp = useNewApp();
  const [filter, setFilter] = useState<Filter>("all");
  const [editing, setEditing] = useState<Variation | null>(null);
  const [creating, setCreating] = useState(false);

  // Deep link: /projects/:id/variations?vo=<id>
  const voParam = params.get("vo");
  useEffect(() => {
    if (!voParam || !vos.length) return;
    const v = vos.find((x) => x.id === voParam);
    if (v && !nextApp) setEditing(v);
    if (v && nextApp) navigate(`/ei/${v.id}`, { replace: true });
  }, [voParam, vos, nextApp, navigate]);
  // In the new app an EI has its own page.
  const openVo = (v: Variation) => (nextApp ? navigate(`/ei/${v.id}`) : setEditing(v));

  const close = () => {
    setEditing(null);
    setCreating(false);
    if (voParam) {
      params.delete("vo");
      setParams(params, { replace: true });
    }
  };

  const shown = useMemo(() => {
    const list = filter === "all" ? vos : vos.filter((v) => VO_STATUS[v.status].group === filter);
    // In the tracker's row order.
    return sortVos(list, { get: () => project });
  }, [vos, filter, project]);
  const totals = voTotals(vos);
  const submittedPending = vos.filter((v) => VO_PENDING.includes(v.status)).reduce((s, v) => s + (v.submitted_value ?? 0), 0);
  const assessedPending = vos.filter((v) => VO_PENDING.includes(v.status)).reduce((s, v) => s + (v.assessed_value ?? 0), 0);
  const approvedTotal = vos.filter((v) => VO_APPROVED.includes(v.status)).reduce((s, v) => s + (v.approved_value ?? 0), 0);

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="vo-stats">
        <div className="glass stat">
          <span className="label">Approved</span>
          <span className="value">{sar(totals.approved, { compact: true, blank: "SAR 0" })}</span>
          <span className="hint">{plural(totals.approvedCount, "VO")}</span>
        </div>
        <div className="glass stat">
          <span className="label">Pending</span>
          <span className="value">{sar(totals.pending, { compact: true, blank: "SAR 0" })}</span>
          <span className="hint">{plural(totals.pendingCount, "VO")}, at assessed value where known</span>
        </div>
        <div className="glass card">
          <VoMeter approved={totals.approved} pending={totals.pending} contract={project.contract_value} />
        </div>
      </div>

      <div className="view-head">
        <Segmented<Filter>
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: "All", count: vos.length },
            { value: "pending", label: "Pending", count: vos.filter((v) => VO_STATUS[v.status].group === "pending").length },
            { value: "approved", label: "Approved", count: vos.filter((v) => VO_STATUS[v.status].group === "approved").length },
            { value: "closed_out", label: "Rejected", count: vos.filter((v) => VO_STATUS[v.status].group === "closed_out").length },
          ]}
        />
        <span className="spacer" />
        <span className="faint small hide-mobile">Values in SAR</span>
        <button className="btn primary small" onClick={() => setCreating(true)}>
          <Plus /> Add VO
        </button>
      </div>

      {isLoading ? (
        <Loading />
      ) : shown.length === 0 ? (
        <div className="glass">
          <Empty icon={<FileDiff />} title={vos.length ? "No VOs in this view" : "No variations yet"} action={!vos.length ? <button className="btn primary" onClick={() => setCreating(true)}><Plus /> Add the first VO</button> : undefined} />
        </div>
      ) : (
        <>
          <div className="solid vo-table" style={{ padding: 0, overflow: "hidden" }}>
            <div className="table-wrap" style={{ borderRadius: 0 }}>
              <table className="table">
                <thead>
                  <tr>
                    <th>VO</th>
                    <th>Description</th>
                    <th>Status</th>
                    <th>Priority</th>
                    <th className="r">Submitted</th>
                    <th className="r">Assessed</th>
                    <th className="r">Approved</th>
                    <th>Next action</th>
                    <th>Owner</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((v) => {
                    const late = VO_PENDING.includes(v.status) && dueState(v.response_due) === "overdue";
                    return (
                      <tr key={v.id} className="clickable" onClick={() => openVo(v)}>
                        <td className="bold nowrap">{v.vo_number}</td>
                        <td style={{ maxWidth: 230 }}>
                          <div className="ellipsis" title={v.title}>{v.title}</div>
                          {voLogLine(v) ? (
                            <div className="faint tiny ellipsis" title={voLogLine(v)}>{voLogLine(v)}</div>
                          ) : (
                            v.initiated_by && <div className="faint tiny">Raised by {v.initiated_by}</div>
                          )}
                        </td>
                        <td>
                          <VoStatusPill v={v} />
                        </td>
                        <td>
                          <PriorityFlag priority={v.priority ?? "normal"} quiet />
                        </td>
                        <td className="r money">{num(v.submitted_value)}</td>
                        <td className="r money">{num(v.assessed_value)}</td>
                        <td className="r money bold">{num(v.approved_value)}</td>
                        <td className={clsx("nowrap", late && "danger-text bold")}>
                          {v.response_due && VO_PENDING.includes(v.status) ? fmtDue(v.response_due) : "–"}
                        </td>
                        <td>
                          {ownersOf(v).length > 1 ? (
                            <AvatarStack people={ownersOf(v).map((id) => people.get(id))} size={24} max={3} />
                          ) : (
                            <Avatar person={people.get(v.owner_id)} size={26} />
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={4}>
                      Totals
                      <div className="faint tiny" style={{ fontWeight: 500 }}>Submitted and assessed count pending VOs only</div>
                    </td>
                    <td className="r money" title="Submitted value of pending VOs">{num(submittedPending)}</td>
                    <td className="r money" title="Assessed value of pending VOs">{num(assessedPending)}</td>
                    <td className="r money">{num(approvedTotal)}</td>
                    <td colSpan={2} className="muted small">
                      {project.contract_value ? `${pct((approvedTotal / project.contract_value) * 100)} of contract approved` : ""}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          <div className="vo-cards">
            {shown.map((v) => {
              const late = VO_PENDING.includes(v.status) && dueState(v.response_due) === "overdue";
              return (
                <button key={v.id} className="vo-card" onClick={() => openVo(v)}>
                  <div className="row">
                    <b>{v.vo_number}</b>
                    <VoStatusPill v={v} />
                    <PriorityFlag priority={v.priority ?? "normal"} quiet />
                    <span className="spacer" />
                    {ownersOf(v).length > 1 ? (
                      <AvatarStack people={ownersOf(v).map((id) => people.get(id))} size={22} max={3} />
                    ) : (
                      <Avatar person={people.get(v.owner_id)} size={24} />
                    )}
                  </div>
                  <div style={{ fontWeight: 550 }}>{v.title}</div>
                  {voLogLine(v) && <div className="faint small">{voLogLine(v)}</div>}
                  <div className="vals">
                    <span>Submitted<b>{sar(v.submitted_value, { compact: true })}</b></span>
                    <span>Assessed<b>{sar(v.assessed_value, { compact: true })}</b></span>
                    <span>Approved<b>{sar(v.approved_value, { compact: true })}</b></span>
                  </div>
                  {v.response_due && VO_PENDING.includes(v.status) && (
                    <span className={clsx("small", late ? "danger-text bold" : "muted")}>Next action {late ? "was due" : "due"} {dueInline(v.response_due)}</span>
                  )}
                </button>
              );
            })}
          </div>
        </>
      )}

      <VoSheet
        open={creating || !!editing}
        onClose={close}
        project={project}
        vo={editing}
        suggestedNumber={nextVoNumber(vos)}
        canDelete={canAssign}
      />
    </div>
  );
}

/** The VO form: used by a project's Variations tab and by the all-projects VO log, so a change or a
 *  file added in either shows in both. */
export function VoSheet({
  open,
  onClose,
  project,
  vo,
  suggestedNumber,
  canDelete,
}: {
  open: boolean;
  onClose: () => void;
  project: Project;
  vo: Variation | null;
  suggestedNumber: string;
  canDelete: boolean;
}) {
  const me = useMe();
  const people = usePeople();
  const toast = useToast();
  const confirm = useConfirm();
  const invalidate = useInvalidate();
  const [f, setF] = useState({
    vo_number: "",
    title: "",
    description: "",
    status: "identified" as VoStatus,
    priority: "normal" as Priority,
    initiated_by: "Client",
    submitted_value: "",
    assessed_value: "",
    approved_value: "",
    submitted_date: "",
    approved_date: "",
    response_due: "",
    owners: [] as string[],
    notes: "",
  });
  const [log, setLog] = useState<VoLogForm>(() => voLogForm(null));
  const [saving, setSaving] = useState(false);
  // The stage follows the tracker's status unless it's set by hand in this form.
  const stageTouched = useRef(false);
  // The revisions as they were when the form was filled, to tell which ones were edited here.
  const loadedRounds = useRef<VoLogForm["submissions"]>([]);

  useEffect(() => {
    if (!open) return;
    const l = voLogForm(vo);
    loadedRounds.current = l.submissions;
    stageTouched.current = false;
    setLog(l);
    setF({
      vo_number: vo?.vo_number ?? suggestedNumber,
      title: vo?.title ?? "",
      description: vo?.description ?? "",
      status: vo?.status ?? "identified",
      priority: vo?.priority ?? "normal",
      initiated_by: vo?.initiated_by ?? "Client",
      submitted_value: vo?.submitted_value != null ? String(vo.submitted_value) : "",
      assessed_value: vo?.assessed_value != null ? String(vo.assessed_value) : "",
      approved_value: vo?.approved_value != null ? String(vo.approved_value) : "",
      submitted_date: vo?.submitted_date ?? "",
      approved_date: vo?.approved_date ?? "",
      response_due: vo?.response_due ?? "",
      owners: vo ? ownersOf(vo) : [me.id],
      notes: vo?.notes ?? "",
    });
  }, [open, vo?.id]);

  // A submission marked sent while this is open adds a revision to the VO: bring it in, so saving
  // the form doesn't take it off again.
  const roundsJson = JSON.stringify(vo?.submissions ?? []);
  useEffect(() => {
    if (!open || !vo || (vo.submissions ?? []).some((x) => !x.key)) return;
    const fresh = voLogForm(vo).submissions;
    const loaded = loadedRounds.current;
    loadedRounds.current = fresh;
    setLog((l) => ({ ...l, submissions: mergeRounds(l.submissions, loaded, fresh) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roundsJson]);

  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));

  async function save() {
    if (!f.vo_number.trim() || !f.title.trim()) {
      toast("Add a VO number and a subject", "error");
      return;
    }
    setSaving(true);
    const logRow = voLogRow(log);
    const statusChanged = (logRow.log_status ?? null) !== (vo?.log_status ?? null);
    const status = !stageTouched.current && statusChanged ? stageForStatus(logRow.log_status) ?? f.status : f.status;
    const row = {
      vo_number: f.vo_number.trim(),
      title: f.title.trim(),
      description: f.description.trim() || null,
      status,
      priority: f.priority,
      initiated_by: f.initiated_by || null,
      submitted_value: parseMoney(f.submitted_value),
      assessed_value: parseMoney(f.assessed_value),
      approved_value: parseMoney(f.approved_value),
      submitted_date: f.submitted_date || null,
      approved_date: f.approved_date || (VO_APPROVED.includes(status) ? todayISO() : null),
      response_due: f.response_due || null,
      owners: f.owners,
      notes: f.notes.trim() || null,
      ...logRow,
    };
    try {
      const { error } = vo
        ? await supabase.from("variations").update(row).eq("id", vo.id)
        : await supabase.from("variations").insert({ ...row, project_id: project.id, created_by: me.id });
      if (error) throw error;
      toast(vo ? `${row.vo_number} updated` : `${row.vo_number} added`);
      invalidate("variations", "activity");
      onClose();
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!vo) return;
    const ok = await confirm({ title: `Delete ${vo.vo_number}?`, message: "It is removed from the register. This can't be undone.", confirmLabel: "Delete VO", danger: true });
    if (!ok) return;
    const { error } = await supabase.from("variations").delete().eq("id", vo.id);
    if (error) {
      toast(errorMessage(error), "error");
      return;
    }
    toast(`${vo.vo_number} deleted`);
    invalidate("variations");
    onClose();
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={vo ? `${vo.vo_number} · ${vo.title}` : "New variation"}
      wide
      footer={
        <>
          {vo && canDelete && (
            <button className="btn danger" onClick={remove} style={{ marginRight: "auto" }}>
              <Trash2 /> Delete
            </button>
          )}
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" onClick={save} disabled={saving}>
            {saving ? "Saving..." : vo ? "Save changes" : "Add VO"}
          </button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="VO number" hint="The short number the app uses for it">
          <input className="input" value={f.vo_number} onChange={(e) => set("vo_number", e.target.value)} />
        </Field>
        <Field label="Amount (SAR)" hint="As in the tracker. Use a minus for an omission.">
          <input className="input" inputMode="decimal" value={f.submitted_value} onChange={(e) => set("submitted_value", e.target.value)} placeholder="0" />
        </Field>
        <Field label="Subject / Description" className="full">
          <input className="input" value={f.title} onChange={(e) => set("title", e.target.value)} />
        </Field>
        <VoLogFields value={log} onChange={setLog} vo={vo} />

        <div className="vo-log-head full vo-app-head">
          <h3>In the app</h3>
          <span className="faint small">Who follows it, reminders and the project's totals</span>
        </div>
        <Field label="Owners on our team" className="full" group hint="Everyone here gets this VO's updates and reminders">
          <PeopleSelect value={f.owners} onChange={(v) => set("owners", v)} people={people.active} empty="Nobody yet" />
        </Field>
        <Field label="Next action due" hint="Reminders go to the owners">
          <input className="input" type="date" value={f.response_due} onChange={(e) => set("response_due", e.target.value)} />
        </Field>
        <Field label="Stage in the app" hint="For project totals. It follows the tracker's status unless you set it here.">
          <select
            className="select"
            value={f.status}
            onChange={(e) => {
              stageTouched.current = true;
              set("status", e.target.value as VoStatus);
            }}
          >
            {VO_STATUS_ORDER.map((s) => (
              <option key={s} value={s}>
                {VO_STATUS[s].label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Priority" className="full" group>
          <PriorityPicker value={f.priority} onChange={(p) => set("priority", p)} />
        </Field>
        <Field label="Raised by">
          <select className="select" value={f.initiated_by} onChange={(e) => set("initiated_by", e.target.value)}>
            {INITIATORS.map((i) => (
              <option key={i}>{i}</option>
            ))}
          </select>
        </Field>
        <Field label="Date submitted">
          <input className="input" type="date" value={f.submitted_date} onChange={(e) => set("submitted_date", e.target.value)} />
        </Field>
        <Field label="Assessed value (SAR)" hint="Our evaluation">
          <input className="input" inputMode="decimal" value={f.assessed_value} onChange={(e) => set("assessed_value", e.target.value)} placeholder="0" />
        </Field>
        <Field label="Approved value (SAR)" hint="Use a minus for omissions">
          <input className="input" inputMode="decimal" value={f.approved_value} onChange={(e) => set("approved_value", e.target.value)} placeholder="0" />
        </Field>
        <Field label="Date approved">
          <input className="input" type="date" value={f.approved_date} onChange={(e) => set("approved_date", e.target.value)} />
        </Field>
        {vo && <VoSubmissions vo={vo} project={project} />}
        <Field label="Details" className="full">
          <textarea className="textarea" value={f.description} onChange={(e) => set("description", e.target.value)} placeholder="Scope of the change, instruction reference, drawings" />
        </Field>
        <Field label="Notes" className="full">
          <textarea className="textarea" value={f.notes} onChange={(e) => set("notes", e.target.value)} placeholder="Negotiation notes, contract clause, anything to remember" style={{ minHeight: 70 }} />
        </Field>
        {vo && (
          <p className="faint tiny full">
            Added {fmtDate(dateOf(vo.created_at), { day: "numeric", month: "short", year: "numeric" })}
            {vo.created_by && (
              <>
                {" by "}
                <PersonName person={people.get(vo.created_by)} size={16} fallback="someone" />
              </>
            )}
            .
          </p>
        )}
      </div>
    </Sheet>
  );
}

/** A VO's submissions: what's still to send for it and by when, and what has gone. */
function VoSubmissions({ vo, project }: { vo: Variation; project: Project }) {
  const me = useMe();
  const { canAssign } = useAuth();
  const teams = useProjectTeams();
  const subs = useSubmissions({ variationId: vo.id });
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  // One just added shows straight away, before the list has reloaded with it.
  const [made, setMade] = useState<Submission | null>(null);
  const list = sortSubmissions(subs.data ?? []);
  const vos = useMemo(() => new Map([[vo.id, vo]]), [vo]);
  const opened = openId ? list.find((s) => s.id === openId) ?? (made?.id === openId ? made : null) : null;
  const canAdd = canEditSubmissions(project.id, me.id, canAssign, teams.team);
  return (
    <div className="full vo-rounds">
      <div className="vo-rounds-head">
        <b className="sub-h">
          <FileClock /> Submissions
        </b>
        {canAdd && (
          <button type="button" className="btn small" onClick={() => setAdding(true)}>
            <Plus /> Add submission
          </button>
        )}
      </div>
      <p className="faint small" style={{ margin: "0 0 4px" }}>
        What's due to send for this VO, with the days left. Marking one sent adds it to the revisions above.
      </p>
      {list.length === 0 ? (
        <p className="faint small vo-rounds-empty">{subs.isLoading ? "Loading..." : "No deadlines for this VO yet."}</p>
      ) : (
        <div className="vo-subs">
          {list.map((s: Submission) => (
            <SubmissionRow key={s.id} s={s} vos={vos} project={project} showProject={false} compact onOpen={() => setOpenId(s.id)} />
          ))}
        </div>
      )}
      <SubmissionSheet
        open={adding || !!opened}
        onClose={() => {
          setAdding(false);
          setOpenId(null);
        }}
        submission={opened}
        defaults={{ projectId: project.id, variationId: vo.id }}
        onCreated={(s) => {
          setMade(s);
          setAdding(false);
          setOpenId(s.id);
        }}
      />
    </div>
  );
}
