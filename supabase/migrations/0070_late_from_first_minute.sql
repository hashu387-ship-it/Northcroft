-- Lateness counts from the first minute (Hassan, 23 December 2026). Until now a check-in up to 10
-- minutes after the start was recorded as on time. The grace minutes stay for leaving early only.
-- One rule for every way of checking in: the app, the phone's shortcut, one sent later without
-- signal, and one a manager approves. Days already recorded are left as they were.
create or replace function public.attendance_late_minutes()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  s public.app_settings;
  t time;
begin
  if tg_op = 'UPDATE' and new.check_in_at is not distinct from old.check_in_at then
    return new;
  end if;
  select * into s from public.app_settings where id = 1;
  t := (new.check_in_at at time zone s.timezone)::time;
  -- Nobody is late on a day off or on approved leave.
  new.late_minutes := case
    when not public.is_workday(new.work_date) or public.on_leave(new.user_id, new.work_date) then 0
    else greatest(0, floor(extract(epoch from (t - s.work_start)) / 60)::int) end;
  return new;
end $$;
revoke execute on function public.attendance_late_minutes() from public, anon, authenticated;
drop trigger if exists attendance_b_late_minutes on public.attendance;
-- After attendance_a_office_only, which may refuse the entry.
create trigger attendance_b_late_minutes before insert or update of check_in_at on public.attendance
  for each row execute function public.attendance_late_minutes();
