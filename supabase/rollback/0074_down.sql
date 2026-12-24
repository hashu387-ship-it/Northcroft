-- Takes off the six submit-by dates of 24 December (only while nobody has changed them) and the links.
delete from public.submissions s using public.variations v
 where v.id = s.variation_id and s.status = 'open' and s.due_on = '2027-01-07' and s.updated_at = s.created_at
   and v.vo_number in ('EI-246', 'EI-267', 'EI-271', 'EIV-281', 'EI-264', 'EI-243');
update public.tasks set variation_id = null where variation_id is not null;
