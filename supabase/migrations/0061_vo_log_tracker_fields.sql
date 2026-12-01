-- The VO log follows the KSKD EI & VO tracker (1 Dec 2026 layout): the fields the tracker has and
-- the app didn't. Nothing here changes a variation's status, values or owners, so no notifications.
--
--   log_sr          the tracker's Sr. ("1A", "1B", "2") and log_order, the row's place in its package
--   scope_changes   "Scope of Work / Changes"
--   received_date   when the instruction reached us (the tracker's Received Date)
--   prepared_by     "Northcroft QS", "Salam" or "Reference"
--   ecjv_summary    "ECJV Response (Summary)"; the full replies stay on each revision
--   email_record    the email the instruction came with (subject, sender, date)
--   change_type     "Addition", "Omission", "Design change", "Addition and omission"
--   explanation     what the variation covers (the Variation Explanation sheet)
--
-- A revision (variations.submissions) may also carry "response_on_note": the response date as the
-- tracker has it when it isn't a real date.

alter table public.variations
  add column if not exists log_sr text,
  add column if not exists log_order integer,
  add column if not exists scope_changes text,
  add column if not exists received_date date,
  add column if not exists prepared_by text,
  add column if not exists ecjv_summary text,
  add column if not exists email_record text,
  add column if not exists change_type text,
  add column if not exists explanation text;

-- A copy of the VO log as it was before the 1 Dec 2026 tracker replaced it, so it can be brought
-- back. Not readable from the app (row-level security on, no policies).
create table if not exists public.variations_backup_20261201 as
  select *, now() as backed_up_at from public.variations;
alter table public.variations_backup_20261201 enable row level security;
revoke all on public.variations_backup_20261201 from anon, authenticated;
