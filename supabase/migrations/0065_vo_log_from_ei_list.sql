-- The VO log now follows Hassan's EI list of December 2026: his 21 EIs stay, updated with its
-- statuses, dates and scope and with his two new teams; the other 32 entries are deleted at his
-- request (he has an Excel copy). All or nothing: it stops if the counts aren't exactly right.

alter table public.variations disable trigger variations_after;

do $$
declare
  n int;
  boss uuid;
begin
  select id into boss from public.profiles where short_name = 'Hassan' and role = 'manager';

  create temp table ei_list (project text, num text, ord int, log_status text, stage text, expected date,
                             scope text, remark text, keep_remark boolean) on commit drop;
  insert into ei_list values
    ('Bawabah','EI-232',1,'Under Preparation with NC Team','requested','2026-12-15',null,null,true),
    ('Bawabah','EI-270',2,'Under Preparation with NC Team','requested','2026-12-22',null,null,true),
    ('Bawabah','EIV-275',3,'Under Preparation with NC Team','requested','2026-12-17',null,null,true),
    ('KSU','EI-308',1,'Under Preparation with NC Team','requested','2027-01-15',null,null,true),
    ('KSU','EI-312',2,'Under Preparation with NC Team','requested','2027-01-25',null,null,true),
    ('KSU','EI-267',3,'Ready for Submission, TIA for Planner','recommended',null,null,null,true),
    ('KSU','EI-246',4,'Ready for Submission, TIA for Planner','recommended',null,null,null,true),
    ('KSU','EI-271',5,'Ready for Submission, TIA for Planner','recommended',null,null,null,true),
    ('KSU','EIV-281',6,'Ready for Submission, TIA for Planner','recommended',null,null,null,false),
    ('HOAS','EI-116',1,'Submitted, with ECJV','evaluation',null,null,null,true),
    ('HOAS','EI-263',2,'Under Preparation with NC Team','requested','2027-01-01','Floor finish, ceiling finish, wall finish, door schedule, joinery works, specs comparison','139 drawings',false),
    ('HOAS','EI-268',3,'Under Preparation with NC Team','requested','2027-02-01','Floor finish, ceiling finish, wall finish, door schedule, joinery works, specs comparison','442 drawings',false),
    ('HOAS','EI-280',4,'Under Preparation with NC Team','requested','2027-03-04','Floor finish, ceiling finish, wall finish, door schedule, joinery works, specs comparison','422 drawings; supersedes EI-268',false),
    ('HOAS','EI-243',5,'Sent for cost impact','evaluation',null,null,null,false),
    ('Capella','EI-210',1,'Submitted, with T&T','evaluation',null,null,null,true),
    ('Capella','EI-264',2,'Completed, waiting for quotation','recommended','2026-12-21','Floor finish, ceiling finish, wall finish, door schedule, joinery works, hardscaping, specs comparison','450 drawings; supersedes EI-242',false),
    ('Capella','EI-273',3,'Under Preparation with NC Team','requested','2027-01-10','Floor finish, ceiling finish, wall finish, door schedule, joinery works, hardscaping, specs comparison','200 drawings; notification letter submitted',false),
    ('Capella','EI-274',4,'Under Preparation with NC Team','requested','2027-01-24','Floor finish, ceiling finish, wall finish, door schedule, joinery works, hardscaping, specs comparison','115 drawings; not SE scope per EI heading',false),
    ('Capella','EI-278',5,'Under Preparation with NC Team','requested','2027-02-14','Floor finish, ceiling finish, wall finish, door schedule, joinery works, hardscaping, specs comparison','148 drawings; not SE scope per EI heading',false),
    ('Capella','EI-279',6,'Under Preparation with NC Team','requested','2027-03-10','Floor finish, ceiling finish, wall finish, door schedule, joinery works, hardscaping, specs comparison','230 drawings; date allows for Ramadan',false),
    ('Capella','EI-282',7,'Under Preparation with NC Team','requested','2027-03-28','Floor finish, ceiling finish, wall finish, door schedule, joinery works, hardscaping, specs comparison','230 drawings; date allows for Ramadan and Eid',false);

  -- The app had this one as EI-277, with the same title as EI-279 in the list.
  update public.variations v set vo_number = 'EI-279', log_ref = 'EI # 279'
    from public.projects p
   where p.id = v.project_id and p.name = 'Capella' and v.vo_number = 'EI-277'
     and v.title ilike 'IFC Coordinated Package (Kitchen%';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'EI-277 not found as expected (%)', n; end if;

  insert into public.variations (project_id, vo_number, log_ref, title, status, prepared_by, initiated_by, created_by)
  select p.id, 'EI-282', 'EI # 282', 'P188-SCA-054 – Fit Out WP 1 [Capella] – CCTV and Security New MOI Requirements', 'requested', 'Northcroft QS', 'Engineer', boss
    from public.projects p where p.name = 'Capella';

  delete from public.variations v using public.projects p
   where p.id = v.project_id
     and not exists (select 1 from ei_list e where e.project = p.name and e.num = v.vo_number);
  get diagnostics n = row_count;
  if n <> 32 then raise exception 'Expected to remove 32 entries, found %', n; end if;

  -- Who works on each project. The first person is the team's leader.
  create temp table crew (project text, who text, pos int) on commit drop;
  insert into crew values
    ('Bawabah','Riswan',1), ('KSU','Riswan',1),
    ('HOAS','Raabith',1), ('HOAS','Hameed',2), ('HOAS','Inzam',3),
    ('Capella','Imthath',1), ('Capella','Rimash',2), ('Capella','Saheeb',3);
  select count(*) into n from crew c join public.profiles x on x.short_name = c.who and x.active join public.projects p on p.name = c.project;
  if n <> 8 then raise exception 'Expected 8 places on the teams, found %', n; end if;

  update public.variations v
     set log_order = e.ord, log_sr = e.ord::text, log_status = e.log_status, status = e.stage,
         expected_completion = e.expected, scope = coalesce(e.scope, v.scope),
         qs_remarks = case when e.keep_remark then v.qs_remarks else e.remark end,
         prepared_by = 'Northcroft QS',
         owners = (select array_agg(x.id order by c.pos) from crew c join public.profiles x on x.short_name = c.who where c.project = e.project)
    from ei_list e join public.projects p on p.name = e.project
   where v.project_id = p.id and v.vo_number = e.num;
  get diagnostics n = row_count;
  if n <> 21 then raise exception 'Expected to update 21 EIs, found %', n; end if;
  select count(*) into n from public.variations;
  if n <> 21 then raise exception 'Expected 21 EIs in the log, found %', n; end if;

  delete from public.project_members m using public.projects p
   where p.id = m.project_id and p.name in (select project from crew)
     and not exists (select 1 from crew c join public.profiles x on x.short_name = c.who where c.project = p.name and x.id = m.user_id);
  insert into public.project_members (project_id, user_id, added_by, added_at)
  select p.id, x.id, boss, now() + make_interval(secs => c.pos)
    from crew c join public.projects p on p.name = c.project join public.profiles x on x.short_name = c.who
  on conflict (project_id, user_id) do update set added_at = excluded.added_at;
end $$;

alter table public.variations enable trigger variations_after;
