-- Phase 8 schema-only follow-up: internal read access for the controlled economy owner.
-- These policies apply only to the NOLOGIN economy role; client roles are unchanged.
create policy economy_controls_read_profiles
  on public.profiles for select to nabta_economy_controls using (true);
create policy economy_controls_read_classrooms
  on public.classrooms for select to nabta_economy_controls using (true);
create policy economy_controls_read_memberships
  on public.classroom_memberships for select to nabta_economy_controls using (true);
create policy economy_controls_read_xp
  on public.xp_transactions for select to nabta_economy_controls using (true);
create policy economy_controls_read_submissions
  on public.submissions for select to nabta_economy_controls using (true);
