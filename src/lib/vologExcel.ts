// The VO log as an Excel file in the layout of the team's EI & VO tracker: a Summary sheet (Northcroft
// QS progress, package summary, status summary, prepared by), a register sheet per package with the
// tracker's column groups, the ECJV Correspondence log and the Variation Explanation sheet. Same
// headings, colours, fonts and A3 page setup as the tracker, so it can be sent as it is, and the
// upload (vologImport.ts) reads it back by those headings.
import type { Cell, Workbook, Worksheet } from "exceljs";
import { fmtDate, todayISO } from "./time";
import type { Project, Variation } from "./types";
import { VO_BUCKET, VO_PACKAGES, daysLate, isNorthcroft, keyDate, sortPackages, sortVos, totalsOf, voRef, voRounds, voStatusText, voSummary, type Totals } from "./volog";

export const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/* The tracker's own colours and formats. */
const NAVY = "FF0D1B3D";
const INK = "FF0B215B";
const SAND = "FFD9CBA3";
const SAND_SOFT = "FFF2EEE3";
const PAPER = "FFFCFAF5";
const BAND = "FFF6F8FC";
const ROW = "FFFBFCFE";
const WHITE = "FFFFFFFF";
const LINE = { style: "thin" as const, color: { argb: "FFA6B0C9" } };
const BOX = { top: LINE, left: LINE, bottom: LINE, right: LINE };
const GROUP_FILL = { details: NAVY, time: "FF4A5A30", salam: "FF006D5B", ecjv: "FF0D244D", value: "FF852E47", email: NAVY } as const;
const GROUP_LABEL = { details: "INSTRUCTION DETAILS", time: "TIME BAR", salam: "SALAM SUBMISSIONS", ecjv: "ECJV REVIEW", value: "VALUATION & STATUS", email: "EMAIL RECORD" } as const;
const MONEY = '[$⃁-401]\\ #,##0.00_);[$⃁-401]\\ \\(#,##0.00\\);"-"_)';
const DATE = "d-mmm-yy";
const DAYS = '#,##0;\\(#,##0\\);"-"';
const TEXT_FONT = "Aptos";
const HEAD_FONT = "Book Antiqua";

type Group = keyof typeof GROUP_FILL;
type Kind = "sr" | "text" | "long" | "date" | "money" | "days" | "center" | "remark";
interface Col {
  group: Group;
  header: string;
  kind: Kind;
  width: number;
  value: (v: Variation) => string | number | Date | null;
}

/** A plain date ("2026-10-20") as an Excel date. */
const asDate = (iso: string | null | undefined): Date | null => {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return null;
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};
const sentOf = (r: { sent: string | null; sent_note: string | null } | null) => (r ? asDate(r.sent) ?? r.sent_note ?? null : null);
const repliedOf = (r: { response_on: string | null; response_on_note?: string | null } | null) => (r ? asDate(r.response_on) ?? r.response_on_note ?? null : null);

/** The register's columns, in the tracker's order. Received Date and Email Record show when used. */
export function registerColumns(rows: Variation[]): Col[] {
  const received = rows.some((v) => v.received_date);
  const email = rows.some((v) => v.email_record);
  const cols: Col[] = [
    { group: "details", header: "Sr.", kind: "sr", width: 5.5, value: (v) => v.log_sr ?? null },
    { group: "details", header: "Reference No.", kind: "center", width: 15.5, value: (v) => voRef(v) },
    { group: "details", header: "Subject / Description", kind: "long", width: 34, value: (v) => v.title },
    { group: "details", header: "Scope", kind: "long", width: 26, value: (v) => v.scope ?? null },
    { group: "details", header: "Scope of Work / Changes", kind: "long", width: 30, value: (v) => v.scope_changes ?? null },
    { group: "time", header: "EI Date", kind: "date", width: 11.5, value: (v) => asDate(v.instruction_date) },
  ];
  if (received) cols.push({ group: "time", header: "Received Date", kind: "date", width: 12.3, value: (v) => asDate(v.received_date) });
  cols.push(
    { group: "time", header: "Due Date (35 Days)", kind: "date", width: 12, value: (v) => asDate(v.contract_due) },
    { group: "salam", header: "1st Sub. Date", kind: "date", width: 12.3, value: (v) => sentOf(voRounds(v).first) },
    { group: "salam", header: "2nd Sub. Date", kind: "date", width: 12.3, value: (v) => sentOf(voRounds(v).second) },
    { group: "salam", header: "3rd Sub. Date", kind: "date", width: 12.3, value: (v) => sentOf(voRounds(v).third) },
    { group: "salam", header: "Latest Revised Sub. Date", kind: "date", width: 12.5, value: (v) => sentOf(voRounds(v).latest) },
    { group: "salam", header: "Days Late", kind: "days", width: 8, value: (v) => daysLate(v) },
    { group: "ecjv", header: "ECJV R1 Date", kind: "date", width: 12.5, value: (v) => repliedOf(voRounds(v).first) },
    { group: "ecjv", header: "ECJV R2 Date", kind: "date", width: 11, value: (v) => repliedOf(voRounds(v).second) },
    { group: "ecjv", header: "ECJV Response (Summary)", kind: "long", width: 40, value: (v) => v.ecjv_summary ?? null },
    { group: "value", header: "Amount", kind: "money", width: 19.4, value: (v) => v.submitted_value },
    { group: "value", header: "Expected Completion", kind: "date", width: 12, value: (v) => asDate(v.expected_completion) },
    { group: "value", header: "Status", kind: "center", width: 15, value: (v) => voStatusText(v) },
    { group: "value", header: "Prepared By", kind: "center", width: 15.5, value: (v) => v.prepared_by ?? null },
    { group: "value", header: "QS Remarks", kind: "remark", width: 30, value: (v) => v.qs_remarks ?? null },
  );
  if (email) cols.push({ group: "email", header: "Email Record", kind: "long", width: 40, value: (v) => v.email_record ?? null });
  return cols;
}

const asAt = () => `As at ${fmtDate(todayISO(), { day: "numeric", month: "long", year: "numeric" })}`;
const upperName = (name: string) => (/^hoas$/i.test(name.trim()) ? "HOUSE OF AL SAUD (HOAS)" : name.trim().toUpperCase());

function paint(cell: Cell, o: { fill?: string; bold?: boolean; italic?: boolean; color?: string; font?: string; size?: number; h?: "left" | "center" | "right"; wrap?: boolean; fmt?: string; box?: boolean }) {
  cell.font = { name: o.font ?? TEXT_FONT, size: o.size ?? 11, bold: o.bold, italic: o.italic, color: { argb: o.color ?? "FF000000" } };
  if (o.fill) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: o.fill } };
  cell.alignment = { vertical: "middle", horizontal: o.h ?? "left", wrapText: o.wrap };
  if (o.fmt) cell.numFmt = o.fmt;
  if (o.box !== false) cell.border = BOX;
}

/** The two title rows every sheet of the tracker opens with. */
function titles(ws: Worksheet, last: number, title: string, sub: string) {
  ws.mergeCells(1, 1, 1, last);
  ws.getCell(1, 1).value = title;
  paint(ws.getCell(1, 1), { fill: NAVY, bold: true, color: WHITE, font: HEAD_FONT, size: 14, h: "center", box: false });
  ws.getRow(1).height = 26;
  ws.mergeCells(2, 1, 2, last);
  ws.getCell(2, 1).value = sub;
  paint(ws.getCell(2, 1), { fill: SAND, bold: true, h: "center", box: false });
  ws.getRow(2).height = 20;
}

/** A3, page break preview at 100% with the gridlines on, the headings repeated on every page. */
function sheetOptions(freezeRows: number, freezeCols: number, landscape: boolean) {
  return {
    views: [{ state: "frozen" as const, ySplit: freezeRows, xSplit: freezeCols, style: "pageBreakPreview" as const, zoomScale: 100, zoomScaleNormal: 100, showGridLines: true }],
    // 8 is A3 (the library only names a few sizes).
    pageSetup: { paperSize: 8 as never, orientation: landscape ? ("landscape" as const) : ("portrait" as const), fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.25, right: 0.25, top: 0.5, bottom: 0.5, header: 0.3, footer: 0.3 }, printTitlesRow: `1:${freezeRows}` },
  };
}

function writeValue(cell: Cell, val: string | number | Date | null, kind: Kind, fill: string) {
  cell.value = val === "" ? null : val;
  const isDate = val instanceof Date;
  paint(cell, {
    fill,
    italic: kind === "remark",
    h: kind === "money" ? "right" : kind === "long" || kind === "remark" || kind === "text" ? "left" : "center",
    wrap: kind === "long" || kind === "remark" || kind === "text" || kind === "center",
    fmt: kind === "money" ? MONEY : isDate ? DATE : kind === "days" ? DAYS : undefined,
  });
}

/** One package's register, like the tracker's package sheets. */
function addRegister(wb: Workbook, name: string, project: Project, rows: Variation[]) {
  const cols = registerColumns(rows);
  const ws = wb.addWorksheet(name, sheetOptions(5, 3, true));
  ws.columns = cols.map((c) => ({ width: c.width }));
  const pkg = VO_PACKAGES.find((p) => p.name.toLowerCase() === project.name.trim().toLowerCase());
  titles(
    ws,
    cols.length,
    `KSKD PROJECT – ${upperName(project.name)} ENGINEERING INSTRUCTIONS & VARIATION ORDERS TRACKER`,
    `${pkg?.sheetTitle ?? project.name}  |  QS Status Register  |  ${asAt()}`,
  );
  // The group band over the headings.
  let start = 0;
  while (start < cols.length) {
    let end = start;
    while (end + 1 < cols.length && cols[end + 1].group === cols[start].group) end++;
    if (end > start) ws.mergeCells(4, start + 1, 4, end + 1);
    ws.getCell(4, start + 1).value = GROUP_LABEL[cols[start].group];
    for (let c = start; c <= end; c++) paint(ws.getCell(4, c + 1), { fill: GROUP_FILL[cols[start].group], bold: true, color: WHITE, h: "center" });
    start = end + 1;
  }
  ws.getRow(4).height = 20;
  cols.forEach((c, i) => {
    ws.getCell(5, i + 1).value = c.header;
    paint(ws.getCell(5, i + 1), { fill: GROUP_FILL[c.group], bold: true, color: WHITE, h: "center", wrap: true });
  });
  ws.getRow(5).height = 49;
  rows.forEach((v, r) => {
    const fill = r % 2 ? ROW : WHITE;
    cols.forEach((c, i) => writeValue(ws.getCell(6 + r, i + 1), c.value(v), c.kind, fill));
  });
  // "TOTAL – KSU" with the amount, like the tracker's last row.
  const tr = 6 + rows.length;
  const amount = cols.findIndex((c) => c.header === "Amount") + 1;
  cols.forEach((_c, i) => paint(ws.getCell(tr, i + 1), { fill: NAVY, bold: true, color: WHITE, h: i + 1 === amount ? "right" : "left", fmt: i + 1 === amount ? MONEY : undefined }));
  ws.getCell(tr, 3).value = `TOTAL – ${project.name.trim().toUpperCase()}`;
  ws.getCell(tr, amount).value = totalsOf(rows).net;
  ws.pageSetup.printArea = `A1:${ws.getColumn(cols.length).letter}${tr}`;
}

/** The Summary sheet. */
function addSummary(wb: Workbook, vos: Variation[], projects: Map<string, Project>) {
  const s = voSummary(vos, projects);
  const ws = wb.addWorksheet("Summary", sheetOptions(8, 0, false));
  ws.columns = [11.5, 50, 11.5, 14, 11.5, 7.5, 19.4, 15.7, 19.4].map((width) => ({ width }));
  const names = s.packages.map((p) => p.project.name);
  titles(ws, 9, "KSKD PROJECT – ENGINEERING INSTRUCTIONS & VARIATION ORDERS", `QS Status Summary  |  ${names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0] ?? "All packages"}  |  ${asAt()}`);
  const info: [string, string | Date][] = [
    ["Project", "KSKD Project – Fit-Out Works Packages"],
    ["Parties", "Main Contractor: ECJV  |  Subcontractor: Salam Enterprises Ltd."],
    ["Date", asDate(todayISO())!],
  ];
  info.forEach(([k, v], i) => {
    ws.getCell(4 + i, 1).value = k;
    paint(ws.getCell(4 + i, 1), { fill: PAPER, bold: true, color: NAVY, h: "right" });
    ws.mergeCells(4 + i, 2, 4 + i, 9);
    ws.getCell(4 + i, 2).value = v;
    paint(ws.getCell(4 + i, 2), { fill: PAPER, fmt: v instanceof Date ? DATE : undefined });
  });
  ["Ref.", "Description", "Package", "Status", "Key Date", "Items", "Addition Amount", "Omission Amount", "Net Amount"].forEach((h, i) => {
    ws.getCell(8, i + 1).value = h;
    paint(ws.getCell(8, i + 1), { fill: NAVY, bold: true, color: WHITE, h: "center", wrap: true });
  });
  ws.getRow(8).height = 34;
  let r = 9;
  const section = (letter: string, label: string) => {
    ws.getCell(r, 1).value = letter;
    ws.mergeCells(r, 2, r, 9);
    ws.getCell(r, 2).value = label;
    paint(ws.getCell(r, 1), { fill: SAND_SOFT, bold: true, color: NAVY, font: HEAD_FONT, h: "center" });
    paint(ws.getCell(r, 2), { fill: SAND_SOFT, bold: true, color: NAVY, font: HEAD_FONT });
    r++;
  };
  const amounts = (t: Totals, o: { bold?: boolean; color?: string; fill?: string }) => {
    ws.getCell(r, 6).value = t.items;
    paint(ws.getCell(r, 6), { ...o, h: "center" });
    [t.addition || null, t.omission || null, t.net].forEach((val, i) => {
      ws.getCell(r, 7 + i).value = val;
      paint(ws.getCell(r, 7 + i), { ...o, h: "right", fmt: MONEY });
    });
  };
  const totalRow = (label: string, t: Totals, grand = false) => {
    for (let c = 1; c <= 5; c++) paint(ws.getCell(r, c), { fill: grand ? NAVY : WHITE, bold: true, color: grand ? WHITE : INK, wrap: true });
    ws.getCell(r, 2).value = label;
    amounts({ ...t, addition: t.addition, omission: t.omission }, { bold: true, color: grand ? WHITE : INK, fill: grand ? NAVY : WHITE });
    r++;
  };
  const line = (cells: (string | Date | null)[], t: Totals) => {
    cells.forEach((val, i) => {
      ws.getCell(r, i + 1).value = val;
      paint(ws.getCell(r, i + 1), { fill: WHITE, h: i === 1 ? "left" : "center", wrap: i === 1, fmt: val instanceof Date ? DATE : undefined });
    });
    amounts(t, { fill: WHITE });
    r++;
  };

  section("A", "NORTHCROFT QS PROGRESS");
  s.qs.forEach((g, i) => {
    ws.getCell(r, 1).value = `A.${i + 1}`;
    ws.mergeCells(r, 2, r, 9);
    ws.getCell(r, 2).value = g.label;
    paint(ws.getCell(r, 1), { fill: BAND, bold: true, color: INK, font: HEAD_FONT, h: "center" });
    paint(ws.getCell(r, 2), { fill: BAND, bold: true, color: INK, font: HEAD_FONT });
    r++;
    for (const v of g.rows) {
      line([voRef(v), v.scope_changes || v.title, projects.get(v.project_id)?.name ?? "", voStatusText(v), asDate(keyDate(v))], totalsOf([v]));
    }
    totalRow(`Total – ${g.label}`, g.totals);
    r++;
  });
  totalRow("TOTAL – NORTHCROFT QS", s.qsTotals, true);
  r++;
  section("B", "PACKAGE SUMMARY");
  s.packages.forEach((p, i) => line([String(i + 1), p.title, null, null, null], p.totals));
  totalRow("TOTAL – ALL PACKAGES", s.all, true);
  r++;
  section("C", "STATUS SUMMARY – ALL PACKAGES");
  s.statuses.forEach((b, i) => line([String(i + 1), VO_BUCKET[b.bucket].long, null, null, null], b.totals));
  totalRow("TOTAL – ALL STATUSES", s.all, true);
  r++;
  section("D", "PREPARED BY");
  s.preparedBy.forEach((p, i) => line([String(i + 1), p.label, null, null, null], p.totals));
  totalRow("TOTAL BY RESPONSIBILITY", s.all, true);
  ws.pageSetup.printArea = `A1:I${r - 1}`;
}

/** ECJV's replies in full, by package: the tracker's ECJV Correspondence sheet. */
function addCorrespondence(wb: Workbook, vos: Variation[], projects: Map<string, Project>) {
  const ws = wb.addWorksheet("ECJV Correspondence", sheetOptions(4, 3, true));
  ws.columns = [6, 17, 32, 11, 12.5, 90, 11, 12.5, 60, 18].map((width) => ({ width }));
  titles(ws, 10, "KSKD PROJECT – ECJV CORRESPONDENCE AND RESPONSE LOG", `ECJV Responses to Salam Submissions  |  Linked to the Package Trackers  |  ${asAt()}`);
  ["Sr.", "Reference No.", "Subject / Description", "1st Sub. Date", "ECJV R1 Date", "ECJV Response Details – 1", "2nd Sub. Date", "ECJV R2 Date", "ECJV Response Details – 2", "Status"].forEach((h, i) => {
    ws.getCell(4, i + 1).value = h;
    paint(ws.getCell(4, i + 1), { fill: NAVY, bold: true, color: WHITE, h: "center", wrap: true });
  });
  ws.getRow(4).height = 34;
  let r = 5;
  let letter = 0;
  const ids = [...new Set(vos.map((v) => v.project_id))];
  for (const p of sortPackages(ids.map((id) => projects.get(id)).filter((x): x is Project => !!x))) {
    const list = vos.filter((v) => v.project_id === p.id && hasReply(v));
    if (!list.length) continue;
    ws.getCell(r, 1).value = String.fromCharCode(65 + letter++);
    ws.mergeCells(r, 2, r, 10);
    ws.getCell(r, 2).value = upperName(p.name);
    paint(ws.getCell(r, 1), { fill: SAND_SOFT, bold: true, color: NAVY, font: HEAD_FONT, h: "center" });
    paint(ws.getCell(r, 2), { fill: SAND_SOFT, bold: true, color: NAVY, font: HEAD_FONT, h: "center" });
    r++;
    for (const v of list) {
      const { first, second } = voRounds(v);
      const vals: (string | Date | null)[] = [v.log_sr ?? null, voRef(v), v.title, sentOf(first), repliedOf(first), first?.response ?? null, sentOf(second), repliedOf(second), second?.response ?? null, voStatusText(v)];
      vals.forEach((val, i) => {
        ws.getCell(r, i + 1).value = val;
        paint(ws.getCell(r, i + 1), { fill: WHITE, h: i === 2 || i === 5 || i === 8 ? "left" : "center", wrap: true, fmt: val instanceof Date ? DATE : undefined });
      });
      r++;
    }
    r++;
  }
  ws.pageSetup.printArea = `A1:J${Math.max(5, r - 2)}`;
}

/** A VO that ECJV has answered (a reply or a reply date on the 1st or 2nd submission). */
export function hasReply(v: Pick<Variation, "submissions">): boolean {
  const { first, second } = voRounds(v);
  return [first, second].some((x) => !!x && !!(x.response || x.response_on || x.response_on_note));
}
/** A VO with an entry on the Variation Explanation sheet. */
export const hasExplanation = (v: Pick<Variation, "explanation" | "change_type" | "prepared_by" | "log_status" | "status">) => !!(v.explanation || v.change_type);

/** What each variation covers: the tracker's Variation Explanation sheet. */
function addExplanations(wb: Workbook, vos: Variation[], projects: Map<string, Project>) {
  const ws = wb.addWorksheet("Variation Explanation", sheetOptions(4, 0, false));
  ws.columns = [6, 12, 16, 88, 22, 20].map((width) => ({ width }));
  titles(ws, 6, "KSKD PROJECT – VARIATION EXPLANATION SHEET", `What Each Variation with Northcroft QS Covers  |  ${asAt()}`);
  ["Sr.", "Package", "Reference No.", "Description of the Variation", "Type of Change", "Status"].forEach((h, i) => {
    ws.getCell(4, i + 1).value = h;
    paint(ws.getCell(4, i + 1), { fill: INK, bold: true, color: WHITE, h: "center", wrap: true });
  });
  ws.getRow(4).height = 34;
  const list = vos.filter((v) => hasExplanation(v) || isNorthcroft(v));
  list.forEach((v, i) => {
    const vals = [i + 1, projects.get(v.project_id)?.name ?? "", voRef(v), v.explanation ?? v.scope_changes ?? null, v.change_type ?? null, voStatusText(v)];
    vals.forEach((val, c) => {
      ws.getCell(5 + i, c + 1).value = val;
      paint(ws.getCell(5 + i, c + 1), { fill: WHITE, h: c === 3 ? "left" : "center", wrap: true });
    });
  });
  ws.pageSetup.printArea = `A1:F${Math.max(5, 4 + list.length)}`;
}

/** Sheet names: 31 characters at most, no \ / ? * [ ] :, and each one different. */
function sheetName(name: string, used: Set<string>) {
  const base = name.replace(/[\\/?*[\]:]/g, " ").replace(/\s+/g, " ").trim().slice(0, 31) || "Project";
  let out = base;
  for (let i = 2; used.has(out.toLowerCase()); i++) out = `${base.slice(0, 28)} ${i}`;
  used.add(out.toLowerCase());
  return out;
}

/** Builds the tracker workbook for these VOs (already filtered). */
export async function buildVoLogWorkbook(rows: Variation[], projects: Map<string, Project>): Promise<Blob> {
  const mod = await import("exceljs");
  const ExcelJS = ((mod as unknown as { default?: typeof mod }).default ?? mod) as typeof mod;
  const wb = new ExcelJS.Workbook();
  wb.creator = "QS Team";
  wb.created = new Date();
  const sorted = sortVos(rows, projects);
  const used = new Set<string>(["summary", "ecjv correspondence", "variation explanation"]);
  addSummary(wb, sorted, projects);
  const ids = [...new Set(sorted.map((v) => v.project_id))];
  for (const p of sortPackages(ids.map((id) => projects.get(id)).filter((x): x is Project => !!x))) {
    addRegister(wb, sheetName(p.name, used), p, sorted.filter((v) => v.project_id === p.id));
  }
  addCorrespondence(wb, sorted, projects);
  addExplanations(wb, sorted, projects);
  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], { type: XLSX_MIME });
}

/** "KSKD_EI_VO_Tracker_01Dec26.xlsx", the way the team names it. */
export const voLogFileName = () => `KSKD_EI_VO_Tracker_${fmtDate(todayISO(), { day: "2-digit", month: "short", year: "2-digit" }).replace(/\s+/g, "")}.xlsx`;

/** Saves the file on this device. */
export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

