-- Back to 10 minutes' grace (app_settings.grace_minutes) for checking in.
drop trigger if exists attendance_b_late_minutes on public.attendance;
drop function if exists public.attendance_late_minutes();
