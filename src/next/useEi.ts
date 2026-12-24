// One EI with everything on its page: its target, people, files, chat and history.
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { unwrap, useInvalidate, usePeople, useProjectMap, useSettings } from "@/lib/api";
import { useAuth, useMe } from "@/lib/auth";
import { driveCall } from "@/lib/drive";
import { uploadFile, previewUrls } from "@/lib/files";
import { withoutJunk } from "@/lib/folderUpload";
import { useProjectTeams } from "@/lib/projectTeam";
import { useSubmissions } from "@/lib/submissions";
import { errorMessage, supabase } from "@/lib/supabase";
import { useApprover } from "@/lib/taskApproval";
import type { Activity, Attachment, Conversation, Task } from "@/lib/types";
import { qsStage } from "@/lib/volog";
import { useVoAmounts } from "@/lib/voAmounts";
import { activitySentence, useVariations } from "@/pages/project/api";
import { foldersOf, historyOf } from "./ei";
import { say } from "./ui";
import { refOf, subjectOf, useTargets } from "./useTargets";

export const eiPath = (id: string, place?: string) => `/ei/${id}${place ? `/${place}` : ""}`;

export function useEi(id: string) {
  const me = useMe();
  const { canAssign } = useAuth();
  const people = usePeople();
  const teams = useProjectTeams();
  const projects = useProjectMap();
  const approver = useApprover();
  const log = useVariations();
  const targets = useTargets();
  const money = useVoAmounts();
  const vo = log.data?.find((v) => v.id === id) ?? null;
  const t = targets.list.find((x) => x.id === id) ?? null;
  const tasks = useQuery({ queryKey: ["tasks", "ei", id], queryFn: () => unwrap<Task[]>(supabase.from("tasks").select("*").eq("variation_id", id).order("created_at")) });
  const subs = useSubmissions({ variationId: id });
  const sub = subs.data?.find((s) => s.status === "open") ?? subs.data?.[subs.data.length - 1] ?? null;
  const taskIds = (tasks.data ?? []).map((x) => x.id);
  const subIds = (subs.data ?? []).map((x) => x.id);
  const files = useQuery({
    queryKey: ["attachments", "ei", id, taskIds.join(), subIds.join()],
    enabled: !tasks.isLoading && !subs.isLoading,
    queryFn: async () => {
      const get = (col: string, ids: string[]) => (ids.length ? unwrap<Attachment[]>(supabase.from("attachments").select("*").in(col, ids).order("created_at", { ascending: false }).limit(500)) : Promise.resolve([]));
      const lists = await Promise.all([get("variation_id", [id]), get("task_id", taskIds), get("submission_id", subIds)]);
      const rows = [...new Map(lists.flat().map((a) => [a.id, a])).values()];
      return { rows, urls: await previewUrls(rows) };
    },
  });
  const row = useMemo(() => money.groups.flatMap((g) => g.rows).find((r) => r.vo?.id === id) ?? null, [money.groups, id]);
  const folders = useMemo(() => foldersOf(id, files.data?.rows ?? []), [id, files.data]);
  const owners = vo?.owners ?? [];
  const lead = vo ? teams.leader(vo.project_id) : null;
  const plans = !!vo && (canAssign || lead === me.id);
  return {
    id, vo, t, sub, folders,
    task: tasks.data?.find((x) => x.status !== "done") ?? tasks.data?.[tasks.data.length - 1] ?? null,
    urls: files.data?.urls ?? {},
    files: files.data?.rows ?? [],
    filesLoading: files.isLoading || tasks.isLoading || subs.isLoading,
    ref: vo ? refOf(vo) : "",
    subject: vo ? t?.subject ?? subjectOf(vo, tasks.data?.[0], sub) : "",
    project: vo ? projects.get(vo.project_id) : undefined,
    stage: vo ? qsStage(vo) : null,
    submitted: !!vo && ["submitted", "closed_out"].includes(qsStage(vo)),
    amount: row ? row.submitted ?? row.estimated : vo?.submitted_value ?? null,
    estimated: !!row && row.submitted == null,
    people: (t?.people ?? owners).map((x) => people.get(x)).filter((p) => !!p),
    /** Who plans this project: its leader, or the first checker. */
    leader: people.get(lead)?.short_name ?? approver.name,
    plans,
    /** Adds, moves and submits: on the EI, its project's leader, managers and seniors. */
    edits: plans || owners.includes(me.id),
    /** In its chat: the people on it and the first checker. */
    chatWith: [...new Set([...owners, ...(approver.id ? [approver.id] : [])])],
    next: t?.due ? targets.list.find((x) => x.kind === "work" && x.due && x.due > t.due! && [...x.people].sort().join() === [...t.people].sort().join()) ?? null : null,
    loading: log.isLoading || targets.loading,
    error: log.error ?? targets.error,
  };
}
export type Ei = ReturnType<typeof useEi>;

/** Its history: the record of the EI and its tasks, its files and its submissions. */
export function useEiHistory(ei: Ei) {
  const people = usePeople();
  const id = ei.id;
  const tasks = [...new Set(ei.files.map((f) => f.task_id).concat(ei.task?.id ?? null).filter((x): x is string => !!x))].sort();
  const q = useQuery({
    queryKey: ["activity", "ei", id, tasks.join()],
    queryFn: () => unwrap<Activity[]>(supabase.from("activity").select("*").in("entity_id", [id, ...tasks]).order("created_at", { ascending: false }).limit(150)),
  });
  const list = useMemo(
    () => (ei.vo ? historyOf({ activity: q.data ?? [], files: ei.files, rounds: ei.vo.submissions, variation: id, words: (a) => activitySentence(a, people.get) }) : []),
    [q.data, ei.files, ei.vo, id, people],
  );
  return { list, loading: q.isLoading };
}

/** Its group chat, if anybody has opened it yet. Only the people in it can see this. */
export const useEiChat = (id: string) =>
  useQuery({
    queryKey: ["conversations", "ei", id],
    queryFn: async () => (await unwrap<Conversation[]>(supabase.from("conversations").select("*").eq("variation_id", id)))[0] ?? null,
  });

/** Makes the folders in Google Drive in the background: this EI's, or everybody's that are missing. Quiet: files work without them. */
const asked = new Set<string>();
export function useDriveFolders(id?: string) {
  const on = !!useSettings().data?.drive_connected_at;
  useEffect(() => {
    const key = id ?? "all";
    if (!on || asked.has(key)) return;
    asked.add(key);
    void (async () => {
      const have = await unwrap<{ variation_id: string; docs_id: string | null; work_id: string | null; sent_id: string | null }[]>(supabase.from("ei_drive_folders").select("*"));
      const done = new Set(have.filter((f) => f.docs_id && f.work_id && f.sent_id).map((f) => f.variation_id));
      if (id) {
        if (!done.has(id)) await driveCall("ei_folders", { variation_id: id });
        return;
      }
      const all = await unwrap<{ id: string }[]>(supabase.from("variations").select("id"));
      if (all.every((v) => done.has(v.id))) return;
      for (let i = 0; i < 20; i++) if (!(await driveCall<{ left: number }>("ei_folders")).left) return;
    })().catch(() => asked.delete(key));
  }, [on, id]);
}

/** Adds files to one of the EI's folders, one after another, and says how far it is. */
export function useEiUpload(ei: Pick<Ei, "id" | "vo">, place: "docs" | "work") {
  const me = useMe();
  const invalidate = useInvalidate();
  const [now, setNow] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const busy = useRef(false);
  async function add(list: FileList | File[] | null) {
    const all = withoutJunk(Array.from(list ?? []));
    if (!all.length || busy.current || !ei.vo) return;
    busy.current = true;
    setErrors([]);
    const bad: string[] = [];
    for (const [i, f] of all.entries()) {
      const which = all.length > 1 ? `${f.name} (${i + 1} of ${all.length})` : f.name;
      setNow(`Adding ${which}`);
      try {
        await uploadFile(f, { variationId: ei.id, projectId: ei.vo.project_id, eiFolder: place, userId: me.id, onProgress: (x) => setNow(`Adding ${which}, ${Math.round(x * 100)}%`) });
      } catch (e) {
        bad.push(`${f.name} wasn't added. ${errorMessage(e)}`);
      }
      void invalidate("attachments");
    }
    busy.current = false;
    setNow(null);
    setErrors(bad);
    const ok = all.length - bad.length;
    if (ok) say(ok === 1 ? "File added" : `${ok} files added`);
  }
  return { add, now, errors };
}

export interface Kept {
  kept: number;
  failed: { id: string; name: string }[];
}
/** Copies the chosen files into Submitted, a few at a time so a long list doesn't run out of time. */
export async function keepSubmitted(id: string, files: { id: string; name: string }[]): Promise<Kept> {
  const out: Kept = { kept: 0, failed: [] };
  for (let i = 0; i < files.length; i += 12) {
    const some = files.slice(i, i + 12);
    try {
      const r = await driveCall<Kept>("ei_keep", { variation_id: id, attachment_ids: some.map((f) => f.id) });
      out.kept += r.kept;
      out.failed.push(...r.failed);
    } catch (e) {
      out.failed.push(...some.map((f) => ({ id: f.id, name: f.name })));
      if (i === 0 && files.length <= 12) throw e;
    }
  }
  return out;
}
