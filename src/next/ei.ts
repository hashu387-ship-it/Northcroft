// The sorting behind an EI's page: which folder a file is in, what went in with each submission, and
// its history in one list. No imports beyond types, so it can be tested alone.
import type { Activity, Attachment, VoSubmission } from "../lib/types";

export type Place = "docs" | "work" | "sent";
export const PLACE: Record<Place, { name: string; about: string }> = {
  docs: { name: "EI documents", about: "What we received: the EI, drawings and letters" },
  work: { name: "Working", about: "BOQs, take-offs and drafts" },
  sent: { name: "Submitted", about: "What went in, and ECJV's replies" },
};

export const isKept = (a: Pick<Attachment, "variation_id" | "vo_round" | "vo_side">) => !!a.variation_id && !!a.vo_round && (a.vo_side ?? "sent") === "sent";

/** The newest version of each file, newest first. */
export function newest(list: Attachment[]): Attachment[] {
  const m = new Map<string, Attachment>();
  for (const a of list) {
    const k = a.version_of ?? a.id;
    const had = m.get(k);
    if (!had || a.version > had.version) m.set(k, a);
  }
  return [...m.values()].sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export interface EiFolders {
  docs: Attachment[];
  work: Attachment[];
  /** On its task or its submission: shown under Working, and can be chosen as sent. */
  other: Attachment[];
  sent: Attachment[];
}
export function foldersOf(variation: string, files: Attachment[]): EiFolders {
  const own = files.filter((a) => a.variation_id === variation);
  return {
    docs: newest(own.filter((a) => !a.vo_round && a.ei_folder !== "work")),
    work: newest(own.filter((a) => !a.vo_round && a.ei_folder === "work")),
    other: newest(files.filter((a) => a.variation_id !== variation)),
    sent: own.filter((a) => !!a.vo_round).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })),
  };
}

export interface SentGroup {
  key: string;
  rev: string | null;
  sent: string | null;
  files: Attachment[];
  replies: Attachment[];
}
/** Each submission with its files, the latest first. The latest shows even with none, so they can be chosen. */
export function sentGroups(rounds: VoSubmission[] | null | undefined, sent: Attachment[]): SentGroup[] {
  const list = (rounds ?? []).map((r, i) => ({ key: r.key ?? `n${i}`, rev: r.rev?.trim() || null, sent: r.sent, at: i }));
  list.sort((a, b) => (b.sent ?? "").localeCompare(a.sent ?? "") || b.at - a.at);
  const put = (key: string | null, known: Set<string>) => (a: Attachment) => (key ? a.vo_round === key : !known.has(a.vo_round!));
  const known = new Set(list.map((r) => r.key));
  const group = (key: string, rev: string | null, day: string | null, mine: Attachment[]): SentGroup => ({ key, rev, sent: day, files: mine.filter(isKept), replies: mine.filter((a) => !isKept(a)) });
  const out = list.map((r) => group(r.key, r.rev, r.sent, sent.filter(put(r.key, known))));
  const lost = sent.filter(put(null, known));
  return [...out.filter((g, i) => (i === 0 && g.sent) || g.files.length || g.replies.length), ...(lost.length ? [group("lost", null, null, lost)] : [])];
}

/* ---------------------------------------------------------------- history */

export interface Happening {
  id: string;
  at: string;
  who: string | null;
  text: string;
}
const day = (ts: string) => new Date(Date.parse(ts) + 3 * 3_600_000).toISOString().slice(0, 10);

/** Everything that happened to one EI, newest first. `words` turns a line of the record into a sentence. */
export function historyOf(o: { activity: Activity[]; files: Attachment[]; rounds: VoSubmission[] | null | undefined; variation: string; words: (a: Activity) => string }): Happening[] {
  const out: Happening[] = [];
  const acts = [...o.activity].sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id);
  // Moving it to 20, then 30, then 40 the same day is one step: where it ended. The task's own To do and
  // In progress follow the percentage, so they aren't told as well.
  const moved = new Set<string>();
  const key = (a: Activity) => [a.actor_id, a.entity_id, day(a.created_at)].join("|");
  const movers = new Set(acts.filter((a) => a.action === "progress").map(key));
  for (const a of acts) {
    if (a.entity === "task" && a.action === "status" && ["todo", "in_progress"].includes(String(a.details.to)) && movers.has(key(a))) continue;
    if (a.action === "progress") {
      if (moved.has(key(a))) continue;
      moved.add(key(a));
    }
    out.push({ id: `a${a.id}`, at: a.created_at, who: a.actor_id, text: lineOf(a) ?? o.words(a) });
  }
  // Files, a day's worth from one person on one line.
  const bunch = new Map<string, Attachment[]>();
  for (const f of o.files) {
    if (f.variation_id !== o.variation) continue;
    const place = isKept(f) ? `kept ${f.vo_round}` : f.vo_round ? "reply" : f.ei_folder === "work" ? "work" : "docs";
    const k = [f.uploaded_by, day(f.created_at), place, f.version > 1 ? f.id : ""].join("|");
    bunch.set(k, [...(bunch.get(k) ?? []), f]);
  }
  for (const [k, list] of bunch) {
    const [who, , place] = k.split("|");
    const one = list.length === 1 ? list[0].name.split("/").pop()! : `${list.length} files`;
    const at = list.reduce((x, f) => (f.created_at > x ? f.created_at : x), "");
    const text = list[0].version > 1 && place !== "reply" && !place.startsWith("kept")
      ? `saved version ${list[0].version} of a file in ${PLACE[place as Place].name}: ${one}`
      : place.startsWith("kept") ? `put ${one} in Submitted` : place === "reply" ? `added ${one} from ECJV` : `added ${one} to ${PLACE[place as Place].name}`;
    out.push({ id: `f${list[0].id}`, at, who: who && who !== "null" ? who : null, text });
  }
  // Submissions the record doesn't have: from Excel, or typed in the log.
  const marked = new Set(acts.filter((a) => a.entity === "variation" && a.action === "status" && a.details.to === "evaluation").map((a) => day(a.created_at)));
  for (const [i, r] of (o.rounds ?? []).entries()) {
    if (r.sent && !marked.has(r.sent)) out.push({ id: `r${r.key ?? i}`, at: `${r.sent}T09:00:00Z`, who: null, text: `Submitted${r.rev?.trim() ? `, ${r.rev.trim()}` : ""}` });
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}

/** The lines this page says in its own words; the rest are said as on the task and project pages. */
function lineOf(a: Activity): string | null {
  const d = a.details as Record<string, unknown>;
  if (a.entity !== "variation") return null;
  if (a.action === "status" && d.to === "evaluation") return "marked it as submitted";
  if (a.action === "status" && d.from === "evaluation" && d.to !== "approved" && d.to !== "agreed" && d.to !== "closed") return "opened it again";
  if (a.action === "status" && d.to === "recommended") return "got it ready to submit";
  if (a.action === "status" && d.to === "requested") return "started preparing it";
  if (a.action === "created") return "added it to the VO log";
  if (a.action === "values") return "changed its amounts in the VO log";
  if (a.action === "file_moved") return `moved ${d.name} to ${d.folder === "work" ? "Working" : "EI documents"}`;
  if (a.action === "file_removed") return d.folder === "sent" ? `took ${d.name} off Submitted` : `deleted ${d.name}`;
  return null;
}
