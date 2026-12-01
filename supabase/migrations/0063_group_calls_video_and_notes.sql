-- Calls: group calls, video, call notes, and ringing that reaches people.
--
-- What changes
--   calls               gains: video (a video call), conversation_id (started from a group chat),
--                       notes_by / notes_started_at (who is taking automatic notes right now), and
--                       v (1 = started by an older copy of the app, 2 = started by call_start).
--                       callee_id may now be empty (a group call has no single person called).
--   call_participants   NEW. One row for each person in a call: ringing, joined, declined, missed,
--                       busy or left, plus the notes they typed during the call.
--   call_notes          NEW. The automatic write-up of a call: summary, decisions, actions, transcript.
--   call_recordings     NEW. The short audio pieces waiting to be written out (deleted once they are).
--   call_log            NEW. A plain record of each step of a call on each phone (microphone allowed,
--                       connected, failed and why), so a call that doesn't work can be explained.
--   Functions           call_start, call_answer, call_decline, call_busy, call_leave, call_invite,
--                       call_beat, call_get, call_ringing, calls_recent, call_notes_on, call_note,
--                       call_recording_add. The app changes calls only through these.
--   Fixes               a call the caller cancels now leaves "Missed call" for the person called;
--                       calls left ringing or abandoned are tidied up every minute (call_sweep).
--
-- Nothing is deleted. The two calls already recorded get their participant rows.
-- Older copies of the app (still open on someone's phone) keep working: a call they start or answer
-- directly on public.calls is mirrored into call_participants by the calls_direct trigger.
--
-- To undo: drop the cron job 'northcroft-calls'; drop the functions and triggers named above; drop
-- call_log, call_recordings, call_notes, call_participants; drop the new columns on calls; put back
-- "see own calls", file_path_visible and the calls_notify trigger from 0056 / 0031.

-- ---------------------------------------------------------------------------- tables
alter table public.calls alter column callee_id drop not null;
alter table public.calls
  add column if not exists v smallint not null default 1,
  add column if not exists video boolean not null default false,
  add column if not exists conversation_id uuid references public.conversations (id) on delete set null,
  add column if not exists notes_by uuid references public.profiles (id) on delete set null,
  add column if not exists notes_started_at timestamptz;

create table if not exists public.call_participants (
  call_id uuid not null references public.calls (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  state text not null default 'ringing'
    check (state in ('ringing', 'joined', 'declined', 'missed', 'busy', 'left')),
  invited_by uuid references public.profiles (id) on delete set null,
  invited_at timestamptz not null default now(),
  joined_at timestamptz,
  left_at timestamptz,
  -- Refreshed every 20 seconds while the person's app is on the call (empty for older apps).
  seen_at timestamptz,
  -- What this person typed in the notes pad during the call.
  notes text check (notes is null or char_length(notes) <= 8000),
  primary key (call_id, user_id)
);
create index if not exists call_participants_user on public.call_participants (user_id, invited_at desc);

create table if not exists public.call_notes (
  call_id uuid primary key references public.calls (id) on delete cascade,
  status text not null default 'recording' check (status in ('recording', 'processing', 'ready', 'failed')),
  started_by uuid references public.profiles (id) on delete set null,
  started_at timestamptz not null default now(),
  seconds integer,
  language text,
  summary text,
  decisions jsonb not null default '[]'::jsonb,
  actions jsonb not null default '[]'::jsonb,
  transcript jsonb not null default '[]'::jsonb,
  via text,
  error text,
  updated_at timestamptz not null default now()
);

create table if not exists public.call_recordings (
  call_id uuid not null references public.calls (id) on delete cascade,
  seq integer not null check (seq >= 0),
  user_id uuid not null references public.profiles (id) on delete cascade,
  path text not null,
  -- Seconds from the start of the call to the start of this piece, and how long it is.
  offset_s numeric not null default 0,
  seconds numeric not null default 0,
  -- Who was speaking when, inside this piece: [[from, to, user id], ...] in seconds.
  speakers jsonb not null default '[]'::jsonb,
  status text not null default 'uploaded' check (status in ('uploaded', 'done', 'failed')),
  language text,
  segments jsonb,
  created_at timestamptz not null default now(),
  primary key (call_id, user_id, seq)
);

create table if not exists public.call_log (
  id bigint generated always as identity primary key,
  call_id uuid,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  at timestamptz not null default now(),
  step text not null check (char_length(step) <= 40),
  detail jsonb
);
create index if not exists call_log_call on public.call_log (call_id, at);
create index if not exists call_log_at on public.call_log (at);

-- ---------------------------------------------------------------------------- who can see what
create or replace function public.in_call(p_call uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.call_participants p where p.call_id = p_call and p.user_id = auth.uid());
$$;
revoke execute on function public.in_call(uuid) from public, anon;
grant execute on function public.in_call(uuid) to authenticated;

alter table public.call_participants enable row level security;
drop policy if exists "see people in my calls" on public.call_participants;
create policy "see people in my calls" on public.call_participants for select to authenticated
  using (public.in_call(call_id));

alter table public.call_notes enable row level security;
drop policy if exists "see notes of my calls" on public.call_notes;
create policy "see notes of my calls" on public.call_notes for select to authenticated
  using (public.in_call(call_id));

alter table public.call_recordings enable row level security;
drop policy if exists "see recordings of my calls" on public.call_recordings;
create policy "see recordings of my calls" on public.call_recordings for select to authenticated
  using (public.in_call(call_id));

alter table public.call_log enable row level security;
drop policy if exists "add own call log" on public.call_log;
create policy "add own call log" on public.call_log for insert to authenticated
  with check (user_id = auth.uid() and public.is_member());
drop policy if exists "see call log" on public.call_log;
create policy "see call log" on public.call_log for select to authenticated
  using (user_id = auth.uid() or public.can_assign());

drop policy if exists "see own calls" on public.calls;
create policy "see own calls" on public.calls for select to authenticated
  using (auth.uid() in (caller_id, callee_id) or public.in_call(id));

do $$
begin
  alter publication supabase_realtime add table public.call_participants;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.call_notes;
exception when duplicate_object then null;
end $$;

-- Call recordings live under calls/<call id>/ in the files bucket: only people in that call.
create or replace function public.file_path_visible(p_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if split_part(p_name, '/', 1) = 'leave' then
    return public.leave_file_ok(split_part(p_name, '/', 2)::uuid);
  end if;
  if split_part(p_name, '/', 1) = 'calls' then
    return public.in_call(split_part(p_name, '/', 2)::uuid);
  end if;
  if split_part(p_name, '/', 1) <> 'c' then
    return true;
  end if;
  return public.in_conversation(split_part(p_name, '/', 2)::uuid);
exception when invalid_text_representation then
  return false;
end $$;

-- The calls already recorded: give them their two people.
insert into public.call_participants (call_id, user_id, state, invited_by, invited_at, joined_at, left_at)
select c.id, c.caller_id, 'left', null, c.created_at, c.created_at, coalesce(c.ended_at, c.created_at)
from public.calls c
on conflict do nothing;
insert into public.call_participants (call_id, user_id, state, invited_by, invited_at, joined_at, left_at)
select c.id, c.callee_id,
  case c.status when 'ended' then 'left' when 'answered' then 'left' when 'declined' then 'declined' when 'busy' then 'busy' else 'missed' end,
  c.caller_id, c.created_at, c.answered_at, c.ended_at
from public.calls c
where c.callee_id is not null
on conflict do nothing;

-- ---------------------------------------------------------------------------- inside helpers
-- (not callable by the app: the functions further down use them)

-- "Hassan is calling": the notification for one person being rung.
create or replace function public.call__ring(p_call uuid, p_user uuid, p_by uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  c public.calls;
  who text;
  n integer;
  what text;
begin
  select * into c from public.calls where id = p_call;
  if not found then return; end if;
  select short_name into who from public.profiles where id = coalesce(p_by, c.caller_id);
  select count(*) into n from public.call_participants where call_id = p_call;
  what := case when n > 2 then 'Group ' else 'Northcroft ' end || case when c.video then 'video call' else 'voice call' end;
  perform public.notify(p_user, 'call', coalesce(who, 'Someone') || ' is calling', what || '. Tap to answer.', '/call/' || p_call, coalesce(p_by, c.caller_id));
end $$;

-- Someone who was being rung didn't pick up: mark it and leave "Missed call".
create or replace function public.call__miss(p_call uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  c public.calls;
  who text;
  by_id uuid;
begin
  update public.call_participants set state = 'missed', left_at = now()
  where call_id = p_call and user_id = p_user and state = 'ringing'
  returning invited_by into by_id;
  if not found then return; end if;
  select * into c from public.calls where id = p_call;
  by_id := coalesce(by_id, c.caller_id);
  select short_name into who from public.profiles where id = by_id;
  perform public.notify(p_user, 'missed_call', 'Missed call from ' || coalesce(who, 'someone'), null, '/calls?missed=' || p_call, by_id);
end $$;

-- After any change: is the call answered, still going, or over?
create or replace function public.call__settle(p_call uuid, p_cancel boolean default false) returns void
language plpgsql security definer set search_path = public as $$
declare
  c public.calls;
  joined integer;
  ringing integer;
  r record;
  final text;
begin
  select * into c from public.calls where id = p_call for update;
  if not found or c.status not in ('ringing', 'answered') then return; end if;
  select count(*) filter (where state = 'joined'), count(*) filter (where state = 'ringing')
    into joined, ringing from public.call_participants where call_id = p_call;

  if joined >= 2 then
    if c.status = 'ringing' then
      update public.calls set status = 'answered', answered_at = coalesce(answered_at, now()) where id = p_call;
    end if;
    return;
  end if;
  -- One person waiting while others are still being rung: keep ringing.
  if joined = 1 and ringing > 0 then return; end if;

  -- Nobody left to talk to: the call is over.
  for r in select user_id from public.call_participants where call_id = p_call and state = 'ringing' loop
    perform public.call__miss(p_call, r.user_id);
  end loop;
  update public.call_participants set state = 'left', left_at = now() where call_id = p_call and state = 'joined';
  final := case
    when c.answered_at is not null then 'ended'
    when p_cancel then 'cancelled'
    when exists (select 1 from public.call_participants where call_id = p_call and state = 'declined') then 'declined'
    when exists (select 1 from public.call_participants where call_id = p_call and state = 'busy') then 'busy'
    else 'missed' end;
  update public.calls set status = final, ended_at = now(), notes_by = null where id = p_call;
end $$;

create or replace function public.call__snapshot(p_call uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'call', to_jsonb(c),
    'people', coalesce((
      select jsonb_agg(jsonb_build_object('user_id', p.user_id, 'state', p.state, 'invited_by', p.invited_by,
        'invited_at', p.invited_at, 'joined_at', p.joined_at, 'left_at', p.left_at) order by p.invited_at, p.user_id)
      from public.call_participants p where p.call_id = c.id), '[]'::jsonb))
  from public.calls c where c.id = p_call;
$$;

revoke execute on function public.call__ring(uuid, uuid, uuid) from public, anon, authenticated;
revoke execute on function public.call__miss(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.call__settle(uuid, boolean) from public, anon, authenticated;
revoke execute on function public.call__snapshot(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------- older apps
-- An older copy of the app adds and changes rows in public.calls itself. Mirror that into
-- call_participants so both kinds of app see the same call. (Our own functions set nc.call_rpc
-- and are skipped here.)
create or replace function public.calls_direct() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  r record;
begin
  if coalesce(current_setting('nc.call_rpc', true), '') = '1' then return new; end if;
  perform set_config('nc.call_rpc', '1', true);
  if tg_op = 'INSERT' then
    if new.v = 1 and new.callee_id is not null then
      insert into public.call_participants (call_id, user_id, state, invited_by, joined_at)
        values (new.id, new.caller_id, 'joined', null, now()) on conflict do nothing;
      insert into public.call_participants (call_id, user_id, state, invited_by)
        values (new.id, new.callee_id, 'ringing', new.caller_id) on conflict do nothing;
      if new.status = 'ringing' then perform public.call__ring(new.id, new.callee_id, new.caller_id); end if;
    end if;
  elsif new.status is distinct from old.status then
    if new.status = 'answered' then
      update public.call_participants set state = 'joined', joined_at = now(), left_at = null
        where call_id = new.id and user_id = new.callee_id and state = 'ringing';
    elsif new.status in ('declined', 'busy') then
      update public.call_participants set state = new.status, left_at = now()
        where call_id = new.id and user_id = new.callee_id and state = 'ringing';
    end if;
    if new.status in ('declined', 'busy', 'missed', 'cancelled', 'ended') then
      for r in select user_id from public.call_participants where call_id = new.id and state = 'ringing' loop
        perform public.call__miss(new.id, r.user_id);
      end loop;
      update public.call_participants set state = 'left', left_at = now() where call_id = new.id and state = 'joined';
    end if;
  end if;
  perform set_config('nc.call_rpc', '', true);
  return new;
end $$;
revoke execute on function public.calls_direct() from public, anon, authenticated;

drop trigger if exists calls_notify on public.calls;
drop trigger if exists calls_direct on public.calls;
create trigger calls_direct after insert or update of status on public.calls
  for each row execute function public.calls_direct();

-- ---------------------------------------------------------------------------- what the app calls
-- Start a call with one or more people.
create or replace function public.call_start(p_id uuid, p_people uuid[], p_video boolean default false, p_conversation uuid default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  people uuid[];
  u uuid;
begin
  if not public.is_member() then raise exception 'Please sign in again.'; end if;
  select array_agg(id) into people from (
    select distinct p.id from public.profiles p where p.id = any (coalesce(p_people, '{}')) and p.active and p.id <> me) x;
  if people is null then raise exception 'Choose someone to call.'; end if;
  if array_length(people, 1) > 11 then raise exception 'A call can have up to 12 people.'; end if;
  if p_conversation is not null and not public.in_conversation(p_conversation) then p_conversation := null; end if;

  perform set_config('nc.call_rpc', '1', true);
  insert into public.calls (id, caller_id, callee_id, status, v, video, conversation_id)
    values (p_id, me, case when array_length(people, 1) = 1 then people[1] end, 'ringing', 2, coalesce(p_video, false), p_conversation);
  insert into public.call_participants (call_id, user_id, state, joined_at, seen_at) values (p_id, me, 'joined', now(), now());
  insert into public.call_participants (call_id, user_id, state, invited_by) select p_id, x, 'ringing', me from unnest(people) x;
  foreach u in array people loop
    perform public.call__ring(p_id, u, me);
  end loop;
  return public.call__snapshot(p_id);
end $$;

-- Answer, or join a group call that is still going.
create or replace function public.call_answer(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  c public.calls;
begin
  if not public.in_call(p_id) then raise exception 'This call isn''t for you.'; end if;
  perform set_config('nc.call_rpc', '1', true);
  select * into c from public.calls where id = p_id for update;
  if c.status in ('ringing', 'answered') then
    update public.call_participants set state = 'joined', joined_at = coalesce(joined_at, now()), left_at = null, seen_at = now()
      where call_id = p_id and user_id = me;
    perform public.call__settle(p_id);
  end if;
  return public.call__snapshot(p_id);
end $$;

create or replace function public.call_decline(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.in_call(p_id) then raise exception 'This call isn''t for you.'; end if;
  perform set_config('nc.call_rpc', '1', true);
  update public.call_participants set state = 'declined', left_at = now()
    where call_id = p_id and user_id = auth.uid() and state = 'ringing';
  perform public.call__settle(p_id);
  return public.call__snapshot(p_id);
end $$;

-- "I'm on another call."
create or replace function public.call_busy(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.in_call(p_id) then raise exception 'This call isn''t for you.'; end if;
  perform set_config('nc.call_rpc', '1', true);
  update public.call_participants set state = 'busy', left_at = now()
    where call_id = p_id and user_id = auth.uid() and state = 'ringing';
  perform public.call__settle(p_id);
  return public.call__snapshot(p_id);
end $$;

-- Hang up. The caller hanging up before anyone answers cancels the call (the others get "Missed call").
create or replace function public.call_leave(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  c public.calls;
  cancel boolean := false;
  r record;
begin
  if not public.in_call(p_id) then raise exception 'This call isn''t for you.'; end if;
  perform set_config('nc.call_rpc', '1', true);
  select * into c from public.calls where id = p_id for update;
  if c.status in ('ringing', 'answered') then
    update public.call_participants set state = case when state = 'ringing' then 'declined' else 'left' end, left_at = now()
      where call_id = p_id and user_id = me and state in ('joined', 'ringing');
    if c.status = 'ringing' and c.caller_id = me
       and not exists (select 1 from public.call_participants where call_id = p_id and state = 'joined') then
      cancel := true;
      for r in select user_id from public.call_participants where call_id = p_id and state = 'ringing' loop
        perform public.call__miss(p_id, r.user_id);
      end loop;
    end if;
    -- Whoever was taking notes has left: notes stop.
    update public.calls set notes_by = null where id = p_id and notes_by = me;
    perform public.call__settle(p_id, cancel);
  end if;
  return public.call__snapshot(p_id);
end $$;

-- Add people to a call that is going on (or ring someone again).
create or replace function public.call_invite(p_id uuid, p_people uuid[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  c public.calls;
  people uuid[];
  u uuid;
  n integer;
begin
  perform set_config('nc.call_rpc', '1', true);
  select * into c from public.calls where id = p_id for update;
  if not found or c.status not in ('ringing', 'answered')
     or not exists (select 1 from public.call_participants where call_id = p_id and user_id = me and state = 'joined') then
    raise exception 'The call has ended.';
  end if;
  select array_agg(id) into people from (
    select distinct p.id from public.profiles p
    where p.id = any (coalesce(p_people, '{}')) and p.active and p.id <> me
      and not exists (select 1 from public.call_participants x where x.call_id = p_id and x.user_id = p.id and x.state in ('joined', 'ringing'))) x;
  if people is null then return public.call__snapshot(p_id); end if;
  select count(*) into n from public.call_participants where call_id = p_id and state in ('joined', 'ringing');
  if n + array_length(people, 1) > 12 then raise exception 'A call can have up to 12 people.'; end if;
  insert into public.call_participants (call_id, user_id, state, invited_by, invited_at)
    select p_id, x, 'ringing', me, now() from unnest(people) x
    on conflict (call_id, user_id) do update set state = 'ringing', invited_by = me, invited_at = now(), left_at = null;
  foreach u in array people loop
    perform public.call__ring(p_id, u, me);
  end loop;
  return public.call__snapshot(p_id);
end $$;

-- "Still here", every 20 seconds while on a call. Also stops ringing someone after 45 seconds, and
-- hands back the call as it stands so the app can catch up on anything it missed.
create or replace function public.call_beat(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r record;
begin
  if not public.in_call(p_id) then raise exception 'This call isn''t for you.'; end if;
  perform set_config('nc.call_rpc', '1', true);
  update public.call_participants set seen_at = now() where call_id = p_id and user_id = auth.uid() and state = 'joined';
  for r in select user_id from public.call_participants
           where call_id = p_id and state = 'ringing' and invited_at < now() - interval '45 seconds' loop
    perform public.call__miss(p_id, r.user_id);
  end loop;
  perform public.call__settle(p_id);
  return public.call__snapshot(p_id);
end $$;

create or replace function public.call_get(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.in_call(p_id) then return null; end if;
  return public.call__snapshot(p_id);
end $$;

-- Calls ringing for me right now (checked when the app opens or comes back to the front).
create or replace function public.call_ringing() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(public.call__snapshot(p.call_id) order by p.invited_at desc), '[]'::jsonb)
  from public.call_participants p join public.calls c on c.id = p.call_id
  where p.user_id = auth.uid() and p.state = 'ringing' and c.status in ('ringing', 'answered')
    and p.invited_at > now() - interval '45 seconds';
$$;

-- The Calls screen: my recent calls with who was in each and whether there are notes.
create or replace function public.calls_recent(p_limit integer default 60) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x.j order by x.created_at desc), '[]'::jsonb) from (
    select c.created_at, public.call__snapshot(c.id) || jsonb_build_object(
      'notes', (select n.status from public.call_notes n where n.call_id = c.id),
      'typed', exists (select 1 from public.call_participants t where t.call_id = c.id and coalesce(btrim(t.notes), '') <> '')) as j
    from public.calls c join public.call_participants me on me.call_id = c.id and me.user_id = auth.uid()
    order by c.created_at desc limit least(greatest(coalesce(p_limit, 60), 1), 200)) x;
$$;

-- Turn automatic notes on or off. Everyone on the call sees who is taking them.
create or replace function public.call_notes_on(p_id uuid, p_on boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  c public.calls;
  who text;
begin
  perform set_config('nc.call_rpc', '1', true);
  select * into c from public.calls where id = p_id for update;
  if not found or c.status not in ('ringing', 'answered')
     or not exists (select 1 from public.call_participants where call_id = p_id and user_id = me and state = 'joined') then
    raise exception 'The call has ended.';
  end if;
  if p_on then
    if c.notes_by is not null and c.notes_by <> me then
      select short_name into who from public.profiles where id = c.notes_by;
      raise exception '% is already taking notes.', coalesce(who, 'Someone');
    end if;
    update public.calls set notes_by = me, notes_started_at = now() where id = p_id;
    insert into public.call_notes (call_id, status, started_by) values (p_id, 'recording', me)
      on conflict (call_id) do update set status = 'recording', error = null, updated_at = now();
  else
    -- Anyone on the call can stop the notes.
    update public.calls set notes_by = null where id = p_id;
  end if;
  return public.call__snapshot(p_id);
end $$;

-- Save what I typed in the notes pad.
create or replace function public.call_note(p_id uuid, p_text text) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.call_participants set notes = nullif(left(btrim(coalesce(p_text, '')), 8000), '')
    where call_id = p_id and user_id = auth.uid();
  if not found then raise exception 'This call isn''t for you.'; end if;
end $$;

-- One uploaded piece of the recording, ready to be written out.
create or replace function public.call_recording_add(p_id uuid, p_seq integer, p_path text, p_offset numeric, p_seconds numeric, p_speakers jsonb)
returns void
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
begin
  if not public.in_call(p_id) or not exists (select 1 from public.call_notes where call_id = p_id) then
    raise exception 'Notes aren''t on for this call.';
  end if;
  if p_path not like 'calls/' || p_id || '/' || me || '/%' then raise exception 'That recording isn''t yours.'; end if;
  insert into public.call_recordings (call_id, seq, user_id, path, offset_s, seconds, speakers)
    values (p_id, p_seq, me, p_path, greatest(coalesce(p_offset, 0), 0), greatest(coalesce(p_seconds, 0), 0), coalesce(p_speakers, '[]'::jsonb))
    on conflict (call_id, user_id, seq) do nothing;
end $$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'call_start(uuid, uuid[], boolean, uuid)', 'call_answer(uuid)', 'call_decline(uuid)', 'call_busy(uuid)', 'call_leave(uuid)',
    'call_invite(uuid, uuid[])', 'call_beat(uuid)', 'call_get(uuid)', 'call_ringing()', 'calls_recent(integer)',
    'call_notes_on(uuid, boolean)', 'call_note(uuid, text)', 'call_recording_add(uuid, integer, text, numeric, numeric, jsonb)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- ---------------------------------------------------------------------------- every minute
-- Tidy up: stop ringing after a minute, drop people whose app went away, end empty calls, ask for
-- the write-up of a call whose note-taker's app closed before asking, and clear old log lines.
create or replace function public.call_sweep() returns void
language plpgsql security definer set search_path = public as $$
declare
  r record;
  fn_url text;
  secret text;
begin
  perform set_config('nc.call_rpc', '1', true);
  for r in select p.call_id, p.user_id from public.call_participants p join public.calls c on c.id = p.call_id
           where c.status in ('ringing', 'answered') and p.state = 'ringing' and p.invited_at < now() - interval '60 seconds' loop
    perform public.call__miss(r.call_id, r.user_id);
  end loop;
  update public.call_participants p set state = 'left', left_at = now()
    from public.calls c
    where c.id = p.call_id and c.status in ('ringing', 'answered') and p.state = 'joined'
      and p.seen_at is not null and p.seen_at < now() - interval '90 seconds';
  for r in select id from public.calls where status in ('ringing', 'answered') and created_at > now() - interval '2 days' loop
    perform public.call__settle(r.id);
  end loop;
  -- Older apps never refresh seen_at: a call of theirs still open after six hours is over.
  update public.calls set status = case when answered_at is null then 'missed' else 'ended' end, ended_at = now(), notes_by = null
    where status in ('ringing', 'answered') and created_at < now() - interval '6 hours'
      and not exists (select 1 from public.call_participants p
                      where p.call_id = calls.id and p.state = 'joined' and p.seen_at > now() - interval '90 seconds');

  delete from public.call_log where at < now() - interval '30 days';

  -- Notes still marked "recording" a few minutes after the call ended (the note-taker's app closed
  -- before asking), or a write-up that stalled: ask for the write-up. Given up on after two hours.
  if exists (select 1 from public.call_notes n join public.calls c on c.id = n.call_id
             where c.status not in ('ringing', 'answered') and c.ended_at between now() - interval '2 hours' and now() - interval '3 minutes'
               and (n.status = 'recording' or (n.status = 'processing' and n.updated_at < now() - interval '10 minutes'))) then
    select decrypted_secret into fn_url from vault.decrypted_secrets where name = 'push_function_url';
    select decrypted_secret into secret from vault.decrypted_secrets where name = 'push_webhook_secret';
    if fn_url is not null and secret is not null then
      for r in select n.call_id from public.call_notes n join public.calls c on c.id = n.call_id
               where c.status not in ('ringing', 'answered') and c.ended_at between now() - interval '2 hours' and now() - interval '3 minutes'
                 and (n.status = 'recording' or (n.status = 'processing' and n.updated_at < now() - interval '10 minutes')) limit 5 loop
        perform net.http_post(
          url := regexp_replace(fn_url, '/send-push/?$', '/call-notes'),
          body := jsonb_build_object('action', 'finish', 'call_id', r.call_id),
          headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', secret),
          timeout_milliseconds := 120000);
      end loop;
    end if;
  end if;
end $$;
revoke execute on function public.call_sweep() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'northcroft-calls';
    perform cron.schedule('northcroft-calls', '* * * * *', 'select public.call_sweep()');
  end if;
end $$;
