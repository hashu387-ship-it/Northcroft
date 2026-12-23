-- Up to 5 minutes after the start is fine (Hassan, 23 December 2026): not late, no warning, not counted.
-- From 6 minutes it is late, and every minute since the start counts. Replaces the rule in 0070.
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
    else floor(extract(epoch from (t - s.work_start)) / 60)::int end;
  if new.late_minutes <= 5 then new.late_minutes := 0; end if;
  return new;
end $$;
