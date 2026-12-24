-- Undoes 0077. EI chats stay as ordinary groups with their messages.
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
  where v.kind = 'group' or l.created_at is not null;
$function$;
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
drop trigger if exists variations_chat_after on public.variations;
drop function if exists public.variation_chat_after();
drop function if exists public.ei_chat(uuid);
drop function if exists public.ei_chat_sync(uuid);
drop function if exists public.ei_chat_people(uuid);
alter table public.conversations drop column if exists variation_id;
