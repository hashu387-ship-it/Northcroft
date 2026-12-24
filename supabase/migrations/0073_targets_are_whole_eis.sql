-- Release 2 of the new app: a target is a whole EI. Its task holds the date, the people and the
-- percentage; the VO log keeps the same date and people, so there is one plan and it can't drift.
--   * Whoever leads a project plans its EIs: dates and people. Managers and seniors plan any of them.
--     Everyone on an EI can move its percentage; only a planner moves its date.
--   * When the task is approved the EI becomes "Ready for Submission", and when its submission is
--     marked sent it becomes "Submitted". Opened again, it goes back to the words it had.
--   * Changed in the log instead, by hand or from Excel, the task and the submission follow it.

alter table public.tasks add column if not exists variation_id uuid references public.variations(id) on delete set null;
-- What the log said before the task was approved, or the submission was sent, to put back if it's opened again.
alter table public.tasks add column if not exists vo_words text;
alter table public.submissions add column if not exists vo_words text;
create index if not exists tasks_variation_idx on public.tasks (variation_id) where variation_id is not null;

/* ---------------------------------------------------------------- who plans */
create or replace function public.plans_project(p_project uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.can_assign() or public.leads_project(p_project);
$$;
revoke all on function public.plans_project(uuid) from public, anon;
grant execute on function public.plans_project(uuid) to authenticated;

-- The name to ask: the project's leader, or whoever approves tasks when nobody leads it.
create or replace function public.planner_name(p_project uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select x.short_name from public.project_members m join public.profiles x on x.id = m.user_id
      where m.project_id = p_project and m.lead and x.active limit 1),
    (select short_name from public.profiles where id = (public.task_approver_ids())[1]),
    'A manager');
$$;
revoke all on function public.planner_name(uuid) from public, anon, authenticated;

/* ---------------------------------------------------------------- what a leader can change */
-- As before, except the parts about variation_id.
CREATE OR REPLACE FUNCTION public.guard_task()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  uid uuid := auth.uid();
  assigner boolean;
  c record;
  who text;
  -- True when this approval moved the task on to the final checker.
  passed_on boolean := false;
  -- The first checker chose to finish it themselves instead of sending it to the final checker.
  finish_here boolean := false;
  approver boolean;
  aname text;
  -- A team leader putting right a task they gave their own team.
  by_leader boolean := false;
begin
  select * into c from public.task_signoff_checkers();

  if tg_op = 'INSERT' then
    new.created_by := coalesce(new.created_by, uid);
    new.hold := null;
    new.hold_reason := null;
    new.hold_by := null;
    new.hold_at := null;
    new.finished_by_first := false;
    new.approval_note := null;
    new.approval_at := null;
    new.approval_by := null;
    if uid is not null and not public.can_assign() then
      -- A team member's own task waits for the approver's OK before anything starts.
      if new.created_by is distinct from uid then
        raise exception 'You can only make tasks as yourself';
      end if;
      -- A leader's task for their own project's team goes straight out.
      new.approval := case when public.leads_task(uid, new.project_id, new.assignees) then null else 'pending' end;
      new.status := 'todo';
      new.recurring_id := null;
      if new.variation_id is not null and not public.leads_project(new.project_id) then
        raise exception '% plans this project. Ask them to give it out.', public.planner_name(new.project_id);
      end if;
      new.reviewer_id := coalesce((public.task_approver_ids())[1], new.created_by);
    else
      new.approval := null;
    end if;
    new.reviewer_id := coalesce(new.reviewer_id, new.created_by);
    new.review_stage := null;
    new.first_ok_by := null;
    new.first_ok_at := null;
    if new.status = 'in_review' then
      new.submitted_at := now();
      new.review_stage := public.review_stage_for(new.assignees, c.first_id, c.final_id);
    end if;
    if new.status = 'done' then new.completed_at := now(); new.approved_by := coalesce(uid, new.created_by); end if;
    return new;
  end if;

  new.updated_at := now();

  -- A task waiting for approval (or turned down).
  if uid is not null and (old.approval is not null or new.approval is not null) then
    if old.approval is null then
      raise exception 'This task has already been approved';
    end if;
    if public.is_task_approver() then
      if new.approval is distinct from old.approval then
        if new.approval is null then
          new.approval_note := null;
          new.approval_at := now();
          new.approval_by := uid;
        elsif new.approval = 'declined' then
          new.approval_at := now();
          new.approval_by := uid;
        else
          new.approval_note := null;
          new.approval_at := null;
          new.approval_by := null;
        end if;
      else
        new.approval_note := coalesce(new.approval_note, old.approval_note);
        new.approval_at := old.approval_at;
        new.approval_by := old.approval_by;
      end if;
    elsif uid = old.created_by then
      -- The person who asked changes their request, or asks again after a no.
      if new.approval is null then
        select short_name into who from public.profiles where id = (public.task_approver_ids())[1];
        raise exception '% approves the tasks the team makes', coalesce(who, 'A manager');
      end if;
      if old.approval = 'declined' and new.approval = 'pending' then
        new.approval_note := null;
        new.approval_at := null;
        new.approval_by := null;
      else
        new.approval := old.approval;
        new.approval_note := old.approval_note;
        new.approval_at := old.approval_at;
        new.approval_by := old.approval_by;
      end if;
      new.created_by := old.created_by;
      new.recurring_id := old.recurring_id;
      new.reviewer_id := old.reviewer_id;
    else
      raise exception 'This task is waiting for approval';
    end if;

    if new.approval is not null then
      -- Nothing starts until it's approved.
      new.status := old.status;
      new.review_stage := old.review_stage;
      new.first_ok_by := old.first_ok_by;
      new.first_ok_at := old.first_ok_at;
      new.submitted_at := old.submitted_at;
      new.completed_at := old.completed_at;
      new.approved_by := old.approved_by;
      new.changes_note := old.changes_note;
      return new;
    end if;
    -- Approved just now: from here it's an ordinary task.
  end if;

  -- On hold: the people on it ask, the approver decides (and can hold any open task).
  if uid is not null then
    approver := public.is_task_approver();
    select short_name into aname from public.profiles where id = (public.task_approver_ids())[1];
    if new.hold is distinct from old.hold then
      if new.hold is not null and old.status not in ('todo', 'in_progress') then
        raise exception 'Only open tasks can go on hold';
      end if;
      if approver then
        if new.hold = 'asked' then
          new.hold := 'on';
        end if;
        if new.hold = 'on' then
          new.hold_reason := coalesce(nullif(btrim(new.hold_reason), ''), old.hold_reason);
          new.hold_by := case when old.hold = 'asked' then old.hold_by else uid end;
          new.hold_at := now();
        else
          -- Off hold, or an ask turned down (hold_reason then carries the approver's note).
          new.hold_reason := case when old.hold = 'asked' then nullif(btrim(new.hold_reason), '') else null end;
          new.hold_by := null;
          new.hold_at := null;
        end if;
      elsif old.hold is null and new.hold = 'asked' and uid = any (old.assignees) then
        if coalesce(btrim(new.hold_reason), '') = '' then
          raise exception 'Say why it needs to go on hold';
        end if;
        new.hold_reason := btrim(new.hold_reason);
        new.hold_by := uid;
        new.hold_at := now();
      elsif old.hold = 'asked' and new.hold is null and old.hold_by = uid then
        -- Taking back their own ask.
        new.hold_reason := null;
        new.hold_by := null;
        new.hold_at := null;
      else
        raise exception '% decides on holds. Ask to put it on hold instead.', coalesce(aname, 'A manager');
      end if;
    else
      new.hold_reason := old.hold_reason;
      new.hold_by := old.hold_by;
      new.hold_at := old.hold_at;
    end if;
    if new.hold = 'on' and new.status is distinct from old.status then
      raise exception 'This task is on hold. % takes it off hold first.', coalesce(aname, 'A manager');
    end if;

    -- Only the first checker can finish a task without the final checker.
    finish_here := coalesce(new.finished_by_first, false) and not coalesce(old.finished_by_first, false)
                   and c.first_id is not null and uid = c.first_id;
    new.finished_by_first := old.finished_by_first;
  end if;

  if uid is not null then
    -- Only this trigger moves a task through the sign-off.
    new.review_stage := old.review_stage;
    new.first_ok_by := old.first_ok_by;
    new.first_ok_at := old.first_ok_at;

    assigner := public.can_assign();
    if not assigner then
      if old.variation_id is not null then
        -- An EI's task is planned by whoever leads its project, whoever made it. They can add their own team.
        by_leader := public.leads_project(old.project_id) and new.project_id is not distinct from old.project_id
                 and cardinality(new.assignees) > 0
                 and not exists (select 1 from unnest(new.assignees) x
                                  where not (x = any (old.assignees))
                                    and not exists (select 1 from public.project_members m
                                                     where m.project_id = old.project_id and m.user_id = x));
      else
        by_leader := old.created_by = uid and public.leads_task(uid, old.project_id, old.assignees)
                 and public.leads_task(uid, new.project_id, new.assignees);
      end if;
      if not (uid = any (old.assignees)) and not by_leader then
        raise exception 'You can only update tasks you''re on';
      end if;
      if not (uid = any (old.assignees)) and new.status is distinct from old.status then
        raise exception 'Only the people on a task can move it along';
      end if;
      if (new.reviewer_id, new.created_by, new.recurring_id)
         is distinct from (old.reviewer_id, old.created_by, old.recurring_id)
         or (new.assignees is distinct from old.assignees and not by_leader) then
        raise exception 'Only a manager or a senior can change who''s on a task';
      end if;
      if new.variation_id is distinct from old.variation_id
         or (old.variation_id is not null and new.due_date is distinct from old.due_date and not public.leads_project(old.project_id)) then
        raise exception '% plans this project. Ask them to change the date.', public.planner_name(old.project_id);
      end if;
      if new.status = 'done' and old.status <> 'done' then
        raise exception 'Submit the task for review instead of closing it';
      end if;
      if old.status = 'done' and new.status <> 'done' then
        raise exception 'Only a reviewer can reopen a finished task';
      end if;
    end if;

    -- Two steps: the first checker, then the final checker.
    if c.final_id is not null and new.status = 'done' and old.status <> 'done' then
      if old.status = 'in_review' and old.review_stage = 'first' then
        if uid is distinct from c.first_id then
          select short_name into who from public.profiles where id = c.first_id;
          raise exception '% checks this first. It comes to you after that.', coalesce(who, 'The first checker');
        end if;
        if not (c.final_id = any (new.assignees)) and not finish_here then
          passed_on := true;
        end if;
      elsif old.status = 'in_review' and old.review_stage = 'final' then
        if uid is distinct from c.final_id then
          select short_name into who from public.profiles where id = c.final_id;
          raise exception '% approves this one.', coalesce(who, 'The final checker');
        end if;
      elsif uid is distinct from c.final_id and not (c.final_id = any (new.assignees)) and not finish_here and not (c.first_id is null and public.is_manager()) then
        -- Approved or marked done by anyone else: it goes on to the final checker.
        passed_on := true;
      end if;
      if passed_on then
        new.status := 'in_review';
        new.review_stage := 'final';
        new.first_ok_by := uid;
        new.first_ok_at := now();
      end if;
    end if;
  end if;

  if new.status is distinct from old.status then
    if new.status = 'in_review' then
      new.submitted_at := now();
      new.changes_note := null;
      if not passed_on then
        -- Handed in: whose turn is it?
        new.review_stage := public.review_stage_for(new.assignees, c.first_id, c.final_id);
        new.first_ok_by := null;
        new.first_ok_at := null;
        -- The first checker handing in their own task has checked it already.
        if new.review_stage = 'final' and c.first_id is not null and c.first_id = any (new.assignees) then
          new.first_ok_by := c.first_id;
          new.first_ok_at := now();
        end if;
      end if;
    end if;
    if new.status = 'done' then
      new.completed_at := now();
      new.approved_by := coalesce(uid, new.approved_by);
      new.review_stage := null;
      new.finished_by_first := finish_here and not passed_on;
    end if;
    if new.status not in ('todo', 'in_progress') and new.hold = 'asked' then
      new.hold := null;
      new.hold_reason := null;
      new.hold_by := null;
      new.hold_at := null;
    end if;
    if new.status not in ('in_review', 'done') then
      new.review_stage := null;
      new.first_ok_by := null;
      new.first_ok_at := null;
    end if;
    if old.status = 'done' and new.status <> 'done' then
      new.completed_at := null;
      new.approved_by := null;
      new.finished_by_first := false;
    end if;
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.my_team_task(p_task uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (select 1 from public.tasks t where t.id = p_task and t.approval is null and t.status <> 'done'
                  and ((t.created_by = auth.uid() and public.leads_task(auth.uid(), t.project_id, t.assignees))
                       or (t.variation_id is not null and public.leads_project(t.project_id))));
$function$;

drop policy if exists "assigners or assignee edit tasks" on public.tasks;
create policy "assigners or assignee edit tasks" on public.tasks for update to authenticated
  using (public.can_assign() or auth.uid() = any (assignees) or (approval is not null and created_by = auth.uid())
         or ((created_by = auth.uid() or variation_id is not null) and public.leads_project(project_id)))
  with check (public.can_assign() or auth.uid() = any (assignees) or (approval is not null and created_by = auth.uid())
         or ((created_by = auth.uid() or variation_id is not null) and public.leads_project(project_id)));

/* ---------------------------------------------------------------- one date, one team */
create or replace function public.task_vo_before()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.variation_id is not null and (tg_op = 'INSERT' or new.variation_id is distinct from old.variation_id) then
    if not exists (select 1 from public.variations v where v.id = new.variation_id and v.project_id = new.project_id) then
      raise exception 'That EI belongs to another project';
    end if;
  end if;
  if tg_op = 'UPDATE' and new.variation_id is not null and new.status = 'done' and old.status <> 'done' then
    new.vo_words := (select v.log_status from public.variations v where v.id = new.variation_id and v.status in ('identified', 'requested', 'quoted'));
  end if;
  return new;
end $$;
revoke all on function public.task_vo_before() from public, anon, authenticated;
drop trigger if exists tasks_vo_before on public.tasks;
create trigger tasks_vo_before before insert or update on public.tasks for each row execute function public.task_vo_before();

create or replace function public.task_vo_after()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  u uuid;
begin
  if new.variation_id is null or new.approval is not null then
    return null;
  end if;

  if new.status <> 'done' then
    update public.variations v set expected_completion = new.due_date, owners = new.assignees
     where v.id = new.variation_id and (v.expected_completion, v.owners) is distinct from (new.due_date, new.assignees);
  end if;
  if tg_op = 'INSERT' then
    return null;
  end if;

  -- A leader moved the date: whoever approves tasks hears it once, with the date it had.
  if uid is not null and new.due_date is distinct from old.due_date and not public.can_assign() then
    foreach u in array public.task_approver_ids() loop
      if not (u = any (new.assignees)) then
        perform public.notify(u, 'task_updated',
          public.actor_name(uid) || case when new.due_date is null then ' took the date off ' || new.title
                                         else ' moved ' || new.title || ' to ' || to_char(new.due_date, 'Dy FMDD Mon') end,
          concat_ws(' · ', (select name from public.projects where id = new.project_id),
                    'It was ' || to_char(old.due_date, 'Dy FMDD Mon')),
          '/tasks/' || new.id, uid, new.id, new.project_id);
      end if;
    end loop;
  end if;

  if new.status = 'done' and old.status <> 'done' then
    perform set_config('nx.vo_quiet', 'on', true);
    update public.variations set status = 'recommended', log_status = 'Ready for Submission'
     where id = new.variation_id and status in ('identified', 'requested', 'quoted');
    perform set_config('nx.vo_quiet', '', true);
  elsif old.status = 'done' and new.status <> 'done' then
    -- Opened again before it was sent: back to being prepared.
    perform set_config('nx.vo_quiet', 'on', true);
    update public.variations set status = 'requested', log_status = coalesce(new.vo_words, 'Under Preparation')
     where id = new.variation_id and status = 'recommended' and log_status = 'Ready for Submission';
    perform set_config('nx.vo_quiet', '', true);
  end if;
  return null;
end $$;
revoke all on function public.task_vo_after() from public, anon, authenticated;
drop trigger if exists tasks_vo_after on public.tasks;
create trigger tasks_vo_after after insert or update on public.tasks for each row execute function public.task_vo_after();

-- The same the other way: changed in the VO log, by hand or by an Excel update.
--   * A new date or new people move to the task. A blank date in the file doesn't take the target away.
--   * The log says it has gone in (or isn't needed): what was still open to submit is closed with it. The log
--     already has the round and tells people itself, so the submission adds neither.
create or replace function public.variation_task_after()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  gone text := case when new.status in ('evaluation', 'approved', 'agreed', 'closed') then 'sent'
                    when new.status in ('rejected', 'withdrawn') then 'cancelled' end;
  sent date;
begin
  if (new.expected_completion, new.owners) is distinct from (old.expected_completion, old.owners) then
    update public.tasks t
       set due_date = coalesce(new.expected_completion, t.due_date),
           assignees = case when cardinality(new.owners) > 0 then new.owners else t.assignees end
     where t.variation_id = new.id and t.status <> 'done' and t.approval is null
       and (t.due_date is distinct from coalesce(new.expected_completion, t.due_date)
            or (cardinality(new.owners) > 0 and t.assignees is distinct from new.owners));
  end if;
  if gone is not null and new.status is distinct from old.status and coalesce(current_setting('nx.vo_quiet', true), '') <> 'on' then
    -- The day the log gives for it, if it came with one.
    if gone = 'sent' and new.submissions is distinct from old.submissions then
      select max((e->>'sent')::date) into sent from jsonb_array_elements(coalesce(new.submissions, '[]'::jsonb)) e
       where e->>'sent' ~ '^\d{4}-\d{2}-\d{2}$';
    end if;
    perform set_config('nx.vo_from_log', 'on', true);
    update public.submissions set status = gone, sent_on = case when gone = 'sent' then coalesce(sent, public.riyadh_today()) end
     where variation_id = new.id and status = 'open';
    perform set_config('nx.vo_from_log', '', true);
  end if;
  return null;
end $$;
revoke all on function public.variation_task_after() from public, anon, authenticated;
drop trigger if exists variations_task_after on public.variations;
create trigger variations_task_after after update on public.variations for each row execute function public.variation_task_after();

-- As before, but people hear once: from the task or the submission, not from both.
CREATE OR REPLACE FUNCTION public.variation_after()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  actor uuid := coalesce(auth.uid(), new.created_by);
  aname text := coalesce(public.actor_name(actor), 'Someone');
  link text := '/projects/' || new.project_id || '/variations?vo=' || new.id;
  label text := new.vo_number || ' ' || new.title;
  added uuid[] := '{}';
  u uuid;
begin
  if tg_op = 'INSERT' then
    insert into public.activity (project_id, entity, entity_id, actor_id, action, details)
    values (new.project_id, 'variation', new.id, actor, 'created',
            jsonb_build_object('vo_number', new.vo_number, 'title', new.title, 'status', new.status));
    foreach u in array new.owners loop
      perform public.notify(u, 'vo_assigned', aname || ' gave you ' || label,
        public.vo_status_label(new.status), link, actor, null, new.project_id);
    end loop;
    return new;
  end if;

  -- With an open task on it, the task tells people.
  if new.owners is distinct from old.owners
     and not exists (select 1 from public.tasks t where t.variation_id = new.id and t.status <> 'done' and t.approval is null) then
    added := array(select x from unnest(new.owners) x where not (x = any (old.owners)));
    foreach u in array added loop
      perform public.notify(u, 'vo_assigned', aname || ' gave you ' || label,
        public.vo_status_label(new.status), link, actor, null, new.project_id);
    end loop;
  end if;

  if new.status is distinct from old.status then
    insert into public.activity (project_id, entity, entity_id, actor_id, action, details)
    values (new.project_id, 'variation', new.id, actor, 'status',
            jsonb_build_object('vo_number', new.vo_number, 'from', old.status, 'to', new.status));
    foreach u in array new.owners loop
      -- Moved on by its task or its submission: people have just been told about that.
      if coalesce(current_setting('nx.vo_quiet', true), '') <> 'on' and not (u = any (added)) then
        perform public.notify(u, 'vo_update', label || ' is now ' || public.vo_status_label(new.status),
          aname || ' updated the status', link, actor, null, new.project_id);
      end if;
    end loop;
  end if;

  if (new.submitted_value, new.assessed_value, new.approved_value)
     is distinct from (old.submitted_value, old.assessed_value, old.approved_value) then
    insert into public.activity (project_id, entity, entity_id, actor_id, action, details)
    values (new.project_id, 'variation', new.id, actor, 'values',
            jsonb_build_object('vo_number', new.vo_number,
              'submitted', new.submitted_value, 'assessed', new.assessed_value, 'approved', new.approved_value));
  end if;
  return new;
end $function$;

/* ---------------------------------------------------------------- submitting */
-- As before, except when the log itself said it has gone in: no second round, no second message.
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

CREATE OR REPLACE FUNCTION public.submission_after()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  actor uuid := auth.uid();
  aname text := coalesce(public.actor_name(auth.uid()), 'Someone');
  label text := public.submission_label(new.id);
  pname text;
  head text;
  body text;
  u uuid;
begin
  if coalesce(current_setting('nx.vo_from_log', true), '') = 'on' then
    return null;
  end if;
  select name into pname from public.projects where id = new.project_id;
  if tg_op = 'INSERT' then
    if new.status = 'sent' then
      head := aname || ' added a sent submission: ' || label;
      body := pname || ' · sent ' || to_char(new.sent_on, 'Dy FMDD Mon');
    else
      head := aname || ' added a submission: ' || label;
      body := pname || ' · ' || public.submission_due_text(new.due_on);
    end if;
  elsif new.status is distinct from old.status then
    if new.status = 'sent' then
      head := label || ' was sent';
      body := pname || ' · marked sent by ' || aname;
    elsif new.status = 'cancelled' then
      head := label || ' is no longer needed';
      body := pname || ' · ' || aname || ' took it off';
    else
      head := label || ' is open again';
      body := pname || ' · ' || public.submission_due_text(new.due_on);
    end if;
  elsif new.due_on is distinct from old.due_on and new.status = 'open' then
    head := label || ': deadline moved to ' || to_char(new.due_on, 'FMDay FMDD Mon');
    body := pname || ' · ' || aname || ' changed it · ' || public.submission_due_text(new.due_on);
  else
    return null;
  end if;
  for u in select x from public.submission_people(new.id) x loop
    perform public.notify(u, 'submission', head, body, '/submissions?id=' || new.id, actor, null, new.project_id);
  end loop;
  return null;
end $function$;

create or replace function public.submission_vo_before()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v record;
begin
  if tg_op = 'UPDATE' and new.variation_id is not null and new.due_on is distinct from old.due_on
     and auth.uid() is not null and not public.plans_project(new.project_id) then
    raise exception '% plans this project. Ask them to change the date.', public.planner_name(new.project_id);
  end if;
  if new.variation_id is null then
    return new;
  end if;
  if new.status = 'sent' and (tg_op = 'INSERT' or old.status <> 'sent') then
    select status, log_status into v from public.variations where id = new.variation_id;
    if v.status = 'recommended' then
      new.vo_words := coalesce(v.log_status, '');
      perform set_config('nx.vo_quiet', 'on', true);
      update public.variations set status = 'evaluation', log_status = 'Submitted' where id = new.variation_id;
      perform set_config('nx.vo_quiet', '', true);
    end if;
  elsif tg_op = 'UPDATE' and old.status = 'sent' and new.status <> 'sent' then
    if old.vo_words is not null then
      perform set_config('nx.vo_quiet', 'on', true);
      update public.variations set status = 'recommended', log_status = nullif(old.vo_words, '')
       where id = new.variation_id and status = 'evaluation' and log_status = 'Submitted';
      perform set_config('nx.vo_quiet', '', true);
    end if;
    new.vo_words := null;
  end if;
  return new;
end $$;
revoke all on function public.submission_vo_before() from public, anon, authenticated;
drop trigger if exists submissions_vo_before on public.submissions;
create trigger submissions_vo_before before insert or update on public.submissions for each row execute function public.submission_vo_before();

/* ---------------------------------------------------------------- the two things people do */
-- Plans an EI: its date and its people. One being prepared gets (or already has) a task; one that is
-- ready gets a submit-by date.
create or replace function public.plan_vo(p_variation uuid, p_due date, p_people uuid[] default null, p_title text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  v record;
  t record;
  s record;
  people uuid[];
  made uuid;
  name text := nullif(btrim(coalesce(p_title, '')), '');
begin
  if uid is null or not public.is_member() then
    raise exception 'Please sign in again';
  end if;
  select * into v from public.variations where id = p_variation;
  if not found then
    raise exception 'That EI is no longer there';
  end if;
  if not public.plans_project(v.project_id) then
    raise exception '% plans this project. Ask them to change it.', public.planner_name(v.project_id);
  end if;
  if p_due is null then
    raise exception 'Choose a date';
  end if;
  select * into t from public.tasks
   where variation_id = v.id and status <> 'done' and approval is null order by created_at limit 1;
  select * into s from public.submissions
   where variation_id = v.id and status = 'open' order by due_on, created_at limit 1;
  people := public.clean_people(coalesce(p_people, v.owners));
  if cardinality(people) = 0 then
    people := array(select m.user_id from public.project_members m where m.project_id = v.project_id order by m.lead desc nulls last, m.added_at);
  end if;
  if cardinality(people) = 0 then
    raise exception 'Choose who works on it';
  end if;
  if exists (select 1 from unnest(people) x left join public.profiles p on p.id = x where p.id is null or not p.active) then
    raise exception 'Choose people who are on the team now';
  end if;
  if not public.can_assign() and exists (select 1 from unnest(people) x where not (x = any (v.owners))
       and not exists (select 1 from public.project_members m where m.project_id = v.project_id and m.user_id = x)) then
    raise exception 'Choose people from the project''s team';
  end if;

  if t.id is not null then
    if p_due < public.riyadh_today() and p_due is distinct from t.due_date then
      raise exception 'That date has passed. Choose today or later.';
    end if;
    update public.tasks set due_date = p_due, assignees = people
     where id = t.id and (due_date, assignees) is distinct from (p_due, people);
    return jsonb_build_object('kind', 'task', 'id', t.id);
  end if;

  if p_due < public.riyadh_today() and p_due is distinct from s.due_on then
    raise exception 'That date has passed. Choose today or later.';
  end if;
  if v.status = 'recommended' then
    update public.variations set owners = people where id = v.id and owners is distinct from people;
    if s.id is not null then
      update public.submissions set due_on = p_due where id = s.id and due_on is distinct from p_due;
      return jsonb_build_object('kind', 'submission', 'id', s.id);
    end if;
    insert into public.submissions (project_id, variation_id, kind, title, due_on, created_by)
    values (v.project_id, v.id, 'vo', left(coalesce(name, v.title), 200), p_due, uid) returning id into made;
    return jsonb_build_object('kind', 'submission', 'id', made);
  elsif v.status in ('identified', 'requested', 'quoted') then
    insert into public.tasks (project_id, variation_id, title, description, assignees, created_by, due_date, status, priority)
    values (v.project_id, v.id, left(v.vo_number || ' ' || coalesce(name, v.title), 200), v.title, people, uid, p_due, 'todo', 'normal') returning id into made;
    return jsonb_build_object('kind', 'task', 'id', made);
  end if;
  raise exception 'This one has gone in already, so there is nothing left to plan';
end $$;
revoke all on function public.plan_vo(uuid, date, uuid[], text) from public, anon;
grant execute on function public.plan_vo(uuid, date, uuid[], text) to authenticated;

-- Moves how far an EI is, by hand, 0 to 95. Handing it in stays with the check-out update and the
-- task page, so a slip of the thumb never sends work to be checked.
create or replace function public.move_target(p_task uuid, p_progress integer)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  t record;
  pct integer := greatest(0, least(95, coalesce(p_progress, 0)));
  mine boolean;
begin
  if uid is null or not public.is_member() then
    raise exception 'Please sign in again';
  end if;
  select * into t from public.tasks where id = p_task and approval is null for update;
  if not found then
    raise exception 'That task is no longer there';
  end if;
  mine := uid = any (t.assignees) or public.can_assign();
  if not mine and not (t.variation_id is not null and public.leads_project(t.project_id)) then
    raise exception 'Only the people on it can move it';
  end if;
  if t.status not in ('todo', 'in_progress') then
    raise exception 'It has been handed in, so it can''t be moved now';
  end if;
  if t.hold = 'on' then
    raise exception 'It is on hold';
  end if;
  if t.tracked then
    raise exception 'This one moves by its steps. Open it and tick them off.';
  end if;
  if pct = t.progress then
    return pct;
  end if;
  update public.tasks
     -- Back to nothing is not started, so a first move that is undone leaves no trace.
     set progress = pct, progress_at = case when pct > 0 then now() end,
         status = case when mine and pct > 0 and t.status = 'todo' then 'in_progress'
                       when mine and pct = 0 and t.status = 'in_progress' then 'todo'
                       else t.status end
   where id = t.id;
  insert into public.activity (project_id, task_id, entity, entity_id, actor_id, action, details)
  values (t.project_id, t.id, 'task', t.id, uid, 'progress', jsonb_build_object('from', t.progress, 'to', pct));
  return pct;
end $$;
revoke all on function public.move_target(uuid, integer) from public, anon;
grant execute on function public.move_target(uuid, integer) to authenticated;

-- As before, except where the day's line starts from.
CREATE OR REPLACE FUNCTION public.submit_daily_update(p_items jsonb, p_other text DEFAULT NULL::text, p_blockers text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  uid uuid := auth.uid();
  today date := public.riyadh_today();
  upd uuid;
  it jsonb;
  t record;
  pct int;
  item_pct int;
  before_pct int;
  sd int;
  st int;
  prev_sd int;
  prev_pct int;
  note text;
  handed int := 0;
  n int := 0;
begin
  if uid is null or not public.is_member() then
    raise exception 'Please sign in again';
  end if;
  if jsonb_typeof(coalesce(p_items, '[]'::jsonb)) <> 'array' then
    raise exception 'Something went wrong with the update. Try again.';
  end if;

  insert into public.daily_updates (user_id, work_date, other_work, blockers, submitted_at)
  values (uid, today, nullif(btrim(coalesce(p_other, '')), ''), nullif(btrim(coalesce(p_blockers, '')), ''), now())
  on conflict (user_id, work_date) do update
    set other_work = excluded.other_work, blockers = excluded.blockers, submitted_at = now(), updated_at = now(),
        -- A different blocker is a new one: it shows as blocking again. The same text stays sorted.
        blocker_cleared_by = case when daily_updates.blockers is distinct from excluded.blockers
                                  then null else daily_updates.blocker_cleared_by end,
        blocker_cleared_at = case when daily_updates.blockers is distinct from excluded.blockers
                                  then null else daily_updates.blocker_cleared_at end
  returning id into upd;

  for it in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    select id, title, project_id, status, progress, assignees, tracked into t
      from public.tasks where id = (it->>'task_id')::uuid;
    if not found then
      continue;
    end if;
    if not (uid = any (t.assignees)) then
      raise exception 'You can only update tasks you''re on';
    end if;
    pct := greatest(0, least(100, coalesce((it->>'progress')::int, t.progress)));
    item_pct := pct;
    -- Moved during the day as well: the day starts from where it was in the morning.
    before_pct := coalesce((select (a.details->>'from')::int from public.activity a
                             where a.task_id = t.id and a.actor_id = uid and a.action = 'progress'
                               and (a.created_at at time zone 'Asia/Riyadh')::date = today
                             order by a.created_at limit 1), t.progress);
    sd := null;
    st := null;
    prev_sd := null;
    note := nullif(btrim(coalesce(it->>'note', '')), '');

    -- A tracked task: their own steps for the line, everyone's for the task.
    if t.tracked then
      select count(*) filter (where c.done), count(*) into sd, st
        from public.task_checklist c
       where c.task_id = t.id and c.assignee_id = uid and c.removed_at is null;
      if st > 0 then
        item_pct := round(100.0 * sd / st);
        pct := public.tracked_progress(t.id);
        select i.steps_done, i.progress into prev_sd, prev_pct
          from public.daily_update_items i
          join public.daily_updates u on u.id = i.update_id
         where i.task_id = t.id and u.user_id = uid and u.work_date < today and i.steps_total is not null
         order by u.work_date desc
         limit 1;
        before_pct := coalesce(prev_pct, 0);
        prev_sd := coalesce(prev_sd, 0);
      else
        sd := null;
        st := null;
      end if;
    end if;

    insert into public.daily_update_items (update_id, task_id, task_title, project_id, progress_before, progress, note,
                                           steps_done, steps_total, steps_before)
    values (upd, t.id, t.title, t.project_id, before_pct, item_pct, note, sd, st, prev_sd)
    on conflict (update_id, task_id) do update
      set progress = excluded.progress, note = excluded.note, task_title = excluded.task_title, updated_at = now(),
          steps_done = excluded.steps_done, steps_total = excluded.steps_total,
          -- Their own change to the % or note takes over from a manager's change.
          edited_by = case when (daily_update_items.progress, daily_update_items.note) is distinct from (excluded.progress, excluded.note)
                           then null else daily_update_items.edited_by end,
          edited_at = case when (daily_update_items.progress, daily_update_items.note) is distinct from (excluded.progress, excluded.note)
                           then null else daily_update_items.edited_at end;
    n := n + 1;

    -- The task keeps its latest %; work started moves it on; 100% hands it in for review.
    if t.status in ('todo', 'in_progress') then
      update public.tasks
         set progress = pct,
             progress_at = now(),
             status = case when pct = 100 then 'in_review'
                           when pct > 0 and t.status = 'todo' then 'in_progress'
                           else t.status end
       where id = t.id;
      if pct = 100 then
        update public.daily_update_items set handed_in = true where update_id = upd and task_id = t.id;
        handed := handed + 1;
      end if;
    end if;
  end loop;

  return jsonb_build_object('update_id', upd, 'tasks', n, 'handed_in', handed);
end $function$;
