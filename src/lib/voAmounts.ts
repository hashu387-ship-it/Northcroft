// The amounts by package (vo_amounts, 0069): the lines of the EI and VO status summary, each joined to
// its entry in the VO log where it has one. The log decides that entry's name, status and amount.
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useVariations } from "@/pages/project/api";
import { unwrap, useProjectMap } from "./api";
import { figureOf, shortSubject, sumOf, type Figure } from "@/next/figures";
import { supabase } from "./supabase";
import type { Project, Variation } from "./types";
import { sortPackages, voBucket, voRef } from "./volog";

export interface VoAmount extends Figure {
  id: string;
  project_id: string;
  part: "vo" | "ei";
  position: number;
  ref: string;
  title: string;
  status: "in_progress" | "completed" | "submitted";
  variation_id: string | null;
  updated_at: string;
}

export type AmountState = VoAmount["status"];
/** One line on the screen. */
export interface AmountRow extends Figure {
  key: string;
  line: VoAmount | null;
  vo: Variation | null;
  part: "vo" | "ei";
  ref: string;
  title: string;
  subject: string;
  state: AmountState;
}
export interface AmountGroup {
  project: Project;
  rows: AmountRow[];
  sum: ReturnType<typeof sumOf>;
}

export function useVoAmounts() {
  const projects = useProjectMap();
  const lines = useQuery({
    queryKey: ["vo_amounts"],
    queryFn: () => unwrap<VoAmount[]>(supabase.from("vo_amounts").select("*").order("position").order("ref")),
  });
  const log = useVariations();
  const groups = useMemo<AmountGroup[]>(() => {
    if (!lines.data || !log.data) return [];
    const vos = new Map(log.data.map((v) => [v.id, v]));
    const linked = new Set(lines.data.map((l) => l.variation_id));
    const rows = new Map<string, AmountRow[]>();
    const add = (projectId: string, r: AmountRow) => rows.set(projectId, [...(rows.get(projectId) ?? []), r]);
    const make = (line: VoAmount | null, vo: Variation | null): AmountRow | null => {
      const bucket = vo && voBucket(vo);
      // Rejected, duplicated and reference entries aren't money anyone is waiting for.
      if (bucket === "rejected" || bucket === "duplicated" || bucket === "reference") return null;
      const title = vo?.title ?? line!.title;
      return {
        key: line?.id ?? vo!.id,
        line,
        vo,
        part: line?.part ?? (/^vo/i.test(vo!.vo_number) ? "vo" : "ei"),
        ref: line?.ref ?? voRef(vo!).replace(/\s*#\s*/, "-"),
        title,
        subject: shortSubject(title),
        state: bucket ? (bucket === "closed" ? "submitted" : bucket === "completed" ? "completed" : "in_progress") : line!.status,
        ...figureOf(line, vo && { bucket: bucket!, amount: vo.submitted_value }),
      };
    };
    for (const l of lines.data) {
      const r = make(l, (l.variation_id && vos.get(l.variation_id)) || null);
      if (r) add(l.project_id, r);
    }
    for (const v of log.data) {
      if (linked.has(v.id)) continue;
      const r = make(null, v);
      if (r) add(v.project_id, r);
    }
    return sortPackages([...rows.keys()].map((id) => projects.get(id)).filter((p): p is Project => !!p)).map((project) => {
      const list = rows.get(project.id)!;
      return { project, rows: list, sum: sumOf(list) };
    });
  }, [lines.data, log.data, projects]);
  const changed = (lines.data ?? []).reduce((a, l) => (l.updated_at > a ? l.updated_at : a), "");
  return { groups, all: useMemo(() => sumOf(groups.map((g) => ({ submitted: g.sum.submitted, estimated: g.sum.estimated }))), [groups]), changed, loading: lines.isLoading || log.isLoading, error: lines.error ?? log.error };
}
