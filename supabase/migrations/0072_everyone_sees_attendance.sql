-- Everyone sees when the team comes and goes (Hassan, 23 December 2026). The attendance table itself
-- stays closed: it also holds where each person was, addresses and notes. This hands out times only.
--   Late and early minutes: your own, your team's if you lead it, everyone's for managers and seniors.
--   Someone set to see presence without times (profiles.attendance_times = false) still gets nothing here.
create function public.team_attendance(p_from date, p_to date)
returns table(user_id uuid, work_date date, check_in_at timestamptz, check_out_at timestamptz, late_minutes int, early_minutes int)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not public.is_member() or exists (select 1 from public.profiles me where me.id = auth.uid() and not me.attendance_times) then
    return;
  end if;
  if p_from is null or p_to is null or p_to - p_from not between 0 and 62 then
    raise exception 'Pick up to two months.';
  end if;
  return query
    select a.user_id, a.work_date, a.check_in_at, a.check_out_at,
           case when v.full_view then a.late_minutes end, case when v.full_view then a.early_minutes end
      from public.attendance a
      join public.profiles p on p.id = a.user_id and p.active and not p.attendance_exempt
      cross join lateral (select a.user_id = auth.uid() or public.can_assign() or public.leads_person(a.user_id) as full_view) v
     where a.work_date between p_from and p_to
     order by a.work_date, a.check_in_at;
end $$;
revoke execute on function public.team_attendance(date, date) from public, anon;
grant execute on function public.team_attendance(date, date) to authenticated;

-- The first day someone ever checked in, so days before it aren't shown as missing. For yourself,
-- the people you lead, and managers and seniors who may see times.
create function public.attendance_first_day(p_user uuid)
returns date language sql stable security definer set search_path = public as $$
  select min(a.work_date) from public.attendance a
   where a.user_id = p_user and public.is_member()
     and (p_user = auth.uid() or public.leads_person(p_user)
          or (public.can_assign() and exists (select 1 from public.profiles me where me.id = auth.uid() and me.attendance_times)));
$$;
revoke execute on function public.attendance_first_day(uuid) from public, anon;
grant execute on function public.attendance_first_day(uuid) to authenticated;
