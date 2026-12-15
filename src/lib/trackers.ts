import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "./supabase";
import { unwrap, usePeople } from "./api";
import type { Profile } from "./types";

/** One floor's (or area's) cell for a package: who has it and how far it is, as the sheet shows it. */
export type TrackerCell = { who: string | null; pct: number | null; na: boolean };
export type TrackerPackage = {
  no: string | null;
  name: string;
  assigned: string | null;
  cells: (TrackerCell | null)[];
  overall: number | null;
  overall_na: boolean;
  remarks: string | null;
};
export type TrackerPerson = {
  name: string;
  items: { pkg: string; zone: string | null; pct: number | null; na: boolean }[];
  done: number;
  going: number;
  todo: number;
};
/** What the tracker function read from the Excel file (see supabase/functions/tracker/parse.ts). */
export type TrackerData = {
  v: 1;
  heading: string | null;
  sheet: string;
  zones: string[];
  zone_totals: (number | null)[];
  overall: number | null;
  packages: TrackerPackage[];
  people: TrackerPerson[];
  counts: { packages: number; done: number; going: number; todo: number; na: number };
};

export type Tracker = {
  id: string;
  project_id: string | null;
  title: string;
  data: TrackerData | null;
  overall: number | null;
  file_changed_at: string | null;
  file_changed_by: string | null;
  file_name: string | null;
  web_url: string | null;
  synced_at: string | null;
  status: "pending" | "ok" | "error";
  error: string | null;
  active: boolean;
  sort: number;
  created_at: string;
};

export type TrackerDay = {
  tracker_id: string;
  day: string;
  overall: number | null;
  zones: { name: string; pct: number | null }[] | null;
};

export class TrackerError extends Error {
  constructor(message: string, public code = "error") {
    super(message);
  }
}

/** Call the `tracker` Edge Function. */
export async function trackerCall<T>(action: string, payload: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.functions.invoke("tracker", { body: { action, ...payload } });
  if (error) {
    let msg = "The tracker didn't answer. Try again in a moment.";
    let code = "error";
    try {
      const ctx = (error as { context?: Response }).context;
      if (ctx && typeof ctx.json === "function") {
        const j = await ctx.json();
        if (j?.error) msg = j.error;
        if (j?.code) code = j.code;
      } else if (/Failed to fetch|NetworkError/i.test(error.message)) {
        msg = "No connection. Check your internet and try again.";
      }
    } catch {
      /* keep the friendly default */
    }
    throw new TrackerError(msg, code);
  }
  return data as T;
}

/** Every tracker the team can see (live: the list refreshes when a file changes). */
export function useTrackers() {
  return useQuery({
    queryKey: ["trackers"],
    queryFn: () => unwrap<Tracker[]>(supabase.from("trackers").select("*").order("sort").order("created_at")),
    staleTime: 60_000,
  });
}

export function useProjectTrackers(projectId: string | undefined) {
  const q = useTrackers();
  return { ...q, data: useMemo(() => (q.data ?? []).filter((t) => t.active && t.project_id === projectId), [q.data, projectId]) };
}

/** A tracker's last figure each day, oldest first. */
export function useTrackerHistory(trackerId: string | undefined) {
  return useQuery({
    queryKey: ["tracker_history", trackerId],
    enabled: !!trackerId,
    queryFn: () =>
      unwrap<TrackerDay[]>(
        supabase.from("tracker_history").select("tracker_id, day, overall, zones").eq("tracker_id", trackerId!).order("day", { ascending: false }).limit(60),
      ).then((rows) => rows.reverse()),
    staleTime: 60_000,
  });
}

/**
 * The team member a name in the sheet belongs to: only an exact match on their full or short name
 * (ignoring capitals and extra spaces). Anything else shows as the name itself, never a guess.
 */
export function usePersonFor() {
  const { all } = usePeople();
  return useMemo(() => {
    const key = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();
    const byName = new Map<string, Profile>();
    const clash = new Set<string>();
    for (const p of all) {
      for (const n of [p.full_name, p.short_name]) {
        if (!n) continue;
        const k = key(n);
        if (byName.has(k) && byName.get(k)!.id !== p.id) clash.add(k);
        else byName.set(k, p);
      }
    }
    return (name: string | null | undefined): Profile | null => {
      if (!name) return null;
      const k = key(name);
      return clash.has(k) ? null : byName.get(k) ?? null;
    };
  }, [all]);
}

/**
 * Each floor's own colour, the same in the floor bars, the package grid, the chips and the chart.
 * Six colours, checked to stay apart (also for colour-blind readers) and clear of the done, under way
 * and late colours. A sheet with more than six floors draws them all in the app colour instead:
 * colours never repeat for two different floors.
 */
export const FLOOR_COLOURS = 6;
export function floorColour(i: number, count: number): string {
  return count <= FLOOR_COLOURS ? `var(--xlt-f${i + 1})` : "var(--accent)";
}

/** A steady colour for a name in the sheet that isn't a team member, so their initials aren't all grey. */
const NAME_COLOURS = ["#5856d6", "#af52de", "#ff2d55", "#ff9500", "#34c759", "#007aff", "#a2845e", "#30b0c7"];
export function nameColour(name: string): string {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return NAME_COLOURS[h % NAME_COLOURS.length];
}

/** Done, under way, or not started, from the sheet's own percentage. */
export function stage(pct: number | null, na = false): "na" | "done" | "going" | "todo" {
  if (na) return "na";
  if (pct != null && pct >= 100) return "done";
  if (pct != null && pct > 0) return "going";
  return "todo";
}

/** "58%" for the sheet's figure (whole numbers, as Excel shows them), "N/A" or a dash. */
export function pctText(pct: number | null, na = false): string {
  if (na) return "N/A";
  if (pct == null) return "–";
  return `${Math.round(pct)}%`;
}
