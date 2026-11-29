-- Tasks without the final OK (Nov 2026): Hassan's OK finishes a task. Leave requests keep both
-- steps (Hassan, then Fawaz's final OK).
--
-- app_settings.task_final_ok: true is the two steps as before; false makes the first checker the
-- only checker for tasks (task_signoff_checkers returns no first checker and them as the final one).
-- The task rules (guard_task, task_after_change, daily_reminders) read task_signoff_checkers; leave,
-- check-in fixes and approving the tasks the team makes keep reading signoff_checkers.

alter table public.app_settings add column if not exists task_final_ok boolean not null default true;

create or replace function public.task_signoff_checkers(out first_id uuid, out final_id uuid)
returns record
language sql
stable
security definer
set search_path = public
as $$
  select case when s.task_final_ok then c.first_id end,
         case when s.task_final_ok then c.final_id else coalesce(c.first_id, c.final_id) end
  from public.app_settings s cross join public.signoff_checkers() c
  where s.id = 1;
$$;

grant execute on function public.task_signoff_checkers() to authenticated;

do $$
declare
  r record;
  d text;
begin
  for r in
    select p.oid, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('guard_task', 'task_after_change', 'daily_reminders')
  loop
    d := pg_get_functiondef(r.oid);
    if position('public.signoff_checkers()' in d) = 0 then
      raise exception '% does not read signoff_checkers as expected', r.proname;
    end if;
    d := replace(d, 'public.signoff_checkers()', 'public.task_signoff_checkers()');
    if r.proname = 'guard_task' then
      -- With one checker, a manager marking a task done finishes it (it isn't sent on to the checker).
      if position('elsif uid is distinct from c.final_id and not (c.final_id = any (new.assignees)) and not finish_here then' in d) = 0 then
        raise exception 'guard_task changed: the hand-on rule was not found';
      end if;
      d := replace(d,
        'elsif uid is distinct from c.final_id and not (c.final_id = any (new.assignees)) and not finish_here then',
        'elsif uid is distinct from c.final_id and not (c.final_id = any (new.assignees)) and not finish_here and not (c.first_id is null and public.is_manager()) then');
      d := replace(d, '''% gives the final OK on this one.''', '''% approves this one.''');
    end if;
    execute d;
  end loop;
end $$;

-- From now on: tasks need only Hassan's OK.
update public.app_settings set task_final_ok = false where id = 1;

-- Tasks already handed in: waiting for Hassan's check now simply wait for his OK. Those waiting for
-- Fawaz's final OK now wait for Hassan too (task_signoff_checkers makes him the final checker).
update public.tasks set review_stage = 'final' where status = 'in_review' and review_stage = 'first';
