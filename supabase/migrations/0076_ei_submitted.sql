-- EI pages, part 2: what was submitted is kept. The Drive function copies the chosen files into the EI's
-- Submitted folder, on the revision the log has just added. Opening the submission again takes the copies
-- back, so the log's revision goes with them as before.

/* Copies that were taken back, for the Drive function to move to the bin. */
create table public.ei_drive_bin (
  id bigint generated always as identity primary key,
  drive_file_id text,
  path text not null,
  created_at timestamptz not null default now()
);
alter table public.ei_drive_bin enable row level security;

/* Checks the files someone chose, finds the revision they belong to, and says which still need copying.
   Asked twice for the same files, it leaves out the ones that are there. */
create function public.ei_keep_plan(p_variation uuid, p_files uuid[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v record;
  k text;
  n int;
begin
  if auth.uid() is null or not public.is_member() then
    raise exception 'Please sign in again';
  end if;
  select * into v from public.variations where id = p_variation for update;
  if not found then
    raise exception 'That EI is no longer there';
  end if;
  if not public.ei_editor(v.id) then
    raise exception 'Only the people on this EI, the project''s leader and managers can choose what was sent.';
  end if;
  -- Files of this EI: its own (not what's kept already), its tasks' and its submissions'.
  select count(*) into n from public.attachments a
   where a.id = any (p_files) and a.conversation_id is null
     and ((a.variation_id = v.id and a.vo_round is null)
          or a.task_id in (select id from public.tasks where variation_id = v.id)
          or a.submission_id in (select id from public.submissions where variation_id = v.id));
  if n = 0 or n <> cardinality(array(select distinct x from unnest(p_files) x)) then
    raise exception 'One of those files is no longer there. Choose again.';
  end if;
  select e.r->>'key' into k from jsonb_array_elements(coalesce(v.submissions, '[]'::jsonb)) with ordinality e(r, o)
   where e.r->>'sent' ~ '^\d{4}-\d{2}-\d{2}$' order by (e.r->>'sent')::date desc, e.o desc limit 1;
  if k is null then
    if v.status not in ('evaluation', 'approved', 'agreed', 'closed') then
      raise exception 'This EI hasn''t been submitted yet';
    end if;
    -- Marked submitted in the log or in Excel without a revision: it gets one, with the day it went in.
    k := gen_random_uuid()::text;
    update public.variations set submissions = coalesce(submissions, '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
      'key', k, 'rev', null,
      'sent', coalesce((select max(s.sent_on) from public.submissions s where s.variation_id = v.id and s.status = 'sent'), v.submitted_date, public.riyadh_today()),
      'sent_note', null, 'submitted_value', null, 'assessed_value', null, 'response', null, 'response_on', null))
     where id = v.id;
  end if;
  return jsonb_build_object('round', k, 'project_id', v.project_id, 'files', coalesce((
    select jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name, 'mime', a.mime, 'size', a.size, 'path', a.path, 'drive_file_id', a.drive_file_id) order by a.created_at)
      from public.attachments a
     where a.id = any (p_files)
       and not exists (select 1 from public.attachments c where c.copied_from = a.id and c.variation_id = v.id and c.vo_round = k)), '[]'::jsonb));
end $$;
revoke execute on function public.ei_keep_plan(uuid, uuid[]) from public, anon;
grant execute on function public.ei_keep_plan(uuid, uuid[]) to authenticated;

CREATE OR REPLACE FUNCTION public.submission_before()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v record;
  k text;
  changed boolean;
begin
  new.title := btrim(new.title);
  new.rev := nullif(btrim(coalesce(new.rev, '')), '');
  new.details := nullif(btrim(coalesce(new.details, '')), '');

  -- A VO submission belongs to the VO's project.
  if new.variation_id is not null and (tg_op = 'INSERT' or new.variation_id is distinct from old.variation_id or new.project_id is distinct from old.project_id) then
    select id, project_id into v from public.variations where id = new.variation_id;
    if not found then
      raise exception 'That VO is no longer there';
    end if;
    new.project_id := v.project_id;
  end if;
  if new.variation_id is not null then
    new.kind := 'vo';
  elsif tg_op = 'INSERT' and new.kind = 'vo' then
    new.kind := 'other';
  end if;

  if tg_op = 'INSERT' then
    new.created_at := now();
    new.updated_at := now();
    new.updated_by := new.created_by;
    new.reminded := '{}';
    new.revision_key := null;
    new.sent_by := null;
  else
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    -- Reminders start again for a new deadline.
    if new.due_on is distinct from old.due_on then
      new.reminded := '{}';
    end if;
    changed := (new.project_id, new.variation_id, new.kind, new.title, new.rev, new.details, new.due_on, new.status, new.sent_on)
               is distinct from (old.project_id, old.variation_id, old.kind, old.title, old.rev, old.details, old.due_on, old.status, old.sent_on);
    if changed then
      new.updated_at := now();
      new.updated_by := coalesce(auth.uid(), old.updated_by);
    else
      new.updated_at := old.updated_at;
      new.updated_by := old.updated_by;
    end if;
  end if;

  if new.status = 'sent' and (tg_op = 'INSERT' or old.status <> 'sent') then
    -- Just marked sent.
    new.sent_on := coalesce(new.sent_on, public.riyadh_today());
    new.sent_by := auth.uid();
    if new.variation_id is not null and coalesce(current_setting('nx.vo_from_log', true), '') <> 'on' then
      -- It becomes the VO's next revision, so the VO log's latest submission is up to date.
      k := gen_random_uuid()::text;
      update public.variations
         set submissions = coalesce(submissions, '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
               'key', k,
               -- Its own revision name if it has one; otherwise the log calls it "3rd submission".
               'rev', new.rev,
               'sent', new.sent_on,
               'sent_note', null,
               'submitted_value', null,
               'assessed_value', null,
               'response', null,
               'response_on', null))
       where id = new.variation_id;
      new.revision_key := k;
    end if;
  elsif new.status = 'sent' then
    -- Still sent: the sent date can be corrected, and the VO revision follows it.
    new.sent_by := old.sent_by;
    new.revision_key := old.revision_key;
    new.sent_on := coalesce(new.sent_on, old.sent_on);
    if new.sent_on is distinct from old.sent_on and new.revision_key is not null and new.variation_id is not null then
      update public.variations x
         set submissions = (
           select coalesce(jsonb_agg(case when e.r->>'key' = new.revision_key then e.r || jsonb_build_object('sent', new.sent_on) else e.r end
                                     order by e.o), '[]'::jsonb)
             from jsonb_array_elements(x.submissions) with ordinality as e(r, o))
       where x.id = new.variation_id;
    end if;
  else
    if tg_op = 'UPDATE' and old.status = 'sent' and old.revision_key is not null and old.variation_id is not null then
      -- The copies kept in the EI's Submitted folder go back first. Whoever marked it can do that the same
      -- day; after that it's for whoever plans the project.
      if exists (select 1 from public.attachments a where a.variation_id = old.variation_id and a.vo_round = old.revision_key and a.copied_from is not null) then
        if auth.uid() is not null and not public.plans_project(old.project_id)
           and not (old.sent_by = auth.uid()
                    and (select min(a.created_at) from public.attachments a where a.variation_id = old.variation_id and a.vo_round = old.revision_key and a.copied_from is not null) > now() - interval '1 day') then
          raise exception 'What was submitted has been kept. % can open it again.', public.planner_name(old.project_id);
        end if;
        insert into public.ei_drive_bin (drive_file_id, path)
        select a.drive_file_id, a.path from public.attachments a
         where a.variation_id = old.variation_id and a.vo_round = old.revision_key and a.copied_from is not null;
        perform set_config('nx.ei_undo', 'on', true);
        delete from public.attachments a
         where a.variation_id = old.variation_id and a.vo_round = old.revision_key and a.copied_from is not null;
        perform set_config('nx.ei_undo', '', true);
      end if;
      -- Opened again (or no longer needed) after being marked sent: the revision it added goes,
      -- unless someone has added files, links, amounts or ECJV's reply to it since.
      update public.variations x
         set submissions = (
           select coalesce(jsonb_agg(e.r order by e.o), '[]'::jsonb)
             from jsonb_array_elements(x.submissions) with ordinality as e(r, o)
            where e.r->>'key' is distinct from old.revision_key)
       where x.id = old.variation_id
         and exists (select 1 from jsonb_array_elements(x.submissions) e(r)
                      where e.r->>'key' = old.revision_key
                        and e.r->>'submitted_value' is null and e.r->>'assessed_value' is null
                        and e.r->>'response' is null and e.r->>'response_on' is null)
         and not exists (select 1 from public.attachments a where a.variation_id = old.variation_id and a.vo_round = old.revision_key)
         and not exists (select 1 from public.drive_links l where l.variation_id = old.variation_id and l.vo_round = old.revision_key and l.removed_at is null);
    end if;
    new.sent_on := null;
    new.sent_by := null;
    new.revision_key := null;
  end if;
  return new;
end $function$;
