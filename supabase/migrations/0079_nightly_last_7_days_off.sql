-- The nightly "last 7 days" write-up is off (Hassan, 26 December 2026: "Thursday only"). The new app
-- doesn't show it on its first page, and it used the Claude key every night. The Thursday report
-- carries on as before. The job is kept, switched off, so it can be switched on again:
-- supabase/rollback/0079_down.sql
select cron.alter_job(job_id := jobid, active := false) from cron.job where jobname = 'northcroft-last-7-days';
