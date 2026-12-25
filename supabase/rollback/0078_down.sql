-- Puts the older files back on their tasks, in the project folder or on the project, as they were.
-- (In Google Drive they stay in the EI's folders; the app opens them from anywhere.)
do $$
declare
  n int;
begin
  create temp table older (ei text, name text, task text, folder text, kb int, project text) on commit drop;
  insert into older values
    ('EI-210', 'Capella Fitout - EI-210 - Comparision.xlsx', 'EI 210 BOQ comparison', null, 3231, 'Capella'),
    ('EI-210', 'Capella Fitout - EI-210 - Comparision.xlsx', 'EI 242', null, 733, 'Capella'),
    ('EI-210', 'EI-210 VO.02 - Submission - 26 Oct 2026.zip', null, null, null, 'Capella'),
    ('EI-210', 'KSKD-00010-SE-ECJ-LT-0441-26 - Encl 1 - Revised Variation BOQ EI-210.xlsx', null, null, null, 'Capella'),
    ('EI-274', 'EI-274 - Change in exterior CCTV cameras facing public realm.pdf', null, null, null, 'Capella'),
    ('EI-274', 'EI-274.pdf', null, null, null, 'Capella'),
    ('EI-246', 'EI-246 Takeoff Wall.xlsx', 'EI-246 (KSU)', null, null, 'KSU'),
    ('EI-246', 'KSU-246-Floor & Ceiling-Qty.xlsx', 'EI-246 (KSU)', null, null, 'KSU'),
    ('EI-246', 'Markup Drawing - DG-NCD-400-0000-AYS-DWG-ID-2L0-0081363_DWG.dwg', 'EI-246 (KSU)', null, null, 'KSU'),
    ('EI-246', 'MARKUP DRAWING-L-1-DG-NCD-400-0000-AYS-DWG-ID-2L1-0081373_DWG - Copy.dwg', 'EI-246 (KSU)', null, null, 'KSU'),
    ('EI-246', 'Markup DG-NCD-400-0000-AYS-DWG-ID-2L2-0081383_DWG.dwg', 'EI-246 (KSU)', null, null, 'KSU'),
    ('EI-246', 'EI # 246-Z-1- Open Work Station Area & Offices at Ground Floor ,Level-01 & Lvele -02.zip', null, 'EI-246', null, 'KSU'),
    ('EI-116', 'Paint Total QTY.zip', 'paint work (PT-101 & 102)from the shop drawings and include in EI-116.', null, null, null);
  update public.attachments a
     set variation_id = null, ei_folder = null, vo_round = null, vo_side = null,
         task_id = (select t.id from public.tasks t where btrim(t.title) = o.task and t.created_at < '2026-12-01' order by t.created_at limit 1),
         project_id = (select p.id from public.projects p where p.name = o.project),
         project_folder_id = (select f.id from public.project_folders f join public.projects p on p.id = f.project_id where f.name = o.folder and p.name = o.project)
    from older o join public.variations v on v.vo_number = o.ei
   where a.name = o.name and a.variation_id = v.id and a.vo_round is null and a.created_at < '2026-12-01'
     and (o.kb is null or round(a.size / 1024.0) = o.kb);
  get diagnostics n = row_count;
  if n not in (0, 13) then
    raise exception 'Expected 13 files, found %', n;
  end if;
  update public.drive_links l set variation_id = null
    from public.variations v where v.vo_number = 'EI-243' and l.variation_id = v.id and btrim(l.title) = 'HOAS EI 243';
end $$;
