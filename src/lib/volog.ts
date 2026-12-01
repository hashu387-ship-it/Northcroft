// The VO log (the team's EI & VO tracker in the app): helpers shared by the page, the VO form, the
// Excel download and the upload. It reads the same variations as each project's Variations tab, so
// there's only ever one copy of a VO.
//
// A VO's status is the tracker's own words (log_status: "Closed", "In Progress", "Duplicated under
// EI-210"). Those fall into seven groups (voBucket), the same seven the tracker's Summary counts.
import { useQuery } from "@tanstack/react-query";
import { supabase } from "./supabase";
import { todayISO } from "./time";
import type { Project, Variation, VoStatus, VoSubmission } from "./types";

/** The reference the log uses (its own, or the app's VO number). */
export const voRef = (v: Pick<Variation, "log_ref" | "vo_number">) => (v.log_ref?.trim() || v.vo_number || "").trim();

/** The most recent revision, or null. */
export function latestRound(v: Pick<Variation, "submissions">): VoSubmission | null {
  const subs = v.submissions ?? [];
  return subs.length ? subs[subs.length - 1] : null;
}

/* ------------------------------------------------------------------ status */

export type VoBucket = "completed" | "in_progress" | "closed" | "open" | "rejected" | "duplicated" | "reference";

/** The seven groups, in the order of the tracker's Status Summary. */
export const VO_BUCKETS: VoBucket[] = ["completed", "in_progress", "closed", "open", "rejected", "duplicated", "reference"];

export const VO_BUCKET: Record<VoBucket, { label: string; long: string; tone: string }> = {
  completed: { label: "Completed", long: "Completed – to be submitted", tone: "green" },
  in_progress: { label: "In progress", long: "In Progress – with Northcroft QS", tone: "blue" },
  closed: { label: "Closed", long: "Closed – submitted, under ECJV review", tone: "purple" },
  open: { label: "Open", long: "Open – awaiting pricing or substantiation", tone: "orange" },
  rejected: { label: "Rejected", long: "Rejected & Closed – by ECJV or the Client", tone: "red" },
  duplicated: { label: "Duplicated", long: "Duplicated or Superseded by another EI", tone: "gray" },
  reference: { label: "Reference", long: "Reference – appointment and tender basis", tone: "gray" },
};

/** The statuses the tracker uses, offered in the VO form (anything else can be typed). */
export const VO_LOG_STATUSES = ["Open", "In Progress", "Completed", "Closed", "Rejected & Closed", "Duplicated under EI-", "Superseded by EI-", "Required to send a letter", "Reference"];
export const VO_PREPARED_BY = ["Northcroft QS", "Salam", "Reference"];
export const VO_CHANGE_TYPES = ["Addition", "Omission", "Addition and omission", "Design change"];

const STAGE_BUCKET: Record<VoStatus, VoBucket> = {
  identified: "open",
  requested: "open",
  quoted: "open",
  evaluation: "closed",
  recommended: "completed",
  approved: "closed",
  agreed: "closed",
  closed: "closed",
  rejected: "rejected",
  withdrawn: "duplicated",
  disputed: "open",
};

/** Which of the seven groups a status in the tracker's words belongs to. */
export function bucketOfStatus(logStatus: string | null | undefined): VoBucket | null {
  const s = (logStatus ?? "").trim().toLowerCase();
  if (!s) return null;
  if (s.startsWith("reference")) return "reference";
  if (s.includes("reject")) return "rejected";
  if (s.includes("duplicat") || s.includes("supersed")) return "duplicated";
  if (s.startsWith("completed")) return "completed";
  if (s.includes("in progress")) return "in_progress";
  if (s.startsWith("closed")) return "closed";
  return "open";
}

export function voBucket(v: Pick<Variation, "log_status" | "status">): VoBucket {
  return bucketOfStatus(v.log_status) ?? STAGE_BUCKET[v.status] ?? "open";
}

/** What the status reads as: the tracker's words, or the group's name for a VO without them. */
export const voStatusText = (v: Pick<Variation, "log_status" | "status">) => v.log_status?.trim() || VO_BUCKET[voBucket(v)].label;

/** The stage the rest of the app keeps for a VO (project totals, reminders), from the tracker's status. */
export function stageForStatus(logStatus: string | null | undefined): VoStatus | null {
  const b = bucketOfStatus(logStatus);
  if (!b) return null;
  return ({ reference: "closed", rejected: "rejected", duplicated: "withdrawn", completed: "recommended", in_progress: "requested", closed: "evaluation", open: "requested" } as const)[b];
}

export const isNorthcroft = (v: Pick<Variation, "prepared_by">) => /northcroft/i.test(v.prepared_by ?? "");

/* ------------------------------------------------------------------ packages and order */

/** The KSKD packages in the tracker's order, with the titles its sheets and Summary use. */
export const VO_PACKAGES: { name: string; title: string; sheetTitle: string }[] = [
  { name: "Bawabah", title: "Bawabah – Fit-Out Works Package 1", sheetTitle: "Fit-Out Works Package 1 [Bawabah]" },
  { name: "KSU", title: "KSU – Fit-Out Works Package 1", sheetTitle: "Fit-Out Works Package 1 [KSU]" },
  { name: "HOAS", title: "House of Al Saud – Fit-Out, Section 5", sheetTitle: "Fit-Out Package, Section 5 [HoAS]" },
  { name: "Capella", title: "Capella – Fit-Out Works Package 1", sheetTitle: "Fit-Out Works Package 1 [Capella]" },
];
const pkgIndex = (name: string | undefined) => {
  const i = VO_PACKAGES.findIndex((p) => p.name.toLowerCase() === (name ?? "").trim().toLowerCase());
  return i < 0 ? VO_PACKAGES.length : i;
};
export const packageTitle = (p: Pick<Project, "name"> | null | undefined) => VO_PACKAGES[pkgIndex(p?.name)]?.title ?? p?.name ?? "Project";

type ProjectLookup = { get: (id: string) => Project | undefined };

/** Packages in the tracker's order (others after, by name). */
export function sortPackages(list: Project[]): Project[] {
  return [...list].sort((a, b) => pkgIndex(a.name) - pkgIndex(b.name) || a.name.localeCompare(b.name));
}

/** The log's order: by package, then the row order of the tracker, then the VO number. */
export function sortVos(vos: Variation[], projects: ProjectLookup): Variation[] {
  return [...vos].sort((a, b) => {
    const pa = projects.get(a.project_id);
    const pb = projects.get(b.project_id);
    return (
      pkgIndex(pa?.name) - pkgIndex(pb?.name) ||
      (pa?.name ?? "").localeCompare(pb?.name ?? "") ||
      (a.log_order ?? 1e9) - (b.log_order ?? 1e9) ||
      a.vo_number.localeCompare(b.vo_number, undefined, { numeric: true })
    );
  });
}

/* ------------------------------------------------------------------ submissions and dates */

const isLatest = (x: VoSubmission) => /latest/i.test(x.rev ?? "");

/** The tracker's four submission columns: 1st, 2nd, 3rd and the latest revised one. */
export function voRounds(v: Pick<Variation, "submissions">) {
  const subs = v.submissions ?? [];
  const marked = subs.find(isLatest) ?? null;
  const plain = subs.filter((x) => x !== marked);
  return { first: plain[0] ?? null, second: plain[1] ?? null, third: plain[2] ?? null, latest: marked ?? (plain.length > 3 ? plain[plain.length - 1] : null) };
}

const daysBetween = (a: string, b: string) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86_400_000);

/** Days the first submission went in after the 35-day date (as the tracker counts them), or null. */
export function daysLate(v: Pick<Variation, "submissions" | "contract_due">): number | null {
  const first = voRounds(v).first?.sent;
  if (!first || !v.contract_due) return null;
  const d = daysBetween(v.contract_due, first);
  return d > 0 ? d : null;
}

/** The date of the last submission that went in. */
export function lastSent(v: Pick<Variation, "submissions">): string | null {
  const sent = (v.submissions ?? []).map((x) => x.sent).filter((x): x is string => !!x);
  return sent.length ? sent.reduce((a, b) => (a > b ? a : b)) : null;
}

/** Dates that can't be right, for someone to check: said plainly, one line each. */
export function voChecks(v: Pick<Variation, "submissions" | "instruction_date" | "contract_due">): string[] {
  const out: string[] = [];
  const { first, second, third } = voRounds(v);
  const names = ["1st", "2nd", "3rd"];
  [first, second, third].forEach((r, i) => {
    if (!r) return;
    if (r.response_on_note) out.push(`ECJV's ${names[i]} response date reads "${r.response_on_note}", which isn't a date`);
    if (r.sent && r.response_on && r.response_on < r.sent) out.push(`ECJV's ${names[i]} response is dated before the ${names[i]} submission`);
  });
  if (first?.sent && second?.sent && second.sent < first.sent) out.push("The 2nd submission is dated before the 1st");
  if (second?.sent && third?.sent && third.sent < second.sent) out.push("The 3rd submission is dated before the 2nd");
  if (v.instruction_date && v.contract_due && v.contract_due < v.instruction_date) out.push("The 35-day date is before the instruction date");
  return out;
}

/* ------------------------------------------------------------------ follow-ups: what needs someone */

/** Why an entry needs someone, worked out from the tracker's own dates and status. Nothing is stored. */
export type FollowUpKind = "overdue" | "ready" | "expected" | "waiting" | "check";

export const FOLLOW_UP_ORDER: FollowUpKind[] = ["overdue", "ready", "expected", "waiting", "check"];

export const FOLLOW_UP: Record<FollowUpKind, { label: string; hint: string; tone: string }> = {
  overdue: { label: "Past the 35-day date", hint: "Open or in progress, nothing submitted, and the 35 days from the instruction have run out.", tone: "red" },
  ready: { label: "Ready to submit", hint: "Completed in the tracker, with no submission date yet.", tone: "green" },
  expected: { label: "Expected date passed", hint: "Still open or in progress after its expected completion date.", tone: "orange" },
  waiting: { label: "Waiting on ECJV", hint: "Submitted, with no reply recorded against the last submission.", tone: "purple" },
  check: { label: "Dates to check", hint: "A date in the tracker that cannot be right.", tone: "gray" },
};

export interface FollowUp {
  v: Variation;
  kind: FollowUpKind;
  /** Days past the date in question (or waiting), for sorting and the wording. */
  days: number | null;
  /** The date the count is from. */
  since: string | null;
  text: string;
  /** A second reason that also applies, in a few words. */
  also?: string;
}

const daysWord = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

/** Each entry is listed once, under the first reason that applies (in FOLLOW_UP_ORDER), with a
 *  second reason added to its wording. Dates to check are a separate matter and listed as well. */
export function voFollowUps(vos: Variation[], today = todayISO()): FollowUp[] {
  const out: FollowUp[] = [];
  for (const v of vos) {
    const b = voBucket(v);
    const sent = lastSent(v);
    const live = b === "open" || b === "in_progress";
    const pastDue = v.contract_due && v.contract_due < today ? daysBetween(v.contract_due, today) : null;
    const pastExpected = live && v.expected_completion && v.expected_completion < today ? daysBetween(v.expected_completion, today) : null;
    if (live && !sent && pastDue != null) {
      out.push({ v, kind: "overdue", days: pastDue, since: v.contract_due ?? null, text: `${daysWord(pastDue)} past the 35-day date`, also: pastExpected != null ? `expected ${daysWord(pastExpected)} ago` : undefined });
    } else if (b === "completed" && !sent) {
      out.push({ v, kind: "ready", days: pastDue, since: v.contract_due ?? null, text: pastDue != null ? `${daysWord(pastDue)} past the 35-day date` : "Not submitted yet" });
    } else if (pastExpected != null) {
      out.push({ v, kind: "expected", days: pastExpected, since: v.expected_completion ?? null, text: `Expected ${daysWord(pastExpected)} ago` });
    }
    if (sent && b !== "rejected" && b !== "duplicated" && b !== "reference" && pastExpected == null) {
      // The round that went in last: has anything come back against it?
      const last = (v.submissions ?? []).filter((x) => x.sent === sent).pop();
      if (last && !last.response_on && !last.response_on_note && !last.response?.trim()) {
        const d = daysBetween(sent, today);
        if (d >= 0) out.push({ v, kind: "waiting", days: d, since: sent, text: `Submitted ${daysWord(d)} ago, no reply yet` });
      }
    }
    const checks = voChecks(v);
    if (checks.length) out.push({ v, kind: "check", days: null, since: null, text: checks.length > 1 ? `${checks[0]}, and ${checks.length - 1} more` : checks[0] });
  }
  return out.sort((x, y) => FOLLOW_UP_ORDER.indexOf(x.kind) - FOLLOW_UP_ORDER.indexOf(y.kind) || (y.days ?? -1) - (x.days ?? -1));
}

/* ------------------------------------------------------------------ amounts and the Summary */

export interface Totals {
  items: number;
  addition: number;
  omission: number;
  net: number;
}
const round2 = (n: number) => Math.round(n * 100) / 100;

export function totalsOf(vos: Pick<Variation, "submitted_value">[]): Totals {
  let addition = 0;
  let omission = 0;
  for (const v of vos) {
    const a = v.submitted_value ?? 0;
    if (a > 0) addition += a;
    else omission += a;
  }
  return { items: vos.length, addition: round2(addition), omission: round2(omission), net: round2(addition + omission) };
}

/** Where a Northcroft VO stands, as the tracker's Summary groups them. */
export type QsStage = "submitted" | "completed" | "in_progress" | "to_start" | "closed_out";
export const QS_STAGES: { key: QsStage; label: string }[] = [
  { key: "submitted", label: "Submitted" },
  { key: "completed", label: "Completed – To Be Submitted" },
  { key: "in_progress", label: "In Progress" },
  { key: "to_start", label: "To Start" },
  { key: "closed_out", label: "Rejected, Duplicated or Reference" },
];
export function qsStage(v: Pick<Variation, "log_status" | "status">): QsStage {
  const b = voBucket(v);
  return b === "closed" ? "submitted" : b === "completed" ? "completed" : b === "in_progress" ? "in_progress" : b === "open" ? "to_start" : "closed_out";
}

/** The date that matters now: when it went in, or when it's expected (a date already past says nothing). */
export function keyDate(v: Variation, today = todayISO()): string | null {
  const b = voBucket(v);
  if (b === "closed") return lastSent(v);
  if (b === "completed") return v.expected_completion ?? null;
  const next = [v.expected_completion, v.contract_due].filter((d): d is string => !!d && d >= today).sort();
  return next[0] ?? null;
}

export interface VoSummary {
  qs: { key: QsStage; label: string; rows: Variation[]; totals: Totals }[];
  qsTotals: Totals;
  packages: { project: Project; title: string; totals: Totals }[];
  statuses: { bucket: VoBucket; totals: Totals }[];
  preparedBy: { label: string; totals: Totals }[];
  all: Totals;
}

/** The tracker's Summary sheet, worked out from the log. */
export function voSummary(vos: Variation[], projects: ProjectLookup): VoSummary {
  const sorted = sortVos(vos, projects);
  const mine = sorted.filter(isNorthcroft);
  const qs = QS_STAGES.map((s) => {
    const rows = mine.filter((v) => qsStage(v) === s.key);
    return { ...s, rows, totals: totalsOf(rows) };
  }).filter((g) => g.rows.length > 0 || g.key !== "closed_out");
  const ids = [...new Set(sorted.map((v) => v.project_id))];
  const packages = sortPackages(ids.map((id) => projects.get(id)).filter((p): p is Project => !!p)).map((project) => ({
    project,
    title: packageTitle(project),
    totals: totalsOf(sorted.filter((v) => v.project_id === project.id)),
  }));
  const statuses = VO_BUCKETS.map((bucket) => ({ bucket, totals: totalsOf(sorted.filter((v) => voBucket(v) === bucket)) }));
  const ref = sorted.filter((v) => /^reference/i.test(v.prepared_by ?? "") || (!v.prepared_by && voBucket(v) === "reference"));
  const rest = sorted.filter((v) => !isNorthcroft(v) && !ref.includes(v));
  const preparedBy = [
    { label: "Northcroft QS – assessed or in hand", totals: totalsOf(mine) },
    { label: "Salam – proposals and open instructions", totals: totalsOf(rest) },
    { label: "Reference – appointment and tender basis", totals: totalsOf(ref) },
  ];
  return { qs, qsTotals: totalsOf(mine), packages, statuses, preparedBy, all: totalsOf(sorted) };
}

/* ------------------------------------------------------------------ search and files */

/** Everything a search can match: references, subject, scope, remarks, each revision's words. */
export function voSearchText(v: Variation, project?: Pick<Project, "name" | "code"> | null): string {
  const rounds = (v.submissions ?? []).map((x) => [x.rev, x.sent_note, x.response].filter(Boolean).join(" ")).join(" ");
  return [v.vo_number, v.log_ref, v.title, v.scope, v.scope_changes, v.description, v.qs_remarks, v.log_status, v.prepared_by, v.ecjv_summary, v.explanation, v.change_type, v.email_record, v.notes, project?.name, project?.code, rounds]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

/** True when every word typed is found somewhere in the VO. */
export function voMatches(v: Variation, project: Pick<Project, "name" | "code"> | null | undefined, q: string): boolean {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const text = voSearchText(v, project);
  return words.every((w) => text.includes(w));
}

/** How many files and links each VO has (its revisions' and its supporting ones). */
export function useVoFileCounts() {
  return useQuery({
    // Starts with the table names so live changes and uploads refresh it.
    queryKey: ["attachments", "vo-counts"],
    queryFn: async () => {
      const [files, links] = await Promise.all([
        supabase.from("attachments").select("id, variation_id").not("variation_id", "is", null),
        supabase.from("drive_links").select("id, variation_id").not("variation_id", "is", null).is("removed_at", null),
      ]);
      if (files.error) throw files.error;
      if (links.error) throw links.error;
      const out = new Map<string, number>();
      for (const r of [...(files.data ?? []), ...(links.data ?? [])] as { variation_id: string | null }[]) {
        if (r.variation_id) out.set(r.variation_id, (out.get(r.variation_id) ?? 0) + 1);
      }
      return out;
    },
    staleTime: 30_000,
  });
}
