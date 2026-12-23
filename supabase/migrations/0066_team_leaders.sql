-- Team leaders. Each project team can have one leader (Raabith on HOAS, Imthath on Capella).
-- A leader gives tasks straight to their own project's team and can put right the ones they gave,
-- and reads that team's daily updates. Finished work still goes through the same sign-off, and
-- nothing about check-in times, leave or anyone else's access changes.

alter table public.project_members add column lead boolean not null default false;
create unique index project_members_one_lead on public.project_members (project_id) where lead;

update public.project_members m set lead = true
  from public.projects p, public.profiles x
 where p.id = m.project_id and x.id = m.user_id
   and (p.name, x.short_name) in (('HOAS', 'Raabith'), ('Capella', 'Imthath'));

-- May this person give this task without waiting? Only on a project they lead, to people on that
-- project's team. Used by the task guard, so it isn't open to the app.
create function public.leads_task(p_leader uuid, p_project uuid, p_people uuid[])
returns boolean language sql stable security definer set search_path to 'public' as $$
  select p_project is not null and coalesce(cardinality(p_people), 0) > 0
     and exists (select 1 from public.project_members m join public.profiles x on x.id = m.user_id
                  where m.project_id = p_project and m.user_id = p_leader and m.lead and x.active)
     and not exists (select 1 from unnest(p_people) u
                      where not exists (select 1 from public.project_members m where m.project_id = p_project and m.user_id = u));
$$;
revoke execute on function public.leads_task(uuid, uuid, uuid[]) from public, anon, authenticated;

create function public.leads_project(p_project uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select public.is_member() and exists (select 1 from public.project_members m
                  where m.project_id = p_project and m.user_id = auth.uid() and m.lead);
$$;
create function public.leads_person(p_person uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select public.is_member() and exists (select 1 from public.project_members me
                  join public.project_members them on them.project_id = me.project_id
                  where me.user_id = auth.uid() and me.lead and them.user_id = p_person);
$$;
-- A task this leader gave their own team, still open.
create function public.my_team_task(p_task uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.tasks t where t.id = p_task and t.created_by = auth.uid()
                  and t.approval is null and t.status <> 'done' and public.leads_task(auth.uid(), t.project_id, t.assignees));
$$;
revoke execute on function public.leads_project(uuid), public.leads_person(uuid), public.my_team_task(uuid) from public, anon;
grant execute on function public.leads_project(uuid), public.leads_person(uuid), public.my_team_task(uuid) to authenticated;

-- Managers and seniors choose the leader, on the project's Edit team.
create function public.set_project_leader(p_project uuid, p_user uuid)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.can_assign() then
    raise exception 'Only a manager or a senior can choose who leads a team';
  end if;
  if p_user is not null and not exists (select 1 from public.project_members where project_id = p_project and user_id = p_user) then
    raise exception 'Add them to the team first';
  end if;
  update public.project_members set lead = false where project_id = p_project and lead and user_id is distinct from p_user;
  update public.project_members set lead = true where project_id = p_project and user_id = p_user and not lead;
end $$;
revoke execute on function public.set_project_leader(uuid, uuid) from public, anon;
grant execute on function public.set_project_leader(uuid, uuid) to authenticated;

-- The two task functions change in a few exact places; everything else in them stays as it is.
-- Each piece must be found exactly once, or the whole migration stops.
create function pg_temp.patch(p_fn regprocedure, p_old text[], p_new text[]) returns void language plpgsql as $$
declare d text := pg_get_functiondef(p_fn);
begin
  for i in 1 .. cardinality(p_old) loop
    if (length(d) - length(replace(d, p_old[i], ''))) <> length(p_old[i]) then
      raise exception 'Piece % of % was not found exactly once', i, p_fn;
    end if;
    d := replace(d, p_old[i], p_new[i]);
  end loop;
  execute d;
end $$;

select pg_temp.patch('public.guard_task()'::regprocedure,
  array[
$o$  approver boolean;
  aname text;
begin$o$,
$o$      new.approval := 'pending';
      new.status := 'todo';$o$,
$o$      if not (uid = any (old.assignees)) then
        raise exception 'You can only update tasks you''re on';
      end if;
      if (new.assignees, new.reviewer_id, new.created_by, new.recurring_id)
         is distinct from (old.assignees, old.reviewer_id, old.created_by, old.recurring_id) then$o$],
  array[
$n$  approver boolean;
  aname text;
  -- A team leader putting right a task they gave their own team.
  by_leader boolean := false;
begin$n$,
$n$      -- A leader's task for their own project's team goes straight out.
      new.approval := case when public.leads_task(uid, new.project_id, new.assignees) then null else 'pending' end;
      new.status := 'todo';$n$,
$n$      by_leader := old.created_by = uid and public.leads_task(uid, old.project_id, old.assignees)
                 and public.leads_task(uid, new.project_id, new.assignees);
      if not (uid = any (old.assignees)) and not by_leader then
        raise exception 'You can only update tasks you''re on';
      end if;
      if not (uid = any (old.assignees)) and new.status is distinct from old.status then
        raise exception 'Only the people on a task can move it along';
      end if;
      if (new.reviewer_id, new.created_by, new.recurring_id)
         is distinct from (old.reviewer_id, old.created_by, old.recurring_id)
         or (new.assignees is distinct from old.assignees and not by_leader) then$n$]);

select pg_temp.patch('public.task_after_change()'::regprocedure,
  array[
$o$    foreach u in array new.assignees loop
      perform public.notify(u, 'task_assigned', aname || ' assigned you: ' || new.title,
        concat_ws(' · ', pname, due_txt, 'with ' || public.others_on(new.assignees, u)), link, actor, new.id, new.project_id);
    end loop;
    return new;$o$],
  array[
$n$    foreach u in array new.assignees loop
      perform public.notify(u, 'task_assigned', aname || ' assigned you: ' || new.title,
        concat_ws(' · ', pname, due_txt, 'with ' || public.others_on(new.assignees, u)), link, actor, new.id, new.project_id);
    end loop;
    -- A leader's task goes out without waiting, so whoever approves tasks hears about it instead.
    if public.leads_task(new.created_by, new.project_id, new.assignees)
       and not exists (select 1 from public.profiles where id = new.created_by and (role = 'manager' or can_assign)) then
      foreach u in array public.task_approver_ids() loop
        if not (u = any (new.assignees)) then
          perform public.notify(u, 'task_updated', cname || ' gave the team a task: ' || new.title,
            concat_ws(' · ', pname, due_txt, 'for ' || public.name_list(new.assignees)), link, actor, new.id, new.project_id);
        end if;
      end loop;
    end if;
    return new;$n$]);

-- A leader can open Edit task on the ones they gave their own team, steps included.
alter policy "assigners or assignee edit tasks" on public.tasks
  using (can_assign() or auth.uid() = any (assignees) or (approval is not null and created_by = auth.uid())
         or (created_by = auth.uid() and leads_project(project_id)))
  with check (can_assign() or auth.uid() = any (assignees) or (approval is not null and created_by = auth.uid())
         or (created_by = auth.uid() and leads_project(project_id)));
create policy "leaders add steps to tasks they gave" on public.task_checklist for insert to authenticated with check (my_team_task(task_id));
create policy "leaders change steps on tasks they gave" on public.task_checklist for update to authenticated using (my_team_task(task_id));
create policy "leaders remove steps from tasks they gave" on public.task_checklist for delete to authenticated using (my_team_task(task_id));

-- A leader reads their own team's daily updates and the replies on them.
create policy "leaders see their team's updates" on public.daily_updates for select to authenticated using (leads_person(user_id));
create policy "leaders see their team's update items" on public.daily_update_items for select to authenticated
  using (exists (select 1 from public.daily_updates u where u.id = update_id and leads_person(u.user_id)));
create policy "leaders see replies on their team's updates" on public.daily_update_replies for select to authenticated
  using (exists (select 1 from public.daily_updates u where u.id = update_id and leads_person(u.user_id)));
