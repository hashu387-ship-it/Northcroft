-- Hassan's plan of 24 December 2026.
--   * Each of the 13 EI tasks is joined to its entry in the VO log (same project, same number).
--   * The six EIs that are ready and had no date are to be submitted by Thursday 7 January 2027.
-- All or nothing, and it can't run twice: it stops if anything isn't exactly as expected.

-- Each person gets one message about all of theirs, below.
alter table public.submissions disable trigger submissions_after;

do $$
declare
  n int;
  boss uuid;
  r record;
begin
  select id into boss from public.profiles where short_name = 'Hassan' and role = 'manager' and active;
  if boss is null then raise exception 'Hassan not found'; end if;

  /* ---- the tasks and the log */
  update public.tasks t set variation_id = v.id
    from public.variations v
   where v.project_id = t.project_id and split_part(t.title, ' ', 1) = v.vo_number
     and t.variation_id is null and t.status <> 'done' and t.approval is null;
  get diagnostics n = row_count;
  if n <> 13 then raise exception 'Expected 13 EI tasks to join, found %', n; end if;
  select count(*) into n from public.tasks t join public.variations v on v.id = t.variation_id
   where t.due_date = v.expected_completion and t.assignees = v.owners and v.status = 'requested';
  if n <> 13 then raise exception 'Only % of 13 agree with the log', n; end if;

  /* ---- the six to submit */
  create temp table ready_eis (project text, num text, title text) on commit drop;
  insert into ready_eis values
    ('KSU', 'EI-246', 'Vent Shaft Construction (Rev. M)'),
    ('KSU', 'EI-267', 'IFC Rev. J Design Changes'),
    ('KSU', 'EI-271', 'IFC Rev. N Design Changes'),
    ('KSU', 'EIV-281', 'KONE Lifts (Service to Passenger)'),
    ('Capella', 'EI-264', 'IFC Coordinated Package'),
    ('HOAS', 'EI-243', 'Issuance of IFC Package');
  select count(*) into n from ready_eis w join public.projects p on p.name = w.project
    join public.variations v on v.project_id = p.id and v.vo_number = w.num and v.status = 'recommended' and cardinality(v.owners) > 0;
  if n <> 6 then raise exception 'Expected 6 EIs ready to submit, found %', n; end if;
  select count(*) into n from public.variations where status = 'recommended';
  if n <> 6 then raise exception 'The log has % EIs ready, not 6', n; end if;
  if exists (select 1 from public.submissions where status = 'open') then raise exception 'There are open submissions already'; end if;

  insert into public.submissions (project_id, variation_id, kind, title, due_on, status, created_by)
  select p.id, v.id, 'vo', w.title, '2027-01-07', 'open', boss
    from ready_eis w join public.projects p on p.name = w.project join public.variations v on v.project_id = p.id and v.vo_number = w.num;
  get diagnostics n = row_count;
  if n <> 6 then raise exception 'Added % of 6', n; end if;

  for r in
    select x.person, count(*) c, string_agg(v.vo_number, ', ' order by v.vo_number) nums, min(s.title) title,
           string_agg(distinct p.name, ' and ') on_projects, min(s.id::text) one
      from public.submissions s join public.variations v on v.id = s.variation_id join public.projects p on p.id = s.project_id
           cross join lateral unnest(v.owners) x(person)
     where s.status = 'open' group by x.person
  loop
    perform public.notify(r.person, 'submission',
      case when r.c = 1 then r.nums || ' is to be submitted by Thu 7 Jan' else r.c || ' EIs are to be submitted by Thu 7 Jan' end,
      r.on_projects || ' · ' || case when r.c = 1 then r.title else r.nums end,
      case when r.c = 1 then '/submissions?id=' || r.one else '/submissions' end, boss);
  end loop;
end $$;

alter table public.submissions enable trigger submissions_after;
