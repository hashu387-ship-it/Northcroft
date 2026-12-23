// Project teams: who works on each project (project_members). Shown on the project and its card,
// listed first in "Assign to" for that project's tasks, and each person's own projects come first
// in Projects. Managers and seniors change them, and choose who leads each team: a leader gives
// tasks straight to their own project's team and sees its work (set_project_leader, leads_task).
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "./supabase";

export interface ProjectMember {
  project_id: string;
  user_id: string;
  added_by: string | null;
  added_at: string;
  /** Leads this project's team. One person at most. */
  lead?: boolean;
}

export function useProjectTeams() {
  const q = useQuery({
    queryKey: ["project_members"],
    queryFn: async () => {
      const { data, error } = await supabase.from("project_members").select("*").order("added_at");
      if (error) throw error;
      return (data ?? []) as ProjectMember[];
    },
    staleTime: 60_000,
  });
  return useMemo(() => {
    const byProject = new Map<string, string[]>();
    const byPerson = new Map<string, string[]>();
    const leaders = new Map<string, string>();
    for (const m of q.data ?? []) {
      byProject.set(m.project_id, [...(byProject.get(m.project_id) ?? []), m.user_id]);
      byPerson.set(m.user_id, [...(byPerson.get(m.user_id) ?? []), m.project_id]);
      if (m.lead) leaders.set(m.project_id, m.user_id);
    }
    return {
      loading: q.isLoading,
      /** Everyone on a project's team, in the order they were added. */
      team: (projectId: string | null | undefined) => (projectId ? byProject.get(projectId) ?? [] : []),
      /** The projects someone is on. */
      projectsOf: (userId: string | null | undefined) => (userId ? byPerson.get(userId) ?? [] : []),
      /** Who leads a project's team. */
      leader: (projectId: string | null | undefined) => (projectId ? leaders.get(projectId) ?? null : null),
      /** The projects someone leads. */
      leads: (userId: string) => [...leaders].filter(([, u]) => u === userId).map(([p]) => p),
    };
  }, [q.data, q.isLoading]);
}

/** Sets a project's team to exactly these people (adds the new ones, takes off the rest), and who leads it. */
export async function saveProjectTeam(projectId: string, current: string[], next: string[], leader: string | null) {
  const add = next.filter((id) => !current.includes(id));
  const remove = current.filter((id) => !next.includes(id));
  if (add.length) {
    const { error } = await supabase.from("project_members").insert(add.map((user_id) => ({ project_id: projectId, user_id })));
    if (error) throw error;
  }
  if (remove.length) {
    const { error } = await supabase.from("project_members").delete().eq("project_id", projectId).in("user_id", remove);
    if (error) throw error;
  }
  const { error } = await supabase.rpc("set_project_leader", { p_project: projectId, p_user: leader });
  if (error) throw error;
}
