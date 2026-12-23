-- Takes back 0068: removes the 13 EI tasks (only those nobody has worked on; it says how many are
-- left) and puts the log's words and the Bawabah dates back as they were on 23 December 2026.
alter table public.variations disable trigger variations_after;
do $$
declare n int;
begin
  delete from public.tasks t
   where t.title ~ '^EIV?-\d+ ' and t.status = 'todo' and t.progress = 0 and t.created_at::date = '2026-12-23'
     and not exists (select 1 from public.task_checklist c where c.task_id = t.id and (c.done or c.assignee_id is not null))
     and not exists (select 1 from public.comments c where c.task_id = t.id)
     and not exists (select 1 from public.task_time_logs l where l.task_id = t.id);
  get diagnostics n = row_count;
  raise notice '% EI tasks removed', n;
  update public.variations v set log_status = 'Completed, waiting for quotation' from public.projects p
   where p.id = v.project_id and p.name = 'Capella' and v.vo_number = 'EI-264';
  update public.variations v set expected_completion = x.d from public.projects p, (values ('EI-232', date '2026-12-15'), ('EIV-275', date '2026-12-17'), ('EI-270', date '2026-12-22')) x(num, d)
   where p.id = v.project_id and p.name = 'Bawabah' and v.vo_number = x.num;
end $$;
alter table public.variations enable trigger variations_after;
