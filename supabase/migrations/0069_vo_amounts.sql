-- The amounts from Hassan's status summary of 14 December 2026 ("EIs & VOs Item List"): 36 items by
-- package, what was submitted and what is still an estimate kept apart. An item that is in the VO log
-- is linked to it, so its name, status and amount follow the log. The other 17 are only here: they
-- stay out of the register, the reminders, the calendar and the team's lists.
-- All or nothing: it stops if the lines, the links or the totals differ from the Excel file.

create table public.vo_amounts (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  part text not null check (part in ('vo', 'ei')),
  -- The order in the summary, within its project.
  position smallint not null default 100,
  ref text not null check (length(trim(ref)) between 1 and 60),
  title text not null check (length(trim(title)) between 1 and 400),
  -- For an item in the log, the log's own status is what counts.
  status text not null default 'in_progress' check (status in ('in_progress', 'completed', 'submitted')),
  -- SAR, as exact as the file has them (rounding each line would put the total out). One or the other.
  submitted numeric check (abs(submitted) < 1e12),
  estimated numeric check (abs(estimated) < 1e12),
  variation_id uuid unique references public.variations(id) on delete set null,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  constraint vo_amounts_one_figure check (submitted is null or estimated is null)
);
create index vo_amounts_project on public.vo_amounts (project_id, position);
create index vo_amounts_updated_by on public.vo_amounts (updated_by);
comment on table public.vo_amounts is 'Amounts by package from the EI and VO status summary. Items also in the VO log are linked by variation_id.';

create function public.vo_amounts_before()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;
revoke execute on function public.vo_amounts_before() from public, anon, authenticated;
create trigger vo_amounts_before before insert or update on public.vo_amounts
  for each row execute function public.vo_amounts_before();

-- Everyone on the team can read them, as with the VO log. Managers and seniors change them.
alter table public.vo_amounts enable row level security;
revoke all on public.vo_amounts from anon;
grant select, insert, update, delete on public.vo_amounts to authenticated;
create policy "amounts readable" on public.vo_amounts for select to authenticated using (public.is_member());
create policy "assigners add amounts" on public.vo_amounts for insert to authenticated with check (public.can_assign());
create policy "assigners change amounts" on public.vo_amounts for update to authenticated using (public.can_assign()) with check (public.can_assign());
create policy "assigners delete amounts" on public.vo_amounts for delete to authenticated using (public.can_assign());

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.vo_amounts;
  end if;
end $$;

alter table public.variations disable trigger variations_after;
do $$
declare
  n int;
  t record;
begin
  create temp table lines (project text, part text, pos int, ref text, title text, status text, submitted numeric, estimated numeric, num text) on commit drop;
  insert into lines values
    ('Bawabah', 'ei', 1, 'EI-232', 'P188-SCA-044 – Fit-Out WP 1 [Bawabah] – Additional Female Toilet at Basement 1 (Bawabah Offices)', 'in_progress', null, 15250, 'EI-232'),
    ('Bawabah', 'ei', 2, 'EI-270', 'P188-SCA-044 - Fit Out WP1 [Bawabah] - Design Changes from IFC Rev 0 to IFC Rev 1, Rev 2 and Rev 3', 'in_progress', null, 75256, 'EI-270'),
    ('Bawabah', 'ei', 3, 'EIV-275', 'Omission of cement plaster finish to ceiling of technical rooms', 'in_progress', null, null, 'EIV-275'),
    ('KSU', 'vo', 1, 'VO-01 Rev. 03', 'Variation Proposal No. 1 PVL Change', 'submitted', 6729868.783202125, null, null),
    ('KSU', 'vo', 2, 'VO-09', 'Supply and Installation of Cement Board Around Windows', 'submitted', 507873.52825, null, null),
    ('KSU', 'vo', 3, 'VO', 'Surface Preparation for B1 and B2', 'submitted', 838654.4349, null, null),
    ('KSU', 'vo', 4, 'VO', 'Additional Plaster for RCC Walls Works in the Basement', 'in_progress', null, 450000, null),
    ('KSU', 'vo', 5, 'VO-10', 'P188-SCA-044 – Fit Out WP 1 [KSU] – Instruction for Omission of Swimming Pool', 'in_progress', null, -255289, null),
    ('KSU', 'vo', 6, 'VO', 'P188-SCA-054 – Fit Out WP 1 [KSU] – Clarification of Instruction and Variation Procedures, Waterproofing Works', 'in_progress', null, 87500, null),
    ('KSU', 'vo', 7, 'VO', 'Notice of Variation: Change to Wall Finish and Wall Base Finishing (PT-05 and SK-08)', 'in_progress', null, 95000, null),
    ('KSU', 'vo', 8, 'VO', 'Deviation of Plaster', 'in_progress', null, 75259, null),
    ('KSU', 'ei', 9, 'EI-167 / VO-06', 'P188-SCA-044 – Fit Out WP 1 [KSU] – Main Contractor''s Instructions to Submit Variation Proposal, Execution of Library Changes', 'submitted', 318598.0809884467, null, null),
    ('KSU', 'ei', 10, 'EI-247 / VO-08', 'Conversion of Offices into Classrooms', 'submitted', 4453043.17, null, null),
    ('KSU', 'ei', 11, 'EI-267', 'P188-SCA-044 – Fit-Out WP 1 [KSU] – IFC Rev. J Design Changes', 'completed', null, -15922.73854767557, 'EI-267'),
    ('KSU', 'ei', 12, 'EI-246', 'P188-SCA-044 - Fit Out WP1 [KSU] – Vent Shaft Construction (Rev. M)', 'completed', null, -79937.6872006676, 'EI-246'),
    ('KSU', 'ei', 13, 'EI-271', 'P188-SCA-044 - Fit Out WP1 [KSU] – IFC Rev.N Design Changes', 'completed', null, 152965.9892280326, 'EI-271'),
    ('KSU', 'ei', 14, 'EIV-281', 'KONE Lifts (Service to Passenger)', 'completed', null, -114955.83, 'EIV-281'),
    ('KSU', 'ei', 15, 'EI-308', 'ECJ-KSKD-400-SEL-LTR-002686 - Sundial on Landmark Tower (Revision O) – EI-308', 'in_progress', null, 214000, 'EI-308'),
    ('KSU', 'ei', 16, 'EI-312', 'ECJ-KSKD-400-SEL-LTR-002697 - Library Changes (Rev.E) – EI-312', 'in_progress', null, 182000, 'EI-312'),
    ('HOAS', 'vo', 1, 'VO', 'Notice for Variation: Wall and Door Design Discrepancy, Library Changes Issued Under RFI ECJ-RFI-003275, HoAS', 'submitted', 52339.79543074894, null, null),
    ('HOAS', 'ei', 2, 'EI-116', 'Submission of Detailed Variation Proposal - Particulars EI-116 Instruction and Associated Changes as per IFC, House of Al Saud', 'submitted', 36559129.75, null, 'EI-116'),
    ('HOAS', 'ei', 3, 'EI-240', 'ETS Room Changes Issued', 'submitted', 151405.109384265, null, null),
    ('HOAS', 'ei', 4, 'EI-203', 'MRMU Door Changes and Associated Changes', 'submitted', 54700.80010771428, null, null),
    ('HOAS', 'ei', 5, 'EI-243', 'Fit Out WPl [HoAS] - Issuance of IFC Package', 'completed', null, 2061774.99, 'EI-243'),
    ('HOAS', 'ei', 6, 'EI-263', 'Fit-Out WP 1 [HoAS] -IFC Collection Care', 'in_progress', null, 695000, 'EI-263'),
    ('HOAS', 'ei', 7, 'EI-268', 'Fit-Out WP 1 [HoAS] -IFC Interior Architecture and FF&E', 'in_progress', null, 2210000, 'EI-268'),
    ('Capella', 'ei', 1, 'EI-210 / VO-02', 'Associated Package (VO-02) – revised', 'submitted', 4853649.67, null, 'EI-210'),
    ('Capella', 'ei', 2, 'EI-242', 'Associated IFC Package, Capella', 'submitted', 330652.81, null, null),
    ('Capella', 'ei', 3, 'EI-264', '[Capella] – IFC coordinated package (Excluding FF&E and Kitchen & Laundry Equipment Works)', 'in_progress', null, 500000, 'EI-264'),
    ('Capella', 'ei', 4, 'EI-273', 'Changes to the Fitout and FF&E Works Arising from Revised Specifications and Operator Recommendations', 'in_progress', null, 1000000, 'EI-273'),
    ('Capella', 'ei', 5, 'EI-224', 'Fit Out WP 1 [Capella] – Issuance of IFC Package', 'in_progress', null, 500000, null),
    ('Capella', 'ei', 6, 'EI-250', 'P188-SCA-054 – Fit Out WP 1 [Capella] – Issuance of IFC Package', 'in_progress', null, 350000, null),
    ('Capella', 'ei', 7, 'EI-255', 'P188-SCA-054 and P188-SCA-044 – Issue 100% Detailed Design (Public Realm, for Information and Coordination)', 'in_progress', null, 480000, null),
    ('Capella', 'ei', 8, 'EI-274', 'Change in Exterior CCTV Cameras Facing Public Realm', 'in_progress', null, 575000, 'EI-274'),
    ('Capella', 'ei', 9, 'EI-278', 'IFC coordinated package (LV & AV/IT , and Fire Escape Door Basement 01)', 'in_progress', null, 740000, 'EI-278'),
    ('Capella', 'ei', 10, 'EI-279', 'IFC coordinated package (Kitchen & Laundry Equipment works)', 'in_progress', null, 1150000, 'EI-279');

  -- The log takes the two figures that moved. EI-243 went in on 13 September at 2,433,541.17, which
  -- stays on that submission; the revised amount is ready and hasn't gone in yet.
  update public.variations v
     set submitted_value = 36559129.75, qs_remarks = 'Revised submission'
    from public.projects p
   where p.id = v.project_id and p.name = 'HOAS' and v.vo_number = 'EI-116' and v.submitted_value = 34428760.52;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'EI-116 not found as expected (%)', n; end if;
  update public.variations v
     set submitted_value = 2061774.99, status = 'recommended', log_status = 'Completed, sent for cost impact',
         submissions = jsonb_set(v.submissions, '{0,submitted_value}', '2433541.17')
    from public.projects p
   where p.id = v.project_id and p.name = 'HOAS' and v.vo_number = 'EI-243' and v.submitted_value = 2433541.17
     and jsonb_array_length(v.submissions) = 1;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'EI-243 not found as expected (%)', n; end if;

  insert into public.vo_amounts (project_id, part, position, ref, title, status, submitted, estimated, variation_id)
  select p.id, l.part, l.pos, l.ref, l.title, l.status, l.submitted, l.estimated, v.id
    from lines l join public.projects p on p.name = l.project
    left join public.variations v on v.project_id = p.id and v.vo_number = l.num;

  select count(*) items, count(variation_id) linked, round(sum(submitted), 2) submitted, round(sum(estimated), 2) estimated,
         round(coalesce(sum(submitted), 0) + coalesce(sum(estimated), 0), 2) total into t from public.vo_amounts;
  if (t.items, t.linked, t.submitted, t.estimated, t.total) is distinct from (36::bigint, 19::bigint, 54849915.93, 11142900.72, 65992816.66) then
    raise exception 'The amounts differ from the Excel file: %', t;
  end if;
end $$;
alter table public.variations enable trigger variations_after;
