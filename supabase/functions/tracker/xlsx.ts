// A small .xlsx reader: just the cell values and number formats the tracker needs.
//
// An .xlsx file is a zip of XML parts: the workbook (sheet names), one part per sheet (the cells),
// the shared strings (text used in cells) and the styles (which cells show as percentages).
// Formulas aren't worked out: Excel saves each formula's last result in the file, and that's read.
import { strFromU8, unzipSync } from "npm:fflate@0.8.2";

export type CellObject = { t: "s" | "n" | "b" | "e"; v: string | number | boolean; w?: string; z?: string };
export type WorkSheet = { [cell: string]: CellObject | string | undefined; "!ref"?: string };
export type WorkBook = { SheetNames: string[]; Sheets: Record<string, WorkSheet> };
type Range = { s: { r: number; c: number }; e: { r: number; c: number } };

const MAX_ROWS = 600;
const MAX_COLS = 120;

function decodeXml(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
    // Excel writes some characters as _xHHHH_ (a line break inside a cell is _x000D_ or similar).
    .replace(/_x([0-9a-f]{4})_/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
}

function attrs(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of tag.matchAll(/([\w:]+)\s*=\s*"([^"]*)"/g)) out[m[1]] = decodeXml(m[2]);
  return out;
}

/** The words in a shared string or inline string: every <t>, leaving out phonetic guides. */
function runText(xml: string): string {
  const body = xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "");
  let s = "";
  for (const m of body.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>|<t\b[^>]*\/>/g)) s += m[1] ? decodeXml(m[1]) : "";
  return s;
}

/** "B12" to row 11, column 1 (both from 0). */
function decodeCell(ref: string): { r: number; c: number } {
  const m = /^\$?([A-Z]+)\$?(\d+)$/i.exec(ref);
  if (!m) return { r: -1, c: -1 };
  let c = 0;
  for (const ch of m[1].toUpperCase()) c = c * 26 + (ch.charCodeAt(0) - 64);
  return { r: Number(m[2]) - 1, c: c - 1 };
}
function colName(c: number): string {
  let s = "";
  for (let n = c + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}
function encodeCell(p: { r: number; c: number }): string {
  return `${colName(p.c)}${p.r + 1}`;
}

export const utils = {
  encode_cell: encodeCell,
  decode_range(ref: string): Range {
    const [a, b] = ref.split(":");
    const s = decodeCell(a);
    const e = b ? decodeCell(b) : s;
    return { s, e };
  },
};

// Excel's own number formats that show as a percentage.
const BUILT_IN_PERCENT: Record<number, string> = { 9: "0%", 10: "0.00%" };

function readStyles(xml: string | null): string[] {
  if (!xml) return [];
  const custom = new Map<number, string>();
  for (const m of xml.matchAll(/<numFmt\b[^>]*\/?>/g)) {
    const a = attrs(m[0]);
    custom.set(Number(a.numFmtId), a.formatCode ?? "");
  }
  const xfs = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(xml)?.[1] ?? "";
  return [...xfs.matchAll(/<xf\b[^>]*\/?>/g)].map((m) => {
    const id = Number(attrs(m[0]).numFmtId ?? 0);
    return custom.get(id) ?? BUILT_IN_PERCENT[id] ?? "General";
  });
}

function shown(v: number, fmt: string): string {
  if (fmt.includes("%")) {
    const decimals = /\.(0+)%/.exec(fmt)?.[1].length ?? 0;
    return `${(v * 100).toFixed(decimals)}%`;
  }
  return String(Math.round(v * 1e10) / 1e10);
}

function readSheet(xml: string, strings: string[], formats: string[]): WorkSheet {
  const ws: WorkSheet = {};
  let maxR = -1, maxC = -1;
  // Rows past the limit aren't read (a tracker's table is near the top).
  const cut = new RegExp(`<row\\b[^>]*\\br="${MAX_ROWS + 1}"`).exec(xml);
  const body = cut ? xml.slice(0, cut.index) : xml;
  for (const m of body.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
    const a = attrs(m[1]);
    const inner = m[2] ?? "";
    const { r, c } = decodeCell(a.r ?? "");
    if (r < 0 || c < 0 || r >= MAX_ROWS || c >= MAX_COLS) continue;
    const raw = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(inner)?.[1];
    const fmt = formats[Number(a.s ?? 0)] ?? "General";
    let cell: CellObject | null = null;
    switch (a.t) {
      case "s": {
        const text = strings[Number(raw)];
        if (text != null) cell = { t: "s", v: text, w: text };
        break;
      }
      case "inlineStr": {
        const text = runText(/<is\b[^>]*>([\s\S]*?)<\/is>/.exec(inner)?.[1] ?? "");
        cell = { t: "s", v: text, w: text };
        break;
      }
      case "str": {
        const text = raw != null ? decodeXml(raw) : "";
        cell = { t: "s", v: text, w: text };
        break;
      }
      case "b":
        if (raw != null) cell = { t: "b", v: raw === "1", w: raw === "1" ? "TRUE" : "FALSE" };
        break;
      case "e":
        if (raw != null) cell = { t: "e", v: decodeXml(raw), w: decodeXml(raw) };
        break;
      case "d":
        if (raw != null) cell = { t: "s", v: decodeXml(raw), w: decodeXml(raw) };
        break;
      default:
        if (raw != null && raw.trim() !== "") {
          const n = Number(raw);
          if (Number.isFinite(n)) cell = { t: "n", v: n, z: fmt, w: shown(n, fmt) };
        }
    }
    if (!cell) continue;
    ws[encodeCell({ r, c })] = cell;
    if (r > maxR) maxR = r;
    if (c > maxC) maxC = c;
  }
  if (maxR >= 0) ws["!ref"] = `A1:${encodeCell({ r: maxR, c: maxC })}`;
  return ws;
}

/** Sheet names (in order) and each sheet's cells. */
export function read(data: Uint8Array): WorkBook {
  const zip = unzipSync(data, {
    // Only the parts needed: the workbook, its links, strings, styles and the sheets.
    filter: (f) => /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|styles\.xml|worksheets\/[^/]+\.xml)$/i.test(f.name),
  });
  const part = (name: string) => {
    const key = Object.keys(zip).find((k) => k.toLowerCase() === name.toLowerCase());
    return key ? strFromU8(zip[key]) : null;
  };
  const workbook = part("xl/workbook.xml");
  if (!workbook) throw new Error("Not an Excel workbook");
  const rels = new Map<string, string>();
  for (const m of (part("xl/_rels/workbook.xml.rels") ?? "").matchAll(/<Relationship\b[^>]*\/?>/g)) {
    const a = attrs(m[0]);
    const target = (a.Target ?? "").replace(/^\/?xl\//i, "").replace(/^\//, "");
    rels.set(a.Id, `xl/${target}`);
  }
  const strings = [...(part("xl/sharedStrings.xml") ?? "").matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>|<si\b[^>]*\/>/g)].map((m) => runText(m[1] ?? ""));
  const formats = readStyles(part("xl/styles.xml"));

  const wb: WorkBook = { SheetNames: [], Sheets: {} };
  for (const m of workbook.matchAll(/<sheet\b[^>]*\/?>/g)) {
    const a = attrs(m[0]);
    const path = rels.get(a["r:id"] ?? "");
    const xml = path ? part(path) : null;
    if (!a.name || xml == null) continue;
    wb.SheetNames.push(a.name);
    wb.Sheets[a.name] = readSheet(xml, strings, formats);
  }
  return wb;
}
