-- VO log > Needs action: "Remind" sends the owners of a variation a notification.
--
-- Adds one column (when the last reminder went) and one function. Nothing existing is changed.
-- To undo:  drop function public.nudge_variation(uuid, text);
--           alter table public.variations drop column nudged_at;

alter table public.variations add column if not exists nudged_at timestamptz;

-- Hassan or a senior reminds the people who own a variation. They get the same kind of notification
-- as any other VO update (so their notification settings apply), titled "Reminder: ...".
-- Returns how many people were reminded; the person sending it is never notified themselves.
create or replace function public.nudge_variation(p_id uuid, p_note text default null)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v record;
  u uuid;
  n int := 0;
begin
  if auth.uid() is not null and not public.can_assign() then
    raise exception 'Only Hassan or a senior can send reminders';
  end if;
  select * into v from public.variations where id = p_id;
  if v.id is null then
    raise exception 'Variation not found';
  end if;
  foreach u in array coalesce(v.owners, '{}'::uuid[]) loop
    if u is distinct from auth.uid() and exists (select 1 from public.profiles where id = u and active) then
      perform public.notify(
        u, 'vo_update',
        'Reminder: ' || v.vo_number || ' ' || v.title,
        left(coalesce(nullif(btrim(p_note), ''), 'This variation needs your attention.'), 300),
        '/projects/' || v.project_id || '/variations?vo=' || v.id,
        auth.uid(), null, v.project_id);
      n := n + 1;
    end if;
  end loop;
  if n > 0 then
    update public.variations set nudged_at = now() where id = v.id;
  end if;
  return n;
end $$;

revoke all on function public.nudge_variation(uuid, text) from public, anon;
grant execute on function public.nudge_variation(uuid, text) to authenticated;
