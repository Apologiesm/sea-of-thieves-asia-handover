-- The dynamic master-control loop in 0028 created an ALL policy on
-- audit_log. That let the same admins the audit trail holds accountable
-- insert, edit, or delete its rows. Audit writes already happen inside
-- security-definer functions, so remove the client write path entirely.
drop policy if exists "audit_log_master_admin_all" on public.audit_log;

-- Keep an explicit admin read policy. The existing audit_log_select
-- (0004) and admin_read_audit_log (0007) policies remain in place.
drop policy if exists "audit_log_admin_read" on public.audit_log;
create policy "audit_log_admin_read" on public.audit_log
  for select to authenticated
  using (public.is_admin());

notify pgrst, 'reload schema';
