-- Undoes 0075. The files stay on their EI; only the folder labels go.
drop function if exists public.ei_folder_won(uuid, text, text, text, text);
drop table if exists public.ei_drive_folders;
alter policy "adder or seniors take links off" on public.drive_links
  using (public.is_member() and (added_by = auth.uid() or public.can_assign()));
alter policy "team adds drive links" on public.drive_links with check (
  public.is_member() and added_by = auth.uid() and removed_at is null
  and (comment_id is null or exists (select 1 from public.comments c where c.id = drive_links.comment_id and c.author_id = auth.uid())));
drop trigger if exists attachments_ei_gone on public.attachments;
drop function if exists public.ei_file_gone();
alter policy "owner or assigner deletes files" on storage.objects
  using (bucket_id = 'files' and (owner = auth.uid() or public.can_assign()));
drop function if exists public.stored_file_kept(text);
alter policy "delete attachments" on public.attachments using (uploaded_by = auth.uid() or public.can_assign());
drop function if exists public.move_ei_file(uuid, text);
drop trigger if exists attachments_a_ei on public.attachments;
drop function if exists public.ei_file_before();
drop function if exists public.ei_editor(uuid);
drop function if exists public.ei_editor_for(uuid, uuid);
drop function if exists public.plans_project_for(uuid, uuid);
alter table public.attachments drop column if exists copied_from, drop column if exists ei_folder;
