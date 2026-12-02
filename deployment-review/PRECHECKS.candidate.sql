-- ============================================================================
--  NABTA — DEPLOYMENT PRECHECKS (READ-ONLY DIAGNOSTIC GATE)
-- ============================================================================
--  This file is NOT deployment authorization and performs no writes.
--  Run only against a verified project using a scoped read-only connection.
--  Do not select vault.decrypted_secrets or any secret value.
--  Expected after: 001-039 fully applied, Vault provisioned, no partial states.
-- ============================================================================

-- 1. Database identity
select
  current_database() as database_name,
  current_user as database_user,
  current_setting('server_version') as server_version;

-- 2. Core tables and required columns
with expected(table_name, column_name) as (values
  ('profiles','id'),('profiles','role'),('profiles','xp'),('profiles','level'),
  ('profiles','onboarding_completed'),
  ('classrooms','id'),('classrooms','teacher_id'),
  ('classroom_memberships','classroom_id'),('classroom_memberships','student_id'),
  ('lessons','id'),('lessons','teacher_id'),
  ('lesson_assignments','id'),('lesson_assignments','classroom_id'),('lesson_assignments','lesson_id'),
  ('lesson_objectives','id'),('lesson_objectives','lesson_id'),('lesson_objectives','approved'),
  ('assessments','id'),('assessments','lesson_id'),('assessments','kind'),('assessments','status'),
  ('submissions','id'),('submissions','student_id'),('submissions','assessment_id'),
  ('xp_transactions','id'),('xp_transactions','student_id'),('xp_transactions','source_type'),
  ('xp_transactions','source_id')
)
select e.table_name, e.column_name,
       (c.column_name is not null) as present,
       c.data_type, c.is_nullable
from expected e
left join information_schema.columns c
  on c.table_schema='public' and c.table_name=e.table_name and c.column_name=e.column_name
order by e.table_name, e.column_name;

-- 3. Required core functions and signatures
select
  to_regprocedure('public.is_classroom_member(uuid)') as is_classroom_member,
  to_regprocedure('public.submit_challenge(uuid,jsonb)') as submit_challenge,
  to_regprocedure('public.mark_lesson_studied(uuid)') as mark_lesson_studied,
  to_regprocedure('public.join_classroom_by_code(text)') as join_classroom_by_code;

-- 4. Migration 021 dependency and completeness
select
  to_regclass('public.intervention_evaluations') as intervention_evaluations,
  to_regclass('public.interventions') as interventions,
  to_regprocedure('public.evaluate_intervention(uuid)') as evaluate_intervention,
  to_regprocedure('public.save_intervention_evaluation(uuid,jsonb)') as save_intervention_evaluation,
  to_regprocedure('public.student_can_access_activity(uuid)') as student_can_access_activity,
  to_regprocedure('public.practice_completed(uuid)') as practice_completed,
  to_regprocedure('public.assign_intervention(uuid)') as assign_intervention;

select table_name, column_name, data_type, is_nullable
from information_schema.columns
where table_schema='public'
  and table_name in ('assessments','interventions','intervention_evaluations')
  and column_name in (
    'intervention_id','plan','reviewed_at','reviewed_by','reviewed_revision',
    'completed_at','evaluated_at','scope','student_id','baseline_assessment_id',
    'followup_assessment_id','baseline_attempts','followup_attempts',
    'baseline_average','followup_average','delta','comparable','limitations',
    'evidence','created_at','updated_at'
  )
order by table_name, ordinal_position;

select conrelid::regclass as table_name, conname, contype, pg_get_constraintdef(oid) as definition
from pg_constraint
where conrelid in (
  to_regclass('public.assessments'),
  to_regclass('public.interventions'),
  to_regclass('public.intervention_evaluations')
)
order by table_name, conname;

select tablename, indexname, indexdef
from pg_indexes
where schemaname='public'
  and tablename in ('assessments','interventions','intervention_evaluations')
order by tablename, indexname;

select tgrelid::regclass as table_name, tgname, tgenabled
from pg_trigger
where not tgisinternal
  and tgrelid in (
    to_regclass('public.assessments'),
    to_regclass('public.interventions'),
    to_regclass('public.submissions')
  )
order by table_name, tgname;

select tablename, policyname, roles, cmd, qual, with_check
from pg_policies
where schemaname='public'
  and tablename in ('intervention_evaluations','assessments','questions')
order by tablename, policyname;

-- 5. Recommendation chain 024-028
select
  to_regclass('public.learning_recommendations') as learning_recommendations,
  to_regclass('public.learning_recommendation_events') as recommendation_events,
  to_regclass('public.learning_recommendation_authorizations') as recommendation_authorizations,
  to_regprocedure('public.student_improvement_signals()') as student_improvement_signals,
  to_regprocedure('public.refresh_learning_recommendations(jsonb,text,uuid)') as final_refresh_rpc,
  to_regprocedure('public.record_learning_recommendation_event(uuid,text,jsonb)') as record_event,
  to_regprocedure('public.record_learning_recommendation_completion(uuid,uuid)') as record_completion;

select p.oid::regprocedure::text as signature,
       p.proowner::regrole as owner,
       p.prosecdef as security_definer,
       coalesce(p.proconfig::text,'') as function_config,
       p.proacl::text as acl
from pg_proc p
join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public'
  and p.proname in (
    'refresh_learning_recommendations',
    'learning_recommendation_authorization_valid',
    'student_improvement_signals',
    'record_learning_recommendation_event',
    'record_learning_recommendation_completion'
  )
order by signature;

select p.oid::regprocedure::text as signature,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth_exec,
       has_function_privilege('anon', p.oid, 'EXECUTE') as anon_exec,
       has_function_privilege('service_role', p.oid, 'EXECUTE') as service_exec
from pg_proc p
join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public'
  and p.proname='refresh_learning_recommendations';

-- 6. Vault metadata only (never secret values)
select name
from vault.secrets
where name in (
  'lesson_context_provenance_hmac_v1',
  'phase6_recommendation_signing_secret'
)
order by name;

-- 7. Economy chain 033-039
select
  to_regclass('public.economy_config') as economy_config,
  to_regclass('public.student_wallets') as student_wallets,
  to_regclass('public.shop_items') as shop_items,
  to_regclass('public.classroom_shop_settings') as classroom_shop_settings,
  to_regclass('public.shop_purchases') as shop_purchases,
  to_regclass('public.assessment_award_events') as assessment_award_events,
  to_regclass('public.wallet_transactions') as wallet_transactions,
  to_regclass('public.student_inventory') as student_inventory,
  to_regclass('public.economy_admin_users') as economy_admin_users;

select rolname from pg_roles
where rolname in ('nabta_economy_controls','nabta_admin_economy')
order by rolname;

select r.rolname as role, m.rolname as member
from pg_auth_members am
join pg_roles r on r.oid=am.roleid
join pg_roles m on m.oid=am.member
where r.rolname='nabta_economy_controls';

select c.relname, pg_get_userbyid(c.relowner) as owner
from pg_class c
where c.relnamespace='public'::regnamespace
  and c.relname in (
    'economy_config','student_wallets','shop_items','classroom_shop_settings',
    'shop_purchases','assessment_award_events','wallet_transactions',
    'student_inventory','economy_admin_users'
  )
order by c.relname;

select p.oid::regprocedure::text as signature,
       p.proowner::regrole as owner,
       p.prosecdef as security_definer,
       coalesce(p.proconfig::text,'') as function_config
from pg_proc p
join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public'
  and p.proname in (
    'purchase_shop_item','set_classroom_shop_enabled','validate_event',
    'validate_event_credit','fund_event','provision_wallet','assert_wallet_integrity'
  )
order by signature;

select tablename, policyname, roles, cmd, qual, with_check
from pg_policies
where schemaname='public'
  and tablename in (
    'student_wallets','wallet_transactions','shop_purchases','student_inventory',
    'assessment_award_events','classroom_shop_settings','economy_admin_users'
  )
order by tablename, policyname;

-- 8. Partial-application flags
select
  (to_regclass('public.interventions') is not null
    and to_regclass('public.intervention_evaluations') is null) as migration_021_partial,
  (to_regclass('public.learning_recommendations') is not null
    and to_regclass('public.learning_recommendation_authorizations') is null) as recommendation_chain_partial,
  (to_regclass('public.student_wallets') is not null
    and to_regclass('public.wallet_transactions') is null) as economy_chain_partial,
  (to_regclass('public.economy_config') is not null
    and to_regclass('public.economy_admin_users') is null) as economy_config_partial;

-- 9. Migration ledger presence only (not authoritative)
select to_regclass('supabase_migrations.schema_migrations') is not null as has_cli_ledger;
