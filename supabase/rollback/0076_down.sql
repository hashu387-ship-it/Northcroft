-- Undoes 0076. Files already in Submitted stay on their revision.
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
drop function if exists public.ei_keep_plan(uuid, uuid[]);
drop table if exists public.ei_drive_bin;
