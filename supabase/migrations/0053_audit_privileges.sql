-- RLS blocks writes without a policy, but the default table grants still
-- allow DML and TRUNCATE. Remove the client write surface and keep only
-- the authenticated read grant. service_role keeps its direct grant all.
revoke insert, update, delete, truncate on public.audit_log from anon, authenticated;
revoke all on public.audit_log from public;
grant select on public.audit_log to authenticated;

notify pgrst, 'reload schema';
