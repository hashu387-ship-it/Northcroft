// Reads a progress tracker out of an Excel workbook.
//
// The table is found by its headings, not fixed cells: a heading row with the package (or item)
// names and an Overall column, and above it the zones (floors or areas), each over a "Name" and a
// "%" column. Percentages are Excel's own, as the sheet shows them; nothing is worked out again.
import * as XLSX from "./xlsx.ts";

type Cell = XLSX.CellObject | undefined;
export type ZoneCell = { who: string | null; pct: number | null; na: boolean };
export type Pkg = { no: string | null; name: string; assigned: string | null; cells: (ZoneCell | null)[]; overall: number | null; overall_na: boolean; remarks: string | null };
export type Person = { name: string; items: { pkg: string; zone: string | null; pct: number | null; na: boolean }[]; done: number; going: number; todo: number };
export type Snapshot = {
  v: 1;
  heading: string | null;
  sheet: string;
  zones: string[];
  zone_totals: (number | null)[];
  overall: number | null;
  packages: Pkg[];
  people: Person[];
  counts: { packages: number; done: number; going: number; todo: number; na: number };
};

const NA = /^(n\/?a|na|not applicable|-|–|—)$/i;
const round = (n: number) => Math.round(n * 100) / 100;

function text(c: Cell): string {
  if (!c || c.v == null) return "";
  return String(c.w ?? c.v).replace(/\s+/g, " ").trim();
}

/** A percentage as the sheet shows it (80% is 80), or blank, or not applicable. */
function pctOf(c: Cell): { pct: number | null; na: boolean } {
  if (!c || c.v == null || c.v === "") return { pct: null, na: false };
  if (c.t === "n" && typeof c.v === "number" && Number.isFinite(c.v)) {
    const shownAsPercent = String(c.z ?? "").includes("%");
    return { pct: round(shownAsPercent || Math.abs(c.v) <= 1 ? c.v * 100 : c.v), na: false };
  }
  const s = text(c);
  if (NA.test(s)) return { pct: null, na: true };
  const m = s.replace(/,/g, "").match(/^(-?\d+(?:\.\d+)?)\s*(%?)$/);
  if (m) {
    const n = Number(m[1]);
    return { pct: round(m[2] || Math.abs(n) > 1 ? n : n * 100), na: false };
  }
  return { pct: null, na: false };
}

function parseSheet(ws: XLSX.WorkSheet, sheet: string): Snapshot | null {
  if (!ws["!ref"]) return null;
  const range = XLSX.utils.decode_range(ws["!ref"]);
  const lastRow = Math.min(range.e.r, range.s.r + 600);
  const lastCol = Math.min(range.e.c, range.s.c + 80);
  const at = (r: number, c: number): Cell => (c < 0 ? undefined : (ws[XLSX.utils.encode_cell({ r, c })] as Cell));
  const t = (r: number, c: number) => text(at(r, c));

  // The heading row: one cell names the package (or item), another the overall figure.
  let H = -1;
  for (let r = range.s.r; r <= Math.min(lastRow, range.s.r + 30) && H < 0; r++) {
    let named = false, overall = false, filled = 0;
    for (let c = range.s.c; c <= lastCol; c++) {
      const v = t(r, c);
      if (!v) continue;
      filled++;
      if (/\b(package|description|activity|scope|trade|element)\b/i.test(v)) named = true;
      else if (/\b(overall|total)\b/i.test(v)) overall = true;
    }
    if (named && overall && filled >= 3) H = r;
  }
  if (H < 0) return null;

  const find = (re: RegExp, from = range.s.c, skip: number[] = []) => {
    for (let c = from; c <= lastCol; c++) if (!skip.includes(c) && re.test(t(H, c))) return c;
    return -1;
  };
  const nameCol = find(/\b(package|description|activity|scope|trade|element)\b/i);
  const noCol = (() => {
    for (let c = range.s.c; c < nameCol; c++) if (/^(no\.?|#|s\.?\s?no\.?|sr\.?\s?no\.?|item(\s?no\.?)?|ref\.?|code)$/i.test(t(H, c))) return c;
    return -1;
  })();
  const overallCol = find(/\b(overall|total)\b/i, nameCol + 1);
  const remarksCol = find(/remark|comment|note/i, nameCol + 1);
  const assignedCol = find(/assigned|responsible|owner/i, nameCol + 1);
  const endCol = overallCol >= 0 ? overallCol : remarksCol >= 0 ? remarksCol : lastCol + 1;

  // Zones (floors or areas): names in the row above the headings, each over its own columns.
  const zoneStarts: number[] = [];
  if (H - 1 >= range.s.r) {
    for (let c = nameCol + 1; c < endCol; c++) if (c !== assignedCol && c !== remarksCol && t(H - 1, c)) zoneStarts.push(c);
  }
  type Zone = { name: string; pctCol: number; whoCol: number };
  const zones: Zone[] = [];
  zoneStarts.forEach((start, i) => {
    const stop = Math.min(zoneStarts[i + 1] ?? endCol, endCol, start + 4);
    const cols = Array.from({ length: stop - start }, (_, k) => start + k);
    let pctCol = cols.find((c) => /%|percent|progress|complete|status/i.test(t(H, c))) ?? -1;
    let whoCol = cols.find((c) => c !== pctCol && /name|\bby\b|assigned|\bqs\b|who|person|responsible/i.test(t(H, c))) ?? -1;
    if (pctCol < 0 && cols.length === 1) pctCol = cols[0];
    if (pctCol < 0 && cols.length === 2 && whoCol >= 0) pctCol = cols.find((c) => c !== whoCol)!;
    if (whoCol < 0 && cols.length === 2 && pctCol >= 0) whoCol = cols.find((c) => c !== pctCol)!;
    if (pctCol >= 0) zones.push({ name: t(H - 1, start), pctCol, whoCol });
  });
  if (!zones.length && overallCol < 0) return null;

  // The title above the table (the first words in the top rows).
  let heading: string | null = null;
  for (let r = range.s.r; r < H - (zones.length ? 1 : 0) && !heading; r++) {
    for (let c = range.s.c; c <= lastCol && !heading; c++) if (t(r, c)) heading = t(r, c);
  }

  const packages: Pkg[] = [];
  let zoneTotals: (number | null)[] = zones.map(() => null);
  let overall: number | null = null;
  let sawTotals = false;
  for (let r = H + 1; r <= lastRow; r++) {
    const label = [noCol, nameCol, range.s.c].map((c) => t(r, c)).find(Boolean) ?? "";
    if (/^(overall|total|grand total|project total)\b/i.test(label) || /overall progress/i.test(label)) {
      zoneTotals = zones.map((z) => pctOf(at(r, z.pctCol)).pct);
      overall = overallCol >= 0 ? pctOf(at(r, overallCol)).pct : null;
      sawTotals = true;
      continue;
    }
    const name = t(r, nameCol);
    if (!name) continue;
    if (sawTotals && !t(r, noCol)) continue;
    const cells = zones.map((z) => {
      const who = z.whoCol >= 0 ? t(r, z.whoCol) : "";
      const p = pctOf(at(r, z.pctCol));
      if (!who && p.pct == null && !p.na) return null;
      return { who: who && !NA.test(who) ? who : null, pct: p.pct, na: p.na || NA.test(who) };
    });
    const o = overallCol >= 0 ? pctOf(at(r, overallCol)) : { pct: null, na: false };
    const assigned = assignedCol >= 0 ? t(r, assignedCol) : "";
    packages.push({
      no: noCol >= 0 ? t(r, noCol) || null : null,
      name,
      assigned: assigned && !NA.test(assigned) ? assigned : null,
      cells,
      overall: o.pct,
      overall_na: o.na,
      remarks: remarksCol >= 0 ? t(r, remarksCol) || null : null,
    });
  }
  if (!packages.length) return null;

  // Who has what: each person's packages and floors, with the sheet's own figures.
  const people = new Map<string, Person>();
  const person = (raw: string) => {
    const name = raw.replace(/\s+/g, " ").trim();
    const key = name.toLowerCase();
    if (!people.has(key)) people.set(key, { name, items: [], done: 0, going: 0, todo: 0 });
    return people.get(key)!;
  };
  const tally = (p: Person, pct: number | null, na: boolean) => {
    if (na) return;
    if (pct != null && pct >= 100) p.done++;
    else if (pct != null && pct > 0) p.going++;
    else p.todo++;
  };
  for (const pkg of packages) {
    const named = pkg.cells.some((c) => c?.who);
    pkg.cells.forEach((c, i) => {
      if (!c?.who) return;
      const p = person(c.who);
      p.items.push({ pkg: pkg.name, zone: zones[i].name, pct: c.pct, na: c.na });
      tally(p, c.pct, c.na);
    });
    if (!named && pkg.assigned) {
      for (const who of pkg.assigned.split(/\s*(?:,|&|\/| and )\s*/i).filter(Boolean)) {
        const p = person(who);
        p.items.push({ pkg: pkg.name, zone: null, pct: pkg.overall, na: pkg.overall_na });
        tally(p, pkg.overall, pkg.overall_na);
      }
    }
  }

  const counts = { packages: packages.length, done: 0, going: 0, todo: 0, na: 0 };
  for (const p of packages) {
    if (p.overall_na) counts.na++;
    else if (p.overall != null && p.overall >= 100) counts.done++;
    else if (p.overall != null && p.overall > 0) counts.going++;
    else counts.todo++;
  }

  return {
    v: 1,
    heading,
    sheet,
    zones: zones.map((z) => z.name),
    zone_totals: zoneTotals,
    overall,
    packages,
    people: [...people.values()].sort((a, b) => a.name.localeCompare(b.name)),
    counts,
  };
}

/** The tracker in the workbook, or null when no sheet has a progress table. */
export function parseWorkbook(buf: ArrayBuffer): Snapshot | null {
  const wb = XLSX.read(new Uint8Array(buf));
  // A sheet named like a tracker first, then the rest in order.
  const names = [...wb.SheetNames].sort((a, b) => Number(/track|progress/i.test(b)) - Number(/track|progress/i.test(a)));
  for (const name of names) {
    const snap = parseSheet(wb.Sheets[name], name);
    if (snap) return snap;
  }
  return null;
}
