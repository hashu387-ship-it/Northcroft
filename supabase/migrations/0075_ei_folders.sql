-- EI pages, part 1: every EI has three folders. EI documents and Working are a label on the EI's files;
-- Submitted is the revision the log already keeps (vo_round with vo_side 'sent'), so the page and the full
-- log always show the same thing.
--
-- The people on an EI, whoever leads its project, managers and seniors add files. Everyone can open them.
-- What was submitted stays: only the leader, managers and seniors take a file off Submitted.

alter table public.attachments
  add column ei_folder text check (ei_folder in ('docs', 'work')),
  -- For a file in Submitted: the Working file it was copied from. Set by the server only. Not a
  -- reference, so a copy is still known as one after its Working file is deleted.
  add column copied_from uuid;
-- Asked twice, a file is kept once.
create unique index attachments_kept_once on public.attachments (copied_from, variation_id, vo_round) where copied_from is not null;

update public.attachments set ei_folder = 'docs' where variation_id is not null and vo_round is null;

-- ---------------------------------------------------------------------------
-- Who may do what
-- ---------------------------------------------------------------------------
create function public.plans_project_for(p_project uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p
     where p.id = p_user and p.active
       and (p.role = 'manager' or p.can_assign
            or exists (select 1 from public.project_members m where m.project_id = p_project and m.user_id = p.id and m.lead)));
$$;
create function public.ei_editor_for(p_variation uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.variations v join public.profiles p on p.id = p_user and p.active
     where v.id = p_variation and (p.id = any (v.owners) or public.plans_project_for(v.project_id, p.id)));
$$;
/* For the signed-in person. */
create function public.ei_editor(p_variation uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.ei_editor_for(p_variation, auth.uid());
$$;
revoke execute on function public.plans_project_for(uuid, uuid), public.ei_editor_for(uuid, uuid), public.ei_editor(uuid) from public, anon, authenticated;
grant execute on function public.ei_editor(uuid) to authenticated;
grant execute on function public.plans_project_for(uuid, uuid), public.ei_editor_for(uuid, uuid) to service_role;

-- ---------------------------------------------------------------------------
-- Adding a file. Uploads to Google Drive come in as the service, so the rule reads who uploaded it.
-- Runs before attachments_before, which works out the version number.
-- ---------------------------------------------------------------------------
create function public.ei_file_before() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  who uuid := coalesce(auth.uid(), new.uploaded_by);
  o record;
  v record;
begin
  if new.version_of is not null then
    select variation_id, ei_folder, vo_round, vo_side, copied_from into o from public.attachments where id = new.version_of;
    if o.variation_id is not null and o.vo_round is not null and coalesce(o.vo_side, 'sent') = 'sent' then
      -- What was submitted is never changed: an edited copy is the next version of the Working file.
      new.vo_round := null;
      new.vo_side := null;
      new.ei_folder := 'work';
      new.version_of := (select id from public.attachments where id = o.copied_from);
    elsif o.variation_id is not null and new.vo_round is null and new.ei_folder is null then
      new.ei_folder := o.ei_folder;
    end if;
  end if;
  if auth.uid() is not null or new.variation_id is null then
    new.copied_from := null;
  end if;
  if new.variation_id is null then
    new.ei_folder := null;
    return new;
  end if;
  -- Held until the file is in, so a submission can't be opened again halfway through a copy.
  select id, project_id, submissions into v from public.variations where id = new.variation_id for share;
  if not found then
    raise exception 'That EI is no longer there';
  end if;
  if new.copied_from is not null and not exists (
       select 1 from jsonb_array_elements(coalesce(v.submissions, '[]'::jsonb)) r where r->>'key' = new.vo_round) then
    raise exception 'It was opened again before the files were copied';
  end if;
  new.project_id := v.project_id;
  new.ei_folder := case when new.vo_round is null then coalesce(new.ei_folder, 'docs') end;
  if who is null then
    return new;
  end if;
  if not public.ei_editor_for(v.id, who) then
    raise exception 'Only the people on this EI, the project''s leader and managers can add files to it.';
  end if;
  if new.vo_round is not null and coalesce(new.vo_side, 'sent') = 'sent' and new.copied_from is null
     and not public.plans_project_for(v.project_id, who) then
    raise exception 'Add it to Working first, then choose it for Submitted.';
  end if;
  return new;
end $$;
create trigger attachments_a_ei before insert on public.attachments
  for each row when (new.variation_id is not null or new.version_of is not null or new.ei_folder is not null or new.copied_from is not null)
  execute function public.ei_file_before();
revoke execute on function public.ei_file_before() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Moving a file between EI documents and Working
-- ---------------------------------------------------------------------------
create function public.move_ei_file(p_file uuid, p_folder text) returns void
language plpgsql security definer set search_path = public as $$
declare
  a record;
begin
  if auth.uid() is null or not public.is_member() then
    raise exception 'Please sign in again';
  end if;
  select id, name, variation_id, project_id, vo_round, ei_folder into a from public.attachments where id = p_file;
  if a.variation_id is null then
    raise exception 'That file is no longer there';
  end if;
  if p_folder is null or p_folder not in ('docs', 'work') then
    raise exception 'Choose EI documents or Working';
  end if;
  if a.vo_round is not null then
    raise exception 'What was submitted stays where it is';
  end if;
  if not public.ei_editor(a.variation_id) then
    raise exception 'Only the people on this EI, the project''s leader and managers can move its files.';
  end if;
  if a.ei_folder is distinct from p_folder then
    update public.attachments set ei_folder = p_folder where id = a.id;
    insert into public.activity (project_id, entity, entity_id, actor_id, action, details)
    values (a.project_id, 'variation', a.variation_id, auth.uid(), 'file_moved', jsonb_build_object('name', a.name, 'folder', p_folder, 'vo_number', (select vo_number from public.variations where id = a.variation_id)));
  end if;
end $$;
revoke execute on function public.move_ei_file(uuid, text) from public, anon;
grant execute on function public.move_ei_file(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Taking a file off
-- ---------------------------------------------------------------------------
alter policy "delete attachments" on public.attachments using (
  case when variation_id is null then uploaded_by = auth.uid() or public.can_assign()
       when vo_round is not null and coalesce(vo_side, 'sent') = 'sent' then public.plans_project(project_id)
       else uploaded_by = auth.uid() or public.plans_project(project_id) end);

/* A stored file (not in Drive) that was submitted, for anyone who can't take it off. */
create function public.stored_file_kept(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.attachments a
     where a.path = p_name and a.variation_id is not null and a.vo_round is not null
       and coalesce(a.vo_side, 'sent') = 'sent' and not public.plans_project(a.project_id));
$$;
revoke execute on function public.stored_file_kept(text) from public, anon;
grant execute on function public.stored_file_kept(text) to authenticated;
alter policy "owner or assigner deletes files" on storage.objects
  using (bucket_id = 'files' and (owner = auth.uid() or public.can_assign()) and not public.stored_file_kept(name));

/* The page's history says what was taken off, and by whom. */
create function public.ei_file_gone() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- Not for the copies an undo takes back (0076).
  if auth.uid() is not null and coalesce(current_setting('nx.ei_undo', true), '') <> 'on'
     and exists (select 1 from public.variations where id = old.variation_id) then
    insert into public.activity (project_id, entity, entity_id, actor_id, action, details)
    values (old.project_id, 'variation', old.variation_id, auth.uid(), 'file_removed',
            jsonb_build_object('name', old.name, 'folder', case when old.vo_round is null then coalesce(old.ei_folder, 'docs') when old.vo_side = 'assessment' then 'reply' else 'sent' end,
              'vo_number', (select vo_number from public.variations where id = old.variation_id)));
  end if;
  return null;
end $$;
create trigger attachments_ei_gone after delete on public.attachments
  for each row when (old.variation_id is not null) execute function public.ei_file_gone();
revoke execute on function public.ei_file_gone() from public, anon, authenticated;

-- Links (OneDrive and others) on an EI follow the same rule.
alter policy "team adds drive links" on public.drive_links with check (
  public.is_member() and added_by = auth.uid() and removed_at is null
  and (comment_id is null or exists (select 1 from public.comments c where c.id = drive_links.comment_id and c.author_id = auth.uid()))
  and (variation_id is null or public.ei_editor(variation_id)));
alter policy "adder or seniors take links off" on public.drive_links
  using (public.is_member() and (added_by = auth.uid() or public.can_assign() or (variation_id is not null and public.plans_project(project_id))));

-- ---------------------------------------------------------------------------
-- The EI's own folders in Google Drive, made by the Drive function when they're first needed
-- ---------------------------------------------------------------------------
create table public.ei_drive_folders (
  variation_id uuid primary key references public.variations(id) on delete cascade,
  name text,
  root_id text,
  docs_id text,
  work_id text,
  sent_id text
);
alter table public.ei_drive_folders enable row level security;
create policy "team sees the folders" on public.ei_drive_folders for select to authenticated using (public.is_member());

/* Two people can open the same EI at once: the first folder written is the one that counts.
   p_was: the folder it replaces, when that one is gone from Drive. */
create function public.ei_folder_won(p_variation uuid, p_kind text, p_id text, p_was text default null, p_name text default null) returns text
language plpgsql security definer set search_path = public as $$
declare
  got text;
begin
  if p_kind not in ('root', 'docs', 'work', 'sent') then
    raise exception 'Unknown folder';
  end if;
  insert into public.ei_drive_folders (variation_id) values (p_variation) on conflict do nothing;
  execute format('update public.ei_drive_folders set %1$I = $1 where variation_id = $2 and (%1$I is null or %1$I = $3)', p_kind || '_id') using p_id, p_variation, p_was;
  if p_kind = 'root' and p_name is not null then
    update public.ei_drive_folders set name = p_name where variation_id = p_variation;
  end if;
  execute format('select %I from public.ei_drive_folders where variation_id = $1', p_kind || '_id') into got using p_variation;
  return got;
end $$;
revoke execute on function public.ei_folder_won(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.ei_folder_won(uuid, text, text, text, text) to service_role;
