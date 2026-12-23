-- Back to counting from the first minute: run the function in migrations/0070 again.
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
