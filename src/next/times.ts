// The team's times between two days: when people came and went, never where (team_attendance, 0072).
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { todayISO } from "@/lib/time";
import type { DayRow } from "./attend";

export type TeamRow = DayRow & { user_id: string };
/** Everyone's times between two days. Other people's rows don't reach a member live, so today asks again each minute. */
export function useTeamTimes(from: string, to: string, enabled = true) {
  return useQuery({
    queryKey: ["attendance", "team", from, to],
    enabled,
    refetchInterval: to >= todayISO() ? 60_000 : false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("team_attendance", { p_from: from, p_to: to });
      if (error) throw error;
      return data as TeamRow[];
    },
  });
}
