-- Work from Hassan's EI list of 23 December 2026: one task for each EI still under preparation,
-- given to that project's team and due on the EI's expected date. Where the list gives a scope, each
-- part is a step on the task, left without a name so the team's leader can give it to someone.
-- All or nothing, and it can't run twice: it stops if anything isn't exactly as expected.

alter table public.variations disable trigger variations_after;
-- Thirteen tasks at once would be up to five messages each. Everyone gets one instead, below.
alter table public.tasks disable trigger tasks_after;

do $$
declare
  n int;
  boss uuid;
  r record;
begin
  select id into boss from public.profiles where short_name = 'Hassan' and role = 'manager';
  if boss is null then raise exception 'Hassan not found'; end if;

  /* ---- the log, where the new list moved on */
  update public.variations v
     set log_status = 'Completed, internal review, waiting for quotation'
    from public.projects p
   where p.id = v.project_id and p.name = 'Capella' and v.vo_number = 'EI-264' and v.status = 'recommended';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'EI-264 not found as expected (%)', n; end if;

  -- These three were already past their dates in the list; Hassan agreed on 31 December.
  update public.variations v set expected_completion = '2026-12-31'
    from public.projects p
   where p.id = v.project_id and p.name = 'Bawabah' and v.vo_number in ('EI-232', 'EI-270', 'EIV-275');
  get diagnostics n = row_count;
  if n <> 3 then raise exception 'Expected 3 Bawabah EIs, found %', n; end if;

  /* ---- the tasks */
  create temp table ei_work (project text, num text, title text, drawings int, note text) on commit drop;
  insert into ei_work values
    ('Bawabah', 'EI-232', 'Additional Female Toilet at Basement 1', null, null),
    ('Bawabah', 'EI-270', 'Design Changes, IFC Rev. 0 to Rev. 3', null, null),
    ('Bawabah', 'EIV-275', 'Plaster Omission, Technical Room Ceilings', null, null),
    ('KSU', 'EI-308', 'Sundial on Landmark Tower (Rev. O)', null, null),
    ('KSU', 'EI-312', 'Library Changes (Rev. E)', null, null),
    ('HOAS', 'EI-263', 'IFC Collection Care', 139, null),
    ('HOAS', 'EI-268', 'IFC Interior Architecture and FF&E', 442, null),
    ('HOAS', 'EI-280', 'Interior Architecture Revisions and Admin Office Ceiling', 422, null),
    ('Capella', 'EI-273', 'Fit-out and FF&E Changes, Revised Specifications', 200, null),
    ('Capella', 'EI-274', 'Exterior CCTV Cameras Facing Public Realm', 115, null),
    ('Capella', 'EI-278', 'LV, AV/IT and Fire Escape Door, Basement 01', 148, null),
    ('Capella', 'EI-279', 'Kitchen and Laundry Equipment', 230, 'The date allows for Ramadan.'),
    ('Capella', 'EI-282', 'CCTV and Security, New MOI Requirements', 230, 'The date allows for Ramadan and Eid.');

  select count(*) into n from ei_work w
    join public.projects p on p.name = w.project
    join public.variations v on v.project_id = p.id and v.vo_number = w.num
   where v.status = 'requested' and v.expected_completion is not null and cardinality(v.owners) > 0;
  if n <> 13 then raise exception 'Expected 13 EIs under preparation, found %', n; end if;
  -- Every one of them, and nothing else, is under preparation in the log.
  select count(*) into n from public.variations where status = 'requested';
  if n <> 13 then raise exception 'The log has % EIs under preparation, not 13', n; end if;
  select count(*) into n from public.tasks where status <> 'done' and title ~ '^EIV?-\d+ ';
  if n <> 0 then raise exception 'There are already % open EI tasks', n; end if;

  create temp table made on commit drop as
    select gen_random_uuid() id, p.id project_id, p.name project, w.num || ' ' || w.title title, v.owners people, v.expected_completion due,
           v.title || case when w.drawings is null then '' else E'\n' || w.drawings || ' drawings.' end
                   || case when w.note is null then '' else E'\n' || w.note end details,
           case when w.project = 'HOAS' then array['Floor finish', 'Ceiling finish', 'Wall finish', 'Door schedule', 'Joinery works', 'Specs comparison']
                when w.project = 'Capella' then array['Floor finish', 'Ceiling finish', 'Wall finish', 'Door schedule', 'Joinery works', 'Hardscaping', 'Specs comparison'] end steps
      from ei_work w join public.projects p on p.name = w.project join public.variations v on v.project_id = p.id and v.vo_number = w.num;

  insert into public.tasks (id, project_id, title, description, assignees, reviewer_id, created_by, due_date, status, priority)
  select id, project_id, title, details, people, boss, boss, due, 'todo', 'normal' from made;
  insert into public.task_checklist (task_id, text, position)
  select m.id, s.text, s.pos from made m cross join lateral unnest(m.steps) with ordinality s(text, pos);
  get diagnostics n = row_count;
  if n <> 53 then raise exception 'Expected 53 steps, made %', n; end if;

  -- What the trigger does for one task at a time: who follows it, and the project's history.
  insert into public.task_watchers (task_id, user_id)
  select distinct m.id, x from made m cross join lateral unnest(m.people || boss) x on conflict do nothing;
  insert into public.activity (project_id, task_id, entity, entity_id, actor_id, action, details)
  select m.project_id, m.id, 'task', m.id, boss, 'created',
         jsonb_build_object('title', m.title, 'assignee_id', m.people[1], 'assignees', m.people, 'due_date', m.due)
    from made m;

  -- One message each: how many, on which project, and which comes first.
  for r in
    select x.person, count(*) c, string_agg(distinct m.project, ' and ') on_projects,
           (array_agg(m.title order by m.due, m.title))[1] first_title, min(m.due) first_due,
           bool_or(m.people[1] = x.person and cardinality(m.people) > 1) leads
      from made m cross join lateral unnest(m.people) x(person) group by x.person
  loop
    perform public.notify(r.person, 'task_assigned',
      'Hassan gave you ' || r.c || ' EIs to prepare on ' || r.on_projects,
      'First: ' || r.first_title || ', due ' || to_char(r.first_due, 'FMDD Mon') || '.'
        || case when r.leads then ' You lead this team: open each one and give its steps out.' else '' end,
      '/my-tasks', boss);
  end loop;

  select count(*) into n from public.tasks t join made m on m.id = t.id
   where t.approval is null and t.status = 'todo' and t.due_date = m.due and t.assignees = m.people and t.created_by = boss and t.reviewer_id = boss;
  if n <> 13 then raise exception 'Only % of 13 tasks came out right', n; end if;
end $$;

alter table public.tasks enable trigger tasks_after;
alter table public.variations enable trigger variations_after;
