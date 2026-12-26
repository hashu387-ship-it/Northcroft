-- Switches the nightly "last 7 days" write-up (9:35 pm Riyadh) on again.
select cron.alter_job(job_id := jobid, active := true) from cron.job where jobname = 'northcroft-last-7-days';
