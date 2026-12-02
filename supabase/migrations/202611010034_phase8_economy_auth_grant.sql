-- Phase 8 schema-only follow-up: allow the controlled economy owner to call auth.uid()
-- from its SECURITY DEFINER RPCs and triggers. No application role gains this privilege.
grant usage on schema auth to nabta_economy_controls;
