-- EI pages, part 3: one group chat per EI, for the people on it and whoever checks their work. Nobody adds,
-- leaves or renames: it follows the EI. It's made when somebody opens it, without telling anyone, and it
-- shows in the Chat list once somebody has written.

alter table public.conversations add column variation_id uuid unique references public.variations(id) on delete set null;

create function public.ei_chat_people(p_variation uuid) returns uuid[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct p.id), '{}') from public.variations v join public.profiles p
      on p.active and (p.id = any (v.owners) or p.id = any (public.task_approver_ids()))
   where v.id = p_variation;
$$;

/* The chat's name and members, as the EI has them now. */
create function public.ei_chat_sync(p_variation uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  c uuid;
  people uuid[] := public.ei_chat_people(p_variation);
begin
  select id into c from public.conversations where variation_id = p_variation;
  if c is null then
    return;
  end if;
  update public.conversations x set name = n.name
    from (select left(v.vo_number || ' ' || p.name, 80) name from public.variations v join public.projects p on p.id = v.project_id where v.id = p_variation) n
   where x.id = c and x.name is distinct from n.name;
  update public.conversation_members set left_at = now(), is_admin = false
   where conversation_id = c and left_at is null and not (user_id = any (people));
  insert into public.conversation_members (conversation_id, user_id)
  select c, x from unnest(people) x
  on conflict (conversation_id, user_id) do update set left_at = null, joined_at = now()
   where conversation_members.left_at is not null;
end $$;

/* Opens the EI's chat for someone in it, made the first time. */
create function public.ei_chat(p_variation uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  c uuid;
begin
  if auth.uid() is null or not public.is_member() then
    raise exception 'Please sign in again';
  end if;
  if not exists (select 1 from public.variations where id = p_variation) then
    raise exception 'That EI is no longer there';
  end if;
  if not (auth.uid() = any (public.ei_chat_people(p_variation))) then
    raise exception 'This chat is for the people on the EI';
  end if;
  insert into public.conversations (kind, name, created_by, variation_id)
  select 'group', left(v.vo_number || ' ' || p.name, 80), auth.uid(), v.id
    from public.variations v join public.projects p on p.id = v.project_id where v.id = p_variation
  on conflict (variation_id) do nothing;
  perform public.ei_chat_sync(p_variation);
  select id into c from public.conversations where variation_id = p_variation;
  return c;
end $$;

create function public.variation_chat_after() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.ei_chat_sync(new.id);
  return null;
end $$;
create trigger variations_chat_after after update on public.variations
  for each row when (old.owners is distinct from new.owners or old.vo_number is distinct from new.vo_number or old.project_id is distinct from new.project_id)
  execute function public.variation_chat_after();

revoke execute on function public.ei_chat_people(uuid), public.ei_chat_sync(uuid), public.variation_chat_after(), public.ei_chat(uuid) from public, anon, authenticated;
grant execute on function public.ei_chat(uuid) to authenticated;

CREATE OR REPLACE FUNCTION public.leave_group(p_conversation uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  me uuid := auth.uid();
  heir uuid;
begin
  if exists (select 1 from public.conversations where id = p_conversation and variation_id is not null) then
    raise exception 'This chat follows the people on the EI';
  end if;
  if not exists (select 1 from public.conversations where id = p_conversation and kind = 'group')
     or not public.in_conversation(p_conversation) then
    raise exception 'Group not found';
  end if;
  update public.conversation_members set left_at = now(), is_admin = false
  where conversation_id = p_conversation and user_id = me and left_at is null;
  perform public.post_chat_event(p_conversation, 'left', public.actor_name(me) || ' left');
  -- A group always keeps an admin: the longest-standing member takes over.
  if not exists (select 1 from public.conversation_members
                 where conversation_id = p_conversation and left_at is null and is_admin) then
    select user_id into heir from public.conversation_members
    where conversation_id = p_conversation and left_at is null
    order by joined_at limit 1;
    if heir is not null then
      update public.conversation_members set is_admin = true where conversation_id = p_conversation and user_id = heir;
      perform public.post_chat_event(p_conversation, 'admin', public.actor_name(heir) || ' is now an admin');
    end if;
  end if;
end $function$;

CREATE OR REPLACE FUNCTION public.my_chats()
 RETURNS TABLE(chat text, kind text, conversation_id uuid, project_id uuid, name text, members uuid[], is_admin boolean, last_at timestamp with time zone, last_body text, last_author uuid, last_voice boolean, last_event text, unread integer)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  with rd as (
    select r.chat as rchat, r.read_at from public.chat_reads r where r.user_id = auth.uid()
  )
  select 'team'::text, 'team'::text, null::uuid, null::uuid, 'Team chat'::text, null::uuid[], false,
         l.created_at, l.body, l.author_id, coalesce(l.voice_path is not null, false), l.event,
         (select count(*) from public.comments x
           where x.task_id is null and x.project_id is null and x.conversation_id is null
             and x.author_id <> auth.uid()
             and x.created_at > coalesce((select rd.read_at from rd where rd.rchat = 'team'), now()))::int
  from (select 1) one
  left join lateral (
    select c.created_at, c.body, c.author_id, c.voice_path, c.event from public.comments c
    where c.task_id is null and c.project_id is null and c.conversation_id is null
    order by c.created_at desc limit 1) l on true
  where public.is_member()
  union all
  select 'project:' || p.id, 'project', null, p.id, p.name, null, false,
         l.created_at, l.body, l.author_id, l.voice_path is not null, l.event,
         (select count(*) from public.comments x
           where x.project_id = p.id and x.task_id is null and x.submission_id is null and x.author_id <> auth.uid()
             and x.created_at > coalesce((select rd.read_at from rd where rd.rchat = 'project:' || p.id), now()))::int
  from public.projects p
  join lateral (
    select c.created_at, c.body, c.author_id, c.voice_path, c.event from public.comments c
    where c.project_id = p.id and c.task_id is null and c.submission_id is null
    order by c.created_at desc limit 1) l on true
  union all
  select 'conv:' || v.id, v.kind, v.id, null, v.name,
         array(select m.user_id from public.conversation_members m
               where m.conversation_id = v.id and m.left_at is null order by m.joined_at),
         mine.is_admin,
         coalesce(l.created_at, v.created_at), l.body, l.author_id, coalesce(l.voice_path is not null, false), l.event,
         (select count(*) from public.comments x
           where x.conversation_id = v.id and x.event is null and x.author_id <> auth.uid()
             and x.created_at > coalesce((select rd.read_at from rd where rd.rchat = 'conv:' || v.id), mine.joined_at))::int
  from public.conversations v
  join public.conversation_members mine
    on mine.conversation_id = v.id and mine.user_id = auth.uid() and mine.left_at is null
  left join lateral (
    select c.created_at, c.body, c.author_id, c.voice_path, c.event from public.comments c
    where c.conversation_id = v.id
    order by c.created_at desc limit 1) l on true
  -- An EI's chat joins the list once somebody has written in it.
  where (v.kind = 'group' and v.variation_id is null) or l.created_at is not null;
$function$;
