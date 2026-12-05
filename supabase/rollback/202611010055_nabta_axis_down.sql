-- Rollback for migration 055. No learning data is touched.
begin;

drop function public.school_axis(uuid);
drop function public.classroom_axis_level(uuid);
update public.school_plan_catalog
   set features = array_remove(array_remove(array_remove(features, 'axis_core'), 'axis_expanded'), 'axis_advanced');

commit;