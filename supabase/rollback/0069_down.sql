-- Takes back 0069: the amounts table goes, and the log's two figures return to what they were.
-- Put the app back first (it reads the table on Work and on the amounts screen).
alter table public.variations disable trigger variations_after;
update public.variations v set submitted_value = 34428760.52, qs_remarks = 'Revised submission; revised amount to be confirmed'
  from public.projects p where p.id = v.project_id and p.name = 'HOAS' and v.vo_number = 'EI-116';
update public.variations v set submitted_value = 2433541.17, status = 'evaluation', log_status = 'Sent for cost impact', submissions = v.submissions #- '{0,submitted_value}'
  from public.projects p where p.id = v.project_id and p.name = 'HOAS' and v.vo_number = 'EI-243';
alter table public.variations enable trigger variations_after;
drop table if exists public.vo_amounts;
drop function if exists public.vo_amounts_before();
