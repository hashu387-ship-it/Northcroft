// "Update from Excel": pick the team's EI & VO tracker, see what it would change, then apply it.
// Nothing is saved until Apply. A VO that's already in the log keeps its files, links, owners and
// notes; only what the tracker holds is updated. Entries the file doesn't have stay unless the box
// to remove them is ticked.
import { useRef, useState } from "react";
import { CircleAlert, FileSpreadsheet, FileUp } from "lucide-react";
import { useInvalidate } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { plural } from "@/lib/format";
import { errorMessage } from "@/lib/supabase";
import type { Project, Variation } from "@/lib/types";
import { voRef } from "@/lib/volog";
import { applyTracker, readTracker, type TrackerPlan } from "@/lib/vologImport";
import { DropZone } from "@/components/DropZone";
import { Sheet } from "@/components/Sheet";
import { useConfirm, useToast } from "@/components/ui";
import { GlassCheck } from "@/glass/controls";

export function VoImportSheet({ open, onClose, projects, existing }: { open: boolean; onClose: () => void; projects: Project[]; existing: Variation[] }) {
  const me = useMe();
  const toast = useToast();
  const confirm = useConfirm();
  const invalidate = useInvalidate();
  const input = useRef<HTMLInputElement>(null);
  const [plan, setPlan] = useState<TrackerPlan | null>(null);
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [remove, setRemove] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function close() {
    if (saving) return;
    setPlan(null);
    setError(null);
    setRemove(false);
    onClose();
  }

  async function read(file: File | undefined) {
    if (!file) return;
    if (!/\.xlsx$/i.test(file.name)) {
      setError("Pick the tracker as an Excel file (.xlsx).");
      return;
    }
    setReading(true);
    setError(null);
    setPlan(null);
    setRemove(false);
    try {
      setPlan(await readTracker(file, projects, existing));
    } catch (e) {
      setError(`That file couldn't be read. ${errorMessage(e)}`);
    } finally {
      setReading(false);
    }
  }

  async function apply() {
    if (!plan) return;
    if (remove && plan.missing.length) {
      const ok = await confirm({
        title: `Remove ${plural(plan.missing.length, "entry", "entries")}?`,
        message: "They aren't in the file. Their revisions and notes go with them, and their files come off the VO log. This can't be undone.",
        confirmLabel: "Remove and update",
        danger: true,
      });
      if (!ok) return;
    }
    setSaving(true);
    try {
      const done = await applyTracker(plan, { removeMissing: remove }, me.id);
      invalidate("variations", "activity", "attachments");
      const parts = [done.added && `${done.added} added`, done.changed && `${done.changed} updated`, done.removed && `${done.removed} removed`].filter(Boolean);
      toast(parts.length ? `VO log updated: ${parts.join(", ")}` : "The VO log already matched the file");
      setPlan(null);
      setRemove(false);
      onClose();
    } catch (e) {
      // Some rows may have saved before the one that failed: show the log as it now is.
      invalidate("variations");
      toast(errorMessage(e), "error");
    } finally {
      setSaving(false);
    }
  }

  const nothing = !!plan && plan.adds.length === 0 && plan.updates.every((u) => u.changes.length === 0) && !(remove && plan.missing.length);
  const changed = plan?.updates.filter((u) => u.changes.length > 0) ?? [];

  return (
    <Sheet
      open={open}
      onClose={close}
      title="Update the VO log from Excel"
      wide
      footer={
        <>
          <button className="btn" type="button" onClick={close} disabled={saving}>
            Cancel
          </button>
          {plan && (
            <button className="btn" type="button" onClick={() => input.current?.click()} disabled={saving}>
              Pick another file
            </button>
          )}
          <button className="btn primary" type="button" onClick={apply} disabled={!plan || saving || nothing || plan.rows === 0}>
            {saving ? "Updating..." : nothing ? "Nothing to update" : "Apply to the VO log"}
          </button>
        </>
      }
    >
      <input ref={input} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ""; }} />

      {!plan && (
        <DropZone className="vl-drop" onFiles={(fs) => void read(fs[0])} label="Drop the tracker here">
          <FileSpreadsheet aria-hidden />
          <b>{reading ? "Reading the tracker..." : "The EI & VO tracker, as Excel"}</b>
          <p>
            A sheet per package named after the project (Bawabah, KSU, HOAS, Capella), with the tracker's headings. The ECJV Correspondence and Variation Explanation sheets are read too. You see every change before anything is saved.
          </p>
          <button className="btn primary" type="button" onClick={() => input.current?.click()} disabled={reading}>
            <FileUp /> Choose the file
          </button>
        </DropZone>
      )}
      {error && (
        <p className="vl-import-error" role="alert">
          <CircleAlert aria-hidden /> {error}
        </p>
      )}

      {plan && (
        <div className="vl-plan">
          <p className="faint small" style={{ margin: 0 }}>
            {plan.fileName} · {plural(plan.rows, "row")} read
          </p>
          <div className="vl-plan-nums">
            <span><b>{plan.adds.length}</b> new</span>
            <span><b>{changed.length}</b> changed</span>
            <span><b>{plan.same}</b> the same</span>
            <span className={plan.missing.length ? "warn" : undefined}><b>{plan.missing.length}</b> not in the file</span>
          </div>

          {plan.notes.map((n) => (
            <p key={n} className="vl-plan-note">
              <CircleAlert aria-hidden /> {n}
            </p>
          ))}

          {plan.adds.length > 0 && (
            <section>
              <h3>New entries</h3>
              <ul className="vl-plan-list">
                {plan.adds.map((a) => (
                  <li key={`${a.row.project.id}-${a.row.log_order}`}>
                    <b>{a.row.project.name} · {a.row.log_ref}</b>
                    <span>{a.row.title}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {changed.length > 0 && (
            <section>
              <h3>Changes</h3>
              <ul className="vl-plan-list">
                {changed.map((u) => (
                  <li key={u.vo.id}>
                    <b>{u.row.project.name} · {voRef(u.vo)}</b>
                    <span>{u.vo.title}</span>
                    <dl>
                      {u.changes.map((c, i) => (
                        <div key={i}>
                          <dt>{c.label}</dt>
                          <dd>
                            <s>{c.from}</s> <i aria-hidden>→</i> {c.to}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {plan.missing.length > 0 && (
            <section>
              <h3>In the app but not in the file</h3>
              <ul className="vl-plan-list">
                {plan.missing.map((v) => (
                  <li key={v.id}>
                    <b>{projects.find((p) => p.id === v.project_id)?.name} · {voRef(v)}</b>
                    <span>{v.title}</span>
                  </li>
                ))}
              </ul>
              <label className="vl-plan-remove">
                <GlassCheck checked={remove} onChange={setRemove} label="Remove them from the VO log" />
                <span>
                  Remove {plan.missing.length === 1 ? "it" : `these ${plan.missing.length}`} from the VO log
                  <small>Left unticked, they stay as they are.</small>
                </span>
              </label>
            </section>
          )}

          {plan.checks.length > 0 && (
            <section>
              <h3>Dates to check in the file</h3>
              <ul className="vl-plan-list">
                {plan.checks.map((c, i) => (
                  <li key={i}>
                    <b>{c.ref}</b>
                    <span>{c.text}. It's loaded as written.</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {nothing && plan.rows > 0 && <p className="vl-plan-ok">The VO log already matches this file.</p>}
        </div>
      )}
    </Sheet>
  );
}
