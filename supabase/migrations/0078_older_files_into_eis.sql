-- The files added before EIs had pages move into their EI, as Hassan asked on 25 December 2026: 13 files
-- and one link. A file has one place, so they come off the finished tasks and the project's own list
-- (the project's Files still shows them, under the EI). In Google Drive they follow when the EI's folders
-- are first made. Matched by name; on a database without them this does nothing.
do $$
declare
  n int;
begin
  create temp table older (ei text, project text, folder text, name text, task text) on commit drop;
  insert into older values
    ('EI-210', 'Capella', 'work', 'Capella Fitout - EI-210 - Comparision.xlsx', 'EI 210 BOQ comparison'),
    ('EI-210', 'Capella', 'work', 'Capella Fitout - EI-210 - Comparision.xlsx', 'EI 242'),
    ('EI-210', 'Capella', 'work', 'EI-210 VO.02 - Submission - 26 Oct 2026.zip', null),
    ('EI-210', 'Capella', 'work', 'KSKD-00010-SE-ECJ-LT-0441-26 - Encl 1 - Revised Variation BOQ EI-210.xlsx', null),
    ('EI-274', 'Capella', 'docs', 'EI-274 - Change in exterior CCTV cameras facing public realm.pdf', null),
    ('EI-274', 'Capella', 'docs', 'EI-274.pdf', null),
    ('EI-246', 'KSU', 'work', 'EI-246 Takeoff Wall.xlsx', 'EI-246 (KSU)'),
    ('EI-246', 'KSU', 'work', 'KSU-246-Floor & Ceiling-Qty.xlsx', 'EI-246 (KSU)'),
    ('EI-246', 'KSU', 'work', 'Markup Drawing - DG-NCD-400-0000-AYS-DWG-ID-2L0-0081363_DWG.dwg', 'EI-246 (KSU)'),
    ('EI-246', 'KSU', 'work', 'MARKUP DRAWING-L-1-DG-NCD-400-0000-AYS-DWG-ID-2L1-0081373_DWG - Copy.dwg', 'EI-246 (KSU)'),
    ('EI-246', 'KSU', 'work', 'Markup DG-NCD-400-0000-AYS-DWG-ID-2L2-0081383_DWG.dwg', 'EI-246 (KSU)'),
    ('EI-246', 'KSU', 'work', 'EI # 246-Z-1- Open Work Station Area & Offices at Ground Floor ,Level-01 & Lvele -02.zip', null),
    ('EI-116', 'HOAS', 'work', 'Paint Total QTY.zip', 'paint work (PT-101 & 102)from the shop drawings and include in EI-116.');

  update public.attachments a
     set variation_id = v.id, project_id = v.project_id, ei_folder = o.folder, task_id = null, project_folder_id = null
    from older o
    join public.projects p on p.name = o.project
    join public.variations v on v.vo_number = o.ei and v.project_id = p.id
   where a.name = o.name and a.variation_id is null and a.comment_id is null and a.conversation_id is null
     and a.submission_id is null and a.leave_id is null and a.announcement_id is null and a.recurring_id is null
     and a.created_at < '2026-12-01'
     and o.task is not distinct from (select btrim(t.title) from public.tasks t where t.id = a.task_id);
  get diagnostics n = row_count;
  if n not in (0, 13) then
    raise exception 'Expected 13 files, found %', n;
  end if;

  update public.drive_links l set variation_id = v.id, project_folder_id = null
    from public.projects p join public.variations v on v.project_id = p.id and v.vo_number = 'EI-243'
   where p.name = 'HOAS' and l.project_id = p.id and btrim(l.title) = 'HOAS EI 243'
     and l.variation_id is null and l.task_id is null and l.comment_id is null and l.removed_at is null;
  get diagnostics n = row_count;
  if n > 1 then
    raise exception 'Expected one link, found %', n;
  end if;
end $$;
