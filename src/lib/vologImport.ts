// Updating the VO log from the team's EI & VO tracker (an Excel file): reads the package sheets by
// their headings, the ECJV Correspondence sheet (the full replies) and the Variation Explanation
// sheet, matches each row to the VO already in the app, and works out what would be added, changed
// and left over. Nothing is saved until the plan is applied.
//
// A matched VO keeps everything the tracker doesn't hold: its files and links, owners, notes and
// the amounts on each revision. Only the fields the tracker has are compared and updated.
import type { CellValue, Worksheet } from "exceljs";
import { supabase } from "./supabase";
import { fmtDate } from "./time";
import type { Project, Variation, VoSubmission } from "./types";
import { lastSent, stageForStatus, voChecks, voRef } from "./volog";

interface FileRound {
  sent: string | null;
  sent_note: string | null;
  response_on: string | null;
  response_on_note: string | null;
  /** undefined: the file doesn't say (no correspondence row), so what the app has stays. */
  response?: string | null;
}

export interface TrackerRow {
  project: Project;
  log_sr: string;
  log_order: number;
  log_ref: string;
  title: string;
  scope: string | null;
  scope_changes: string | null;
  instruction_date: string | null;
  received_date: string | null;
  contract_due: string | null;
  ecjv_summary: string | null;
  submitted_value: number | null;
  expected_completion: string | null;
  log_status: string | null;
  prepared_by: string | null;
  qs_remarks: string | null;
  /** undefined when the file has no text here (the tracker keeps a picture of the email). */
  email_record?: string | null;
  change_type?: string | null;
  explanation?: string | null;
  rounds: [FileRound, FileRound, FileRound];
  latest: string | null;
}

export interface FieldChange {
  label: string;
  from: string;
  to: string;
}
export interface TrackerPlan {
  fileName: string;
  rows: number;
  adds: { row: TrackerRow; insert: Record<string, unknown> }[];
  updates: { vo: Variation; row: TrackerRow; patch: Record<string, unknown>; changes: FieldChange[] }[];
  same: number;
  /** In the app for a package the file covers, but not in the file. */
  missing: Variation[];
  checks: { ref: string; text: string }[];
  notes: string[];
}

/* ------------------------------------------------------------------ reading cells */

type Plain = string | number | Date | null;

function plain(v: CellValue | undefined): Plain {
  if (v == null) return null;
  if (v instanceof Date || typeof v === "number") return v;
  if (typeof v === "string") return v.trim() || null;
  if (typeof v === "boolean") return v ? "Yes" : "No";
  const o = v as unknown as Record<string, unknown>;
  if ("error" in o) return null; // #VALUE! and the like (a picture placed in a cell reads this way)
  if ("richText" in o && Array.isArray(o.richText)) return (o.richText as { text?: string }[]).map((t) => t.text ?? "").join("").trim() || null;
  if ("result" in o) return plain(o.result as CellValue);
  if ("text" in o) return plain(o.text as CellValue);
  return null;
}

const text = (v: Plain): string | null => {
  if (v == null) return null;
  if (v instanceof Date) return isoOf(v);
  return String(v).trim() || null;
};
const isoOf = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** A date cell: a real date, or the words the tracker has instead (kept as a note). */
function dateOrNote(v: Plain): { date: string | null; note: string | null } {
  if (v == null) return { date: null, note: null };
  if (v instanceof Date) return { date: isoOf(v), note: null };
  if (typeof v === "number") {
    // An Excel day number left unformatted.
    if (v > 20000 && v < 80000) return { date: isoOf(new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86_400_000)), note: null };
    return { date: null, note: String(v) };
  }
  const s = v.trim();
  let m = /^(\d{1,2})[-\s/]([A-Za-z]{3,9})[-\s/](\d{2}|\d{4})$/.exec(s);
  if (m) {
    const mo = MONTHS.indexOf(m[2].slice(0, 3).toLowerCase());
    const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    const d = Number(m[1]);
    if (mo >= 0 && d >= 1 && d <= 31) return { date: `${y}-${String(mo + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`, note: null };
  }
  m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (m) return { date: s, note: null };
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (m && Number(m[1]) >= 1 && Number(m[1]) <= 31 && Number(m[2]) >= 1 && Number(m[2]) <= 12) {
    return { date: `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`, note: null };
  }
  return { date: null, note: s || null };
}

const norm = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "");
const HEADS: Record<string, string[]> = {
  sr: ["sr", "srno"],
  ref: ["referenceno", "reference"],
  title: ["subjectdescription", "subject", "description"],
  scope: ["scope"],
  changes: ["scopeofworkchanges", "scopeofwork", "changes"],
  ei: ["eidate", "eiinstructiondate", "instructiondate"],
  received: ["receiveddate", "received"],
  due: ["duedate35days", "duedate", "contractualsubmissiondate35days"],
  s1: ["1stsubdate", "firstsubmissiondate"],
  s2: ["2ndsubdate", "secondsubmissiondate"],
  s3: ["3rdsubdate", "thirdsubmissiondate"],
  latest: ["latestrevisedsubdate", "latestrevisedsubmissiondate"],
  r1: ["ecjvr1date"],
  r2: ["ecjvr2date"],
  summary: ["ecjvresponsesummary"],
  amount: ["amount"],
  expected: ["expectedcompletion", "expecteddateofcompletion"],
  status: ["status"],
  prepared: ["preparedby"],
  remarks: ["qsremarks", "remarks"],
  email: ["emailrecord"],
};

function headings(ws: Worksheet): { row: number; col: Record<string, number> } | null {
  for (let r = 1; r <= Math.min(15, ws.rowCount); r++) {
    const col: Record<string, number> = {};
    ws.getRow(r).eachCell((cell, c) => {
      const h = norm(text(plain(cell.value)));
      for (const [key, names] of Object.entries(HEADS)) if (names.includes(h) && !(key in col)) col[key] = c;
    });
    if (col.sr && col.ref && col.title) return { row: r, col };
  }
  return null;
}

const SPECIAL = ["summary", "ecjvcorrespondence", "variationexplanation"];
function projectFor(name: string, projects: Project[]): Project | undefined {
  const n = norm(name);
  if (!n) return undefined;
  return (
    projects.find((p) => norm(p.name) === n || (p.code && norm(p.code) === n)) ??
    (n.includes("houseofalsaud") ? projects.find((p) => norm(p.name) === "hoas") : undefined) ??
    projects.find((p) => norm(p.name).length >= 3 && n.includes(norm(p.name)))
  );
}

/** The app's short number for a tracker reference: "EI # 232" is "EI-232", a bare "VO" is "VO (Sr 9)". */
export function voNumberFor(ref: string, sr: string): string {
  const r = ref.replace(/\s*#\s*/g, "-").trim();
  return /^(variation\s*\(vo\)|vo)$/i.test(r) ? `VO (Sr ${sr})` : r;
}

/* ------------------------------------------------------------------ reading the file */

async function readRows(file: File, projects: Project[], notes: string[]): Promise<{ rows: TrackerRow[]; covered: Set<string> }> {
  const mod = await import("exceljs");
  const ExcelJS = ((mod as unknown as { default?: typeof mod }).default ?? mod) as typeof mod;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const rows: TrackerRow[] = [];
  const covered = new Set<string>();

  for (const ws of wb.worksheets) {
    if (SPECIAL.includes(norm(ws.name))) continue;
    const project = projectFor(ws.name, projects);
    const head = headings(ws);
    if (!head) {
      if (project) notes.push(`The "${ws.name}" sheet has no Sr., Reference No. and Subject headings, so it was skipped.`);
      continue;
    }
    if (!project) {
      notes.push(`The "${ws.name}" sheet doesn't match a project in the app, so it was skipped. Name the sheet after the project.`);
      continue;
    }
    covered.add(project.id);
    const at = (r: number, key: string): Plain => (head.col[key] ? plain(ws.getCell(r, head.col[key]).value) : null);
    let order = 0;
    for (let r = head.row + 1; r <= ws.rowCount; r++) {
      const sr = text(at(r, "sr"));
      const ref = text(at(r, "ref"));
      const title = text(at(r, "title"));
      if (!sr || !ref || !title) continue;
      order++;
      const round = (s: string, rr?: string): FileRound => {
        const sent = dateOrNote(at(r, s));
        const got = rr ? dateOrNote(at(r, rr)) : { date: null, note: null };
        return { sent: sent.date, sent_note: sent.note, response_on: got.date, response_on_note: got.note };
      };
      const amount = at(r, "amount");
      const email = text(at(r, "email"));
      rows.push({
        project,
        log_sr: sr,
        log_order: order,
        log_ref: ref,
        title,
        scope: text(at(r, "scope")),
        scope_changes: text(at(r, "changes")),
        instruction_date: dateOrNote(at(r, "ei")).date,
        received_date: dateOrNote(at(r, "received")).date,
        contract_due: dateOrNote(at(r, "due")).date,
        ecjv_summary: text(at(r, "summary")),
        submitted_value: typeof amount === "number" ? Math.round(amount * 100) / 100 : null,
        expected_completion: dateOrNote(at(r, "expected")).date,
        log_status: text(at(r, "status")),
        prepared_by: text(at(r, "prepared")),
        qs_remarks: text(at(r, "remarks")),
        email_record: email ?? undefined,
        rounds: [round("s1", "r1"), round("s2", "r2"), round("s3")],
        latest: dateOrNote(at(r, "latest")).date,
      });
    }
  }

  // The full replies: sections by package ("A | KSU"), rows matched by Sr. and reference.
  const corr = wb.worksheets.find((w) => norm(w.name) === "ecjvcorrespondence");
  if (corr) {
    let project: Project | undefined;
    for (let r = 1; r <= corr.rowCount; r++) {
      const a = text(plain(corr.getCell(r, 1).value));
      const b = text(plain(corr.getCell(r, 2).value));
      if (!a || !b) continue;
      if (/^[A-Z]$/.test(a)) {
        project = projectFor(b, projects);
        continue;
      }
      if (!project || norm(a) === "sr") continue;
      const hit = rows.find((x) => x.project.id === project!.id && x.log_sr === a && norm(x.log_ref) === norm(b)) ?? one(rows.filter((x) => x.project.id === project!.id && norm(x.log_ref) === norm(b)));
      if (!hit) {
        notes.push(`ECJV Correspondence: "${b}" (Sr. ${a}) isn't on the ${project.name} sheet, so its replies were skipped.`);
        continue;
      }
      hit.rounds[0].response = text(plain(corr.getCell(r, 6).value));
      hit.rounds[1].response = text(plain(corr.getCell(r, 9).value));
    }
  }

  // What each variation covers.
  const expl = wb.worksheets.find((w) => norm(w.name) === "variationexplanation");
  if (expl) {
    for (let r = 1; r <= expl.rowCount; r++) {
      const pk = text(plain(expl.getCell(r, 2).value));
      const ref = text(plain(expl.getCell(r, 3).value));
      const project = pk ? projectFor(pk, projects) : undefined;
      if (!project || !ref) continue;
      const hit = one(rows.filter((x) => x.project.id === project.id && norm(x.log_ref) === norm(ref)));
      if (!hit) continue;
      hit.explanation = text(plain(expl.getCell(r, 4).value));
      hit.change_type = text(plain(expl.getCell(r, 5).value));
    }
  }
  return { rows, covered };
}

const one = <T,>(list: T[]): T | undefined => (list.length === 1 ? list[0] : undefined);

/* ------------------------------------------------------------------ matching and comparing */

const isLatest = (x: VoSubmission) => /latest/i.test(x.rev ?? "");
const newKey = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);

/** The VO's revisions with the file's dates and replies laid over them (keys, amounts and files stay). */
function mergeRounds(existing: VoSubmission[], row: TrackerRow): VoSubmission[] {
  const marked = existing.find(isLatest) ?? null;
  const plainRounds = existing.filter((x) => x !== marked);
  const used = [0, 1, 2].filter((i) => {
    const f = row.rounds[i];
    return !!(f.sent || f.sent_note || f.response_on || f.response_on_note || f.response);
  });
  const count = Math.max(used.length ? used[used.length - 1] + 1 : 0, plainRounds.length);
  const out: VoSubmission[] = [];
  for (let i = 0; i < count; i++) {
    const old = plainRounds[i];
    const f: FileRound | undefined = row.rounds[i];
    if (!f) {
      out.push(old); // beyond the tracker's three: the app's own
      continue;
    }
    const next: VoSubmission = {
      key: old?.key ?? newKey(),
      rev: old?.rev ?? null,
      sent: f.sent,
      sent_note: f.sent_note,
      submitted_value: old?.submitted_value ?? null,
      assessed_value: old?.assessed_value ?? null,
      response: f.response === undefined ? old?.response ?? null : f.response,
      response_on: f.response_on,
    };
    if (f.response_on_note && !f.response_on) next.response_on_note = f.response_on_note;
    out.push(next);
  }
  if (row.latest) out.push({ ...(marked ?? { key: newKey(), sent_note: null, response: null, response_on: null }), rev: marked?.rev ?? "Latest revised", sent: row.latest });
  return out;
}

const roundView = (x: VoSubmission) => [x.sent ?? "", x.sent_note ?? "", x.response_on ?? "", x.response_on_note ?? "", (x.response ?? "").trim(), isLatest(x) ? "L" : ""].join("␟");
const show = (v: unknown, kind: "text" | "date" | "money"): string => {
  if (v == null || v === "") return "blank";
  if (kind === "date") return fmtDate(String(v), { day: "numeric", month: "short", year: "2-digit" });
  if (kind === "money") return Number(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const s = String(v).replace(/\s+/g, " ");
  return s.length > 90 ? `${s.slice(0, 88)}…` : s;
};

const FIELDS: { key: keyof TrackerRow & keyof Variation; label: string; kind: "text" | "date" | "money" }[] = [
  { key: "log_sr", label: "Sr.", kind: "text" },
  { key: "log_ref", label: "Reference", kind: "text" },
  { key: "title", label: "Subject", kind: "text" },
  { key: "scope", label: "Scope", kind: "text" },
  { key: "scope_changes", label: "Scope of work / changes", kind: "text" },
  { key: "instruction_date", label: "EI date", kind: "date" },
  { key: "received_date", label: "Received date", kind: "date" },
  { key: "contract_due", label: "Due date (35 days)", kind: "date" },
  { key: "ecjv_summary", label: "ECJV response (summary)", kind: "text" },
  { key: "submitted_value", label: "Amount", kind: "money" },
  { key: "expected_completion", label: "Expected completion", kind: "date" },
  { key: "log_status", label: "Status", kind: "text" },
  { key: "prepared_by", label: "Prepared by", kind: "text" },
  { key: "qs_remarks", label: "QS remarks", kind: "text" },
  { key: "email_record", label: "Email record", kind: "text" },
  { key: "change_type", label: "Type of change", kind: "text" },
  { key: "explanation", label: "What it covers", kind: "text" },
];
const same = (a: unknown, b: unknown, kind: "text" | "date" | "money") =>
  kind === "money" ? (a == null ? null : Math.round(Number(a) * 100)) === (b == null ? null : Math.round(Number(b) * 100)) : String(a ?? "").trim() === String(b ?? "").trim();

/** Reads the file and works out what applying it would do. */
export async function readTracker(file: File, projects: Project[], existing: Variation[]): Promise<TrackerPlan> {
  const notes: string[] = [];
  const { rows, covered } = await readRows(file, projects, notes);
  const plan: TrackerPlan = { fileName: file.name, rows: rows.length, adds: [], updates: [], same: 0, missing: [], checks: [], notes };
  const taken = new Set<string>();
  const numbers = new Map<string, Set<string>>();
  for (const v of existing) numbers.set(v.project_id, (numbers.get(v.project_id) ?? new Set()).add(v.vo_number.toLowerCase()));

  for (const row of rows) {
    const pool = existing.filter((v) => v.project_id === row.project.id && !taken.has(v.id));
    const byRef = pool.filter((v) => norm(voRef(v)) === norm(row.log_ref));
    const twins = rows.filter((x) => x.project.id === row.project.id && norm(x.log_ref) === norm(row.log_ref)).length;
    const vo =
      (twins === 1 ? one(byRef) : undefined) ??
      one(byRef.filter((v) => norm(v.title) === norm(row.title))) ??
      one(byRef.filter((v) => (v.log_sr ?? "") === row.log_sr)) ??
      one(pool.filter((v) => norm(v.vo_number) === norm(voNumberFor(row.log_ref, row.log_sr))));

    if (!vo) {
      const set = numbers.get(row.project.id) ?? new Set<string>();
      numbers.set(row.project.id, set);
      let number = voNumberFor(row.log_ref, row.log_sr);
      for (let i = 2; set.has(number.toLowerCase()); i++) number = `${voNumberFor(row.log_ref, row.log_sr)} (${i})`;
      set.add(number.toLowerCase());
      const submissions = mergeRounds([], row);
      plan.adds.push({
        row,
        insert: {
          project_id: row.project.id,
          vo_number: number,
          title: row.title,
          status: stageForStatus(row.log_status) ?? "identified",
          priority: "normal",
          initiated_by: /^EIV?\b/i.test(row.log_ref) || row.instruction_date ? "Engineer" : "Contractor",
          submitted_value: row.submitted_value,
          submitted_date: lastSent({ submissions }),
          log_sr: row.log_sr,
          log_order: row.log_order,
          log_ref: row.log_ref,
          log_status: row.log_status,
          scope: row.scope,
          scope_changes: row.scope_changes,
          instruction_date: row.instruction_date,
          received_date: row.received_date,
          contract_due: row.contract_due,
          expected_completion: row.expected_completion,
          ecjv_summary: row.ecjv_summary,
          prepared_by: row.prepared_by,
          qs_remarks: row.qs_remarks,
          email_record: row.email_record ?? null,
          change_type: row.change_type ?? null,
          explanation: row.explanation ?? null,
          submissions,
        },
      });
    } else {
      taken.add(vo.id);
      const patch: Record<string, unknown> = {};
      const changes: FieldChange[] = [];
      for (const f of FIELDS) {
        const next = row[f.key];
        if (next === undefined) continue; // the file doesn't say
        const cur = vo[f.key];
        if (!same(cur, next, f.kind)) {
          patch[f.key] = next;
          changes.push({ label: f.label, from: show(cur, f.kind), to: show(next, f.kind) });
        }
      }
      const submissions = mergeRounds(vo.submissions ?? [], row);
      const before = (vo.submissions ?? []).map(roundView);
      const after = submissions.map(roundView);
      if (before.join("␞") !== after.join("␞")) {
        patch.submissions = submissions;
        patch.submitted_date = lastSent({ submissions });
        const n = Math.max(before.length, after.length);
        const names = ["1st", "2nd", "3rd", "4th", "5th"];
        for (let i = 0; i < n; i++) {
          if (before[i] === after[i]) continue;
          const a = (vo.submissions ?? [])[i];
          const b = submissions[i];
          const label = b && isLatest(b) ? "Latest revised submission" : `${names[i] ?? `${i + 1}th`} submission`;
          const say = (x?: VoSubmission) => (x ? [x.sent ? `sent ${show(x.sent, "date")}` : x.sent_note, x.response_on ? `reply ${show(x.response_on, "date")}` : x.response_on_note ? `reply "${x.response_on_note}"` : null, x.response ? "reply text" : null].filter(Boolean).join(", ") || "blank" : "blank");
          changes.push({ label, from: say(a), to: say(b) });
        }
      }
      if ((vo.log_order ?? null) !== row.log_order) patch.log_order = row.log_order; // a moved row isn't worth listing
      if ("log_status" in patch) {
        const stage = stageForStatus(row.log_status);
        if (stage && stage !== vo.status) patch.status = stage;
      }
      if (changes.length) plan.updates.push({ vo, row, patch, changes });
      else {
        plan.same++;
        if (Object.keys(patch).length) plan.updates.push({ vo, row, patch, changes: [] });
      }
    }
    const submissions = mergeRounds([], row);
    for (const c of voChecks({ submissions, instruction_date: row.instruction_date, contract_due: row.contract_due })) {
      plan.checks.push({ ref: `${row.project.name} ${row.log_ref}`, text: c });
    }
  }
  plan.missing = existing.filter((v) => covered.has(v.project_id) && !taken.has(v.id));
  if (!rows.length && !notes.length) notes.push("No rows were found. The file needs a sheet per package, named after the project, with Sr., Reference No. and Subject / Description headings.");
  return plan;
}

/** Saves the plan. Returns how many were added, changed and removed. */
export async function applyTracker(plan: TrackerPlan, opts: { removeMissing: boolean }, meId: string) {
  let changed = 0;
  for (const u of plan.updates) {
    const { error } = await supabase.from("variations").update(u.patch).eq("id", u.vo.id);
    if (error) throw error;
    if (u.changes.length) changed++;
  }
  if (plan.adds.length) {
    const { error } = await supabase.from("variations").insert(plan.adds.map((a) => ({ ...a.insert, created_by: meId })));
    if (error) throw error;
  }
  let removed = 0;
  if (opts.removeMissing && plan.missing.length) {
    const { error } = await supabase.from("variations").delete().in("id", plan.missing.map((v) => v.id));
    if (error) throw error;
    removed = plan.missing.length;
  }
  return { added: plan.adds.length, changed, removed };
}
