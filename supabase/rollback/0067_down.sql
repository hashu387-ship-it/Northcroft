-- Takes migration 0067 back: everyone is on the old app and the old reminders again.
-- Kept outside supabase/migrations so nothing runs it by accident.
select cron.unschedule('northcroft-your-day');

create or replace function public.notify(
  p_user uuid, p_type text, p_title text, p_body text, p_link text, p_actor uuid,
  p_task uuid default null, p_project uuid default null, p_announcement uuid default null)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_user is null or (p_actor is not null and p_user = p_actor) then
    return;
  end if;
  if not exists (select 1 from public.profiles where id = p_user and active) then
    return;
  end if;
  insert into public.notifications (user_id, type, title, body, link, actor_id, task_id, project_id, announcement_id)
  values (p_user, p_type, left(p_title, 200), left(p_body, 400), p_link, p_actor, p_task, p_project, p_announcement);
end $$;

create or replace function public.lunch_applies(p_user uuid, p_day date)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles pr
    join public.attendance a on a.user_id = pr.id and a.work_date = p_day
    where pr.id = p_user and pr.active and pr.break_rules and not pr.attendance_exempt
      and a.check_out_at is null
  ) and not public.on_leave(p_user, p_day);
$$;

create or replace function public.protect_profile()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  if not public.is_manager() then
    if new.role is distinct from old.role
       or new.can_assign is distinct from old.can_assign
       or new.active is distinct from old.active
       or new.email is distinct from old.email
       or new.title is distinct from old.title
       or new.attendance_exempt is distinct from old.attendance_exempt
       or new.attendance_times is distinct from old.attendance_times
       or new.assignable is distinct from old.assignable
       or new.annual_leave_days is distinct from old.annual_leave_days
       or new.daily_update is distinct from old.daily_update
       or new.break_rules is distinct from old.break_rules then
      raise exception 'Only the manager can change roles, titles, access or leave allowances';
    end if;
  elsif old.role = 'manager' and (new.role <> 'manager' or not new.active)
        and (select count(*) from public.profiles where role = 'manager' and active) <= 1 then
    raise exception 'The team needs at least one active manager';
  end if;
  return new;
end $$;

drop function if exists public.team_in_today();
drop function if exists public.undo_check_out();
drop function if exists public.send_your_day(timestamptz);
drop function if exists public.quiet_choice(text, text, boolean, time, integer);
drop table if exists public.day_lines;
alter table public.profiles drop column if exists new_app;
