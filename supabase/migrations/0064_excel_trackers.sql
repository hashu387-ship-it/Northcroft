-- Live trackers from Excel files in OneDrive.
--
-- A manager signs in to Microsoft once (Settings > Excel trackers) and adds a tracker by pasting
-- the Excel file's share link. Every minute the database asks the `tracker` Edge Function to look
-- at each file. Only when the file has changed since last time does the function download it,
-- read the progress (packages, people, floors) and save it here, so the team sees the new figures
-- straight away.
--
-- Secrets (the Microsoft app's client ID and secret, the sign-in tokens, the state-signing key)
-- live in Supabase Vault and are read and written only by the Edge Function (service role).

alter table public.app_settings
  add column if not exists ms_account text,
  add column if not exists ms_connected_at timestamptz;

/* ---------------------------------------------------------------- trackers */
-- What the team sees: the latest figures read from each Excel file.
create table if not exists public.trackers (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects(id) on delete set null,
  title text not null,
  -- The figures read from the sheet: zones, packages, people, totals (see the tracker function).
  data jsonb,
  overall numeric,
  -- When the Excel file was last saved, and by whom (from OneDrive).
  file_changed_at timestamptz,
  file_changed_by text,
  file_name text,
  web_url text,
  -- When the figures here were last read from the file.
  synced_at timestamptz,
  status text not null default 'pending' check (status in ('pending', 'ok', 'error')),
  error text,
  active boolean not null default true,
  sort integer not null default 0,
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists trackers_project on public.trackers (project_id);

-- Where each tracker's file is. Only managers can see it; only the Edge Function writes it.
create table if not exists public.tracker_sources (
  tracker_id uuid primary key references public.trackers(id) on delete cascade,
  share_url text not null,
  drive_id text,
  item_id text,
  ctag text,
  checked_at timestamptz,
  fails integer not null default 0
);

-- One row per tracker per day (the last figures of the day), for the progress-over-time chart.
create table if not exists public.tracker_history (
  tracker_id uuid not null references public.trackers(id) on delete cascade,
  day date not null,
  overall numeric,
  zones jsonb,
  packages jsonb,
  recorded_at timestamptz not null default now(),
  primary key (tracker_id, day)
);

alter table public.trackers enable row level security;
alter table public.tracker_sources enable row level security;
alter table public.tracker_history enable row level security;

drop policy if exists "team sees trackers" on public.trackers;
create policy "team sees trackers" on public.trackers for select to authenticated using (public.is_member());
-- Managers can rename a tracker, move it to another project, put it in order, or remove it.
-- Adding one goes through the Edge Function, which checks the file first.
drop policy if exists "managers change trackers" on public.trackers;
create policy "managers change trackers" on public.trackers for update to authenticated
  using (public.is_manager()) with check (public.is_manager());
drop policy if exists "managers remove trackers" on public.trackers;
create policy "managers remove trackers" on public.trackers for delete to authenticated using (public.is_manager());

drop policy if exists "managers see tracker files" on public.tracker_sources;
create policy "managers see tracker files" on public.tracker_sources for select to authenticated using (public.is_manager());

drop policy if exists "team sees tracker history" on public.tracker_history;
create policy "team sees tracker history" on public.tracker_history for select to authenticated using (public.is_member());

-- The figures come only from the file: from the app a manager can change the name, project,
-- order and whether it's on, nothing else.
create or replace function public.protect_tracker_figures() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  if (new.data, new.overall, new.file_changed_at, new.file_changed_by, new.file_name, new.web_url, new.synced_at, new.status, new.error, new.created_by, new.created_at)
     is distinct from (old.data, old.overall, old.file_changed_at, old.file_changed_by, old.file_name, old.web_url, old.synced_at, old.status, old.error, old.created_by, old.created_at) then
    raise exception 'The tracker figures come from the Excel file';
  end if;
  return new;
end $$;
drop trigger if exists trackers_protect_figures on public.trackers;
create trigger trackers_protect_figures before update on public.trackers
  for each row execute function public.protect_tracker_figures();

-- The Microsoft account columns are set only by the Edge Function.
create or replace function public.protect_ms_columns() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  if (new.ms_account, new.ms_connected_at) is distinct from (old.ms_account, old.ms_connected_at) then
    raise exception 'Connect Microsoft from Settings > Excel trackers';
  end if;
  return new;
end $$;
drop trigger if exists app_settings_protect_ms on public.app_settings;
create trigger app_settings_protect_ms before update on public.app_settings
  for each row execute function public.protect_ms_columns();

revoke execute on function public.protect_tracker_figures() from public, anon, authenticated;
revoke execute on function public.protect_ms_columns() from public, anon, authenticated;

/* ---------------------------------------------------------------- vault */
create or replace function public.get_ms_config() returns jsonb
language sql security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(name, decrypted_secret), '{}'::jsonb)
  from vault.decrypted_secrets
  where name in ('ms_client_id', 'ms_client_secret', 'ms_refresh_token', 'ms_access_token', 'ms_access_until', 'ms_state_secret');
$$;

-- An empty value clears a secret.
create or replace function public.set_ms_secret(p_name text, p_value text) returns void
language plpgsql security definer set search_path = public as $$
declare sid uuid;
begin
  if p_name not in ('ms_client_id', 'ms_client_secret', 'ms_refresh_token', 'ms_access_token', 'ms_access_until', 'ms_state_secret') then
    raise exception 'Unknown Microsoft setting %', p_name;
  end if;
  select id into sid from vault.secrets where name = p_name;
  if sid is null then
    perform vault.create_secret(coalesce(p_value, ''), p_name);
  else
    perform vault.update_secret(sid, coalesce(p_value, ''));
  end if;
end $$;

revoke execute on function public.get_ms_config() from public, anon, authenticated;
revoke execute on function public.set_ms_secret(text, text) from public, anon, authenticated;
grant execute on function public.get_ms_config() to service_role;
grant execute on function public.set_ms_secret(text, text) to service_role;

-- A random key that signs the Microsoft sign-in link's state.
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'ms_state_secret') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'ms_state_secret');
  end if;
end $$;

/* ---------------------------------------------------------------- every minute */
-- Ask the tracker function to look at the files, but only while Microsoft is connected and
-- there's a tracker to watch.
create or replace function public.request_tracker_sync() returns void
language plpgsql security definer set search_path = public as $$
declare
  fn_url text;
  secret text;
begin
  if not exists (select 1 from public.trackers where active) then return; end if;
  if (select ms_connected_at from public.app_settings where id = 1) is null then return; end if;
  select regexp_replace(decrypted_secret, '/send-push/?$', '/tracker') into fn_url from vault.decrypted_secrets where name = 'push_function_url';
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'push_webhook_secret';
  if fn_url is null or secret is null then return; end if;
  perform net.http_post(
    url := fn_url,
    body := jsonb_build_object('mode', 'sync'),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', secret),
    timeout_milliseconds := 55000
  );
end $$;
revoke execute on function public.request_tracker_sync() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'northcroft-trackers';
    perform cron.schedule('northcroft-trackers', '* * * * *', 'select public.request_tracker_sync()');
  end if;
end $$;

/* ---------------------------------------------------------------- live */
do $$
begin
  alter publication supabase_realtime add table public.trackers;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.tracker_history;
exception when duplicate_object then null;
end $$;
