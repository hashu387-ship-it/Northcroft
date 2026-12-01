// The weekly summary as an Excel file: the team's week, what was finished, what is late, and the
// VO log's changes, one sheet each. Every sheet opens in Page Break Preview at 100% with gridlines.
import type { Profile, Project } from "./types";
import type { VoChange, WeekSummary } from "./weekSummary";
import { XLSX_MIME } from "./vologExcel";

const NAVY = "FF0D1B3D";
const SAND = "FFD9CBA3";
const LINE = "FFA6B0C9";
const hours = (secs: number) => Math.round((secs / 3600) * 100) / 100;
const asDate = (iso: string | null | undefined) => (iso ? new Date(`${iso.slice(0, 10)}T00:00:00Z`) : null);

export async function buildWeekWorkbook(
  w: WeekSummary,
  changes: VoChange[],
  label: string,
  people: (id: string | null | undefined) => Profile | undefined,
  projects: Map<string, Project>,
  names: (ids: string[]) => string,
): Promise<Blob> {
  const mod = await import("exceljs");
  const ExcelJS = ((mod as unknown as { default?: typeof mod }).default ?? mod) as typeof mod;
  const wb = new ExcelJS.Workbook();
  wb.creator = "QS Team";
  wb.created = new Date();
  const proj = (id: string | null) => (id ? projects.get(id)?.name ?? "" : "");

  type Col = { header: string; width: number; fmt?: string; right?: boolean };
  const sheet = (name: string, title: string, cols: Col[], landscape = true) => {
    const ws = wb.addWorksheet(name, { pageSetup: { paperSize: 9, orientation: landscape ? "landscape" : "portrait", fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 } } });
    ws.views = [{ state: "frozen", ySplit: 4, style: "pageBreakPreview", zoomScale: 100, zoomScaleNormal: 100, showGridLines: true }];
    const t = ws.addRow([title]);
    ws.mergeCells(1, 1, 1, cols.length);
    t.height = 26;
    t.getCell(1).font = { name: "Book Antiqua", bold: true, size: 14, color: { argb: "FFFFFFFF" } };
    t.getCell(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: NAVY } };
    t.getCell(1).alignment = { vertical: "middle", indent: 1 };
    const s = ws.addRow([label]);
    ws.mergeCells(2, 1, 2, cols.length);
    s.getCell(1).font = { name: "Aptos", size: 11, bold: true, color: { argb: NAVY } };
    s.getCell(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: SAND } };
    s.getCell(1).alignment = { vertical: "middle", indent: 1 };
    ws.addRow([]);
    const h = ws.addRow(cols.map((c) => c.header));
    h.height = 22;
    h.eachCell((c, i) => {
      c.font = { name: "Aptos", size: 11, bold: true, color: { argb: "FFFFFFFF" } };
      c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: NAVY } };
      c.alignment = { vertical: "middle", horizontal: cols[i - 1]?.right ? "right" : "left", wrapText: true };
      c.border = { top: { style: "thin", color: { argb: LINE } }, bottom: { style: "thin", color: { argb: LINE } }, left: { style: "thin", color: { argb: LINE } }, right: { style: "thin", color: { argb: LINE } } };
    });
    cols.forEach((c, i) => {
      const col = ws.getColumn(i + 1);
      col.width = c.width;
      if (c.fmt) col.numFmt = c.fmt;
    });
    ws.pageSetup.printTitlesRow = "1:4";
    const add = (values: unknown[], bold = false) => {
      const r = ws.addRow(values);
      r.eachCell({ includeEmpty: true }, (c, i) => {
        if (i > cols.length) return;
        c.font = { name: "Aptos", size: 11, bold };
        c.alignment = { vertical: "top", horizontal: cols[i - 1]?.right ? "right" : "left", wrapText: true };
        c.border = { top: { style: "thin", color: { argb: LINE } }, bottom: { style: "thin", color: { argb: LINE } }, left: { style: "thin", color: { argb: LINE } }, right: { style: "thin", color: { argb: LINE } } };
      });
      return r;
    };
    return { ws, add };
  };

  const team = sheet("Team", "QS TEAM – THE WEEK BY PERSON", [
    { header: "Person", width: 28 },
    { header: "Finished", width: 11, right: true },
    { header: "Handed in late", width: 13, right: true },
    { header: "Open now", width: 11, right: true },
    { header: "Late now", width: 11, right: true },
    { header: "Hours on tasks", width: 13, right: true, fmt: "0.00" },
    { header: "Days in", width: 10, right: true },
    { header: "On leave", width: 10, right: true },
    { header: "Absent", width: 10, right: true },
  ]);
  for (const p of w.people) team.add([p.person.full_name, p.finished, p.finishedLate, p.open, p.overdue, hours(p.secs), p.daysIn ?? "", p.leave ?? "", p.absent ?? ""]);
  team.add(["Team (each task counted once)", w.totals.finished, w.totals.finishedLate, w.totals.open, w.totals.overdue, hours(w.totals.secs), "", "", ""], true);

  const done = sheet("Finished", "TASKS FINISHED IN THE WEEK", [
    { header: "Task", width: 52 },
    { header: "Who", width: 26 },
    { header: "Project", width: 26 },
    { header: "Due", width: 12, fmt: "d-mmm-yy" },
    { header: "Handed in", width: 12, fmt: "d-mmm-yy" },
    { header: "Days late", width: 10, right: true },
  ]);
  for (const f of w.finished) done.add([f.task.title, names(f.task.assignees?.length ? f.task.assignees : f.task.assignee_id ? [f.task.assignee_id] : []), proj(f.task.project_id), asDate(f.task.due_date), asDate(f.on), f.lateBy || ""]);
  if (!w.finished.length) done.add(["Nothing was finished in this week.", "", "", "", "", ""]);

  const late = sheet("Late now", "OPEN TASKS PAST THEIR DUE DATE", [
    { header: "Task", width: 52 },
    { header: "Who", width: 26 },
    { header: "Project", width: 26 },
    { header: "Due", width: 12, fmt: "d-mmm-yy" },
    { header: "Days late", width: 10, right: true },
  ]);
  for (const l of w.late) late.add([l.task.title, names(l.task.assignees?.length ? l.task.assignees : l.task.assignee_id ? [l.task.assignee_id] : []), proj(l.task.project_id), asDate(l.task.due_date), l.days]);
  if (!w.late.length) late.add(["Nothing is late.", "", "", "", ""]);

  const vo = sheet("VO log", "VO LOG – CHANGES IN THE WEEK", [
    { header: "When", width: 12, fmt: "d-mmm-yy" },
    { header: "Package", width: 18 },
    { header: "Reference", width: 20 },
    { header: "What changed", width: 16 },
    { header: "Detail", width: 60 },
    { header: "By", width: 20 },
  ]);
  const KIND = { added: "Added", stage: "Stage moved", values: "Values changed" } as const;
  for (const c of changes) vo.add([asDate(c.at), proj(c.projectId), c.ref, KIND[c.kind], c.text, people(c.actor)?.short_name ?? ""]);
  if (!changes.length) vo.add(["", "", "", "", "Nothing in the VO log changed in this week.", ""]);

  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], { type: XLSX_MIME });
}
