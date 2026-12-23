-- The new app, one person at a time.
--
-- profiles.new_app decides which app a person gets. The screens read it (src/next/flag.ts) and the
-- reminders read it here, so the new look and the quiet rules always arrive together. While it is
-- false, which it is for everyone until a manager turns it on, nothing below changes anything.
--
-- The quiet rules, for people with new_app only:
--   sent        time to check in (8:30), your day (9:05), time to check out (5:30 pm)
--   sent        your break is over, and the manager's "5 of 7 sent" at 6:00 pm. Neither is counted
--   collected   due, overdue, waiting for review or OK, VO, BOQ, event, submission, announcement and
--               weekly reminders: one "Your day" message at 9:05 on the next working day
--   not sent    daily update reminders, lunch and office checks, "still checked in" at 6:30 pm
--   never       more than three automatic messages a day, or one after 6:00 pm
-- Everything else (tasks, chats, calls, approvals, mentions) is sent exactly as before.
--
-- To undo: supabase/rollback/0067_down.sql

alter table public.profiles add column if not exists new_app boolean not null default false;
comment on column public.profiles.new_app is 'Uses the new app and its quiet rules (0067). Managers only.';

/* ---------------------------------------------------------------- what to do with one message */

-- Decides from what it is, when it is, and how many automatic ones went out today. It reads nothing
-- from the database, so every minute of the day can be tested. A type it does not name is sent.
create or replace function public.quiet_choice(
  p_type text, p_title text, p_from_person boolean, p_at time, p_sent_today integer)
returns text
language sql
immutable
set search_path = public
as $$
  select case
    -- The manager's end of day. Its job runs at 6:00 pm exactly, so it is named here.
    when p_type = 'daily_update' and p_title like 'Daily updates:%' then 'send'
    -- They started the break themselves.
    when p_type = 'break_over' then 'send'
    when p_type in ('daily_update', 'break_prompt', 'break_left', 'break_late',
                    'office_confirm', 'office_missed', 'lunch_digest') then 'drop'
    when p_type in ('due_today', 'due_soon', 'overdue', 'review_digest', 'vo_due', 'boq_due',
                    'event_today', 'submission_due', 'weekly_check', 'weekly_update') then 'collect'
    -- The same types are also used when a person asks. Those are sent.
    when p_type in ('task_request', 'ack_nudge') and not p_from_person then 'collect'
    when p_type in ('checkin_reminder', 'checkout_reminder', 'your_day') then
      case when p_at >= time '18:00' or p_sent_today >= 3 then 'drop' else 'send' end
    else 'send'
  end;
$$;

/* ---------------------------------------------------------------- lines waiting for "Your day" */

create table if not exists public.day_lines (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  type text not null,
  title text not null,
  body text,
  link text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index if not exists day_lines_waiting_idx on public.day_lines (user_id, created_at) where sent_at is null;
alter table public.day_lines enable row level security;
drop policy if exists "own day lines" on public.day_lines;
create policy "own day lines" on public.day_lines for select to authenticated using (user_id = auth.uid());
revoke all on public.day_lines from public, anon, authenticated;
grant select on public.day_lines to authenticated;

/* ---------------------------------------------------------------- the one gate every message goes through */

create or replace function public.notify(
  p_user uuid, p_type text, p_title text, p_body text, p_link text, p_actor uuid,
  p_task uuid default null, p_project uuid default null, p_announcement uuid default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_new boolean;
  v_tz text;
  v_local timestamp;
  v_sent integer;
  v_choice text;
begin
  if p_user is null or (p_actor is not null and p_user = p_actor) then
    return;
  end if;
  select new_app into v_new from public.profiles where id = p_user and active;
  if not found then
    return;
  end if;

  if v_new then
    v_tz := coalesce((select timezone from public.app_settings where id = 1), 'Asia/Riyadh');
    v_local := now() at time zone v_tz;
    select count(*) into v_sent from public.notifications
     where user_id = p_user and type in ('checkin_reminder', 'checkout_reminder', 'your_day')
       and created_at >= (v_local::date)::timestamp at time zone v_tz;
    v_choice := public.quiet_choice(p_type, p_title, p_actor is not null, v_local::time, v_sent);
    if v_choice = 'drop' then
      return;
    elsif v_choice = 'collect' then
      insert into public.day_lines (user_id, type, title, body, link)
      values (p_user, p_type, left(p_title, 200), left(p_body, 400), p_link);
      return;
    end if;
  end if;

  insert into public.notifications (user_id, type, title, body, link, actor_id, task_id, project_id, announcement_id)
  values (p_user, p_type, left(p_title, 200), left(p_body, 400), p_link, p_actor, p_task, p_project, p_announcement);
end $$;

-- 9:05 on working days: one message with everything collected. Someone on leave gets theirs when back.
create or replace function public.send_your_day(p_now timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tz text := coalesce((select timezone from public.app_settings where id = 1), 'Asia/Riyadh');
  d date := (p_now at time zone v_tz)::date;
  r record;
  x record;
  v_body text;
  v_shown integer;
  n integer := 0;
begin
  if not public.is_workday(d) then
    return 0;
  end if;
  for r in
    select p.id from public.profiles p
     where p.active and p.new_app and not public.on_leave(p.id, d)
       and exists (select 1 from public.day_lines l where l.user_id = p.id and l.sent_at is null)
  loop
    v_body := '';
    v_shown := 0;
    for x in
      -- Reminders worked out fresh each morning count for that day only. The rest are said once, so
      -- they wait. The newest of each kind wins when the same thing was collected twice.
      with waiting as (
        select distinct on (l.type, coalesce(l.link, l.title)) l.type, l.title, l.link, l.created_at
          from public.day_lines l
         where l.user_id = r.id and l.sent_at is null
           and ((l.created_at at time zone v_tz)::date = d
                or (l.type in ('submission_due', 'weekly_check', 'weekly_update', 'ack_nudge') and l.created_at > p_now - interval '14 days'))
         order by l.type, coalesce(l.link, l.title), l.created_at desc)
      select w.title, w.link, count(*) over () as total
        from waiting w
       order by array_position(array['overdue', 'due_today', 'submission_due', 'vo_due', 'boq_due', 'review_digest',
                                     'task_request', 'event_today', 'weekly_check', 'due_soon', 'ack_nudge', 'weekly_update'], w.type),
                w.created_at, w.title
    loop
      if x.total = 1 then
        perform public.notify(r.id, 'your_day', 'Your day: ' || x.title, null, coalesce(x.link, '/'), null);
        n := n + 1;
        exit;
      end if;
      -- Whole lines only, so nothing is cut in the middle of a word.
      if length(v_body) + length(x.title) > 330 then
        exit;
      end if;
      v_body := v_body || case when v_body = '' then '' else ' · ' end || x.title;
      v_shown := v_shown + 1;
      if v_shown = x.total then
        exit;
      end if;
    end loop;
    if v_shown > 0 then
      if x.total > v_shown then
        v_body := v_body || ' · and ' || (x.total - v_shown) || ' more';
      end if;
      perform public.notify(r.id, 'your_day', 'Your day: ' || x.total || ' things to know', v_body, '/', null);
      n := n + 1;
    end if;
    update public.day_lines set sent_at = p_now where user_id = r.id and sent_at is null;
  end loop;
  delete from public.day_lines where sent_at < p_now - interval '30 days';
  return n;
end $$;

-- 06:05 UTC = 9:05 am Riyadh, after the 8:00, 8:05 and Sunday 9:00 reminders have been collected.
select cron.schedule('northcroft-your-day', '5 6 * * *', $c$select public.send_your_day()$c$);

/* ---------------------------------------------------------------- lunch */

-- The lunch message, the office check and the list of people who missed it leave new-app people out.
-- Start break and Close break still work for them (lunch_guard does not use this).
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
    where pr.id = p_user and pr.active and pr.break_rules and not pr.attendance_exempt and not pr.new_app
      and a.check_out_at is null
  ) and not public.on_leave(p_user, p_day);
$$;

/* ---------------------------------------------------------------- only a manager moves someone over */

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
       or new.break_rules is distinct from old.break_rules
       or new.new_app is distinct from old.new_app then
      raise exception 'Only the manager can change roles, titles, access or leave allowances';
    end if;
  elsif old.role = 'manager' and (new.role <> 'manager' or not new.active)
        and (select count(*) from public.profiles where role = 'manager' and active) <= 1 then
    raise exception 'The team needs at least one active manager';
  end if;
  return new;
end $$;

/* ---------------------------------------------------------------- who is in, without times or places */

-- For the new app's "In today". Colleagues see in, out, on leave or not in yet: never a time or a place.
create or replace function public.team_in_today()
returns table (user_id uuid, state text)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  d date := public.riyadh_today();
begin
  if not exists (select 1 from public.profiles me where me.id = auth.uid() and me.active
                   and (me.new_app or me.role = 'manager' or me.can_assign)) then
    raise exception 'Not available';
  end if;
  return query
    select p.id,
           case when a.id is not null and a.check_out_at is null then 'in'
                when a.id is not null then 'out'
                when public.on_leave(p.id, d) then 'leave'
                else 'none' end
      from public.profiles p
      left join public.attendance a on a.user_id = p.id and a.work_date = d
     where p.active and not p.attendance_exempt;
end $$;

/* ---------------------------------------------------------------- Undo, for two minutes after checking out */

create or replace function public.undo_check_out()
returns public.attendance
language plpgsql
security definer
set search_path = public
as $$
declare
  rec public.attendance;
begin
  if auth.uid() is null or not public.is_member() then
    raise exception 'Please sign in again';
  end if;
  select * into rec from public.attendance
   where user_id = auth.uid() and work_date = public.riyadh_today() for update;
  if rec.id is null or rec.check_out_at is null then
    raise exception 'You haven''t checked out today';
  end if;
  if coalesce(rec.out_received_at, rec.check_out_at) < now() - interval '2 minutes' then
    raise exception 'It''s too late to undo. Ask Hassan to correct your check-out';
  end if;
  -- The stopwatch that checking out stopped runs on.
  update public.task_time_logs set stopped_at = null, auto_stopped = false
   where id = (select id from public.task_time_logs
                where user_id = auth.uid() and auto_stopped and stopped_at = rec.check_out_at limit 1);
  update public.attendance
     set check_out_at = null, out_lat = null, out_lng = null, out_accuracy = null, out_address = null,
         out_place_id = null, out_place_name = null, out_place_kind = null, early_minutes = 0,
         out_sent_later = false, out_received_at = null
   where id = rec.id
  returning * into rec;
  return rec;
end $$;

/* ---------------------------------------------------------------- who can call what */

revoke all on function public.notify(uuid, text, text, text, text, uuid, uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.quiet_choice(text, text, boolean, time, integer) from public, anon, authenticated;
revoke all on function public.send_your_day(timestamptz) from public, anon, authenticated;
revoke all on function public.lunch_applies(uuid, date) from public, anon, authenticated;
revoke all on function public.team_in_today() from public, anon;
revoke all on function public.undo_check_out() from public, anon;
grant execute on function public.team_in_today() to authenticated;
grant execute on function public.undo_check_out() to authenticated;
