-- LOCAL/STAGING ONLY. Reviewed rollback for Phase 8 migrations 033-039.
-- Do not run against production. Do not run until separately authorized.

begin;

-- Safety guards: abort without modifying anything if economy data exists.
do $$
begin
  if exists (select 1 from public.xp_transactions where assessment_submission_id is not null) then
    raise exception 'rollback refused: xp_transactions has non-null assessment_submission_id';
  end if;
  if exists (select 1 from public.economy_config) then
    raise exception 'rollback refused: economy_config has rows';
  end if;
  if exists (select 1 from public.shop_items) then
    raise exception 'rollback refused: shop_items has rows';
  end if;
  if exists (select 1 from public.shop_purchases) then
    raise exception 'rollback refused: shop_purchases has rows';
  end if;
  if exists (select 1 from public.wallet_transactions) then
    raise exception 'rollback refused: wallet_transactions has rows';
  end if;
  if exists (select 1 from public.assessment_award_events) then
    raise exception 'rollback refused: assessment_award_events has rows';
  end if;
  if exists (select 1 from public.student_inventory) then
    raise exception 'rollback refused: student_inventory has rows';
  end if;
  if exists (select 1 from public.student_wallets where wallet_xp <> 0) then
    raise exception 'rollback refused: nonzero wallet balance';
  end if;
  if exists (select 1 from public.classroom_shop_settings where shop_enabled) then
    raise exception 'rollback refused: enabled classroom shop setting';
  end if;
end $$;

-- Ownership decision (owner-approved): reject_* helpers and economy_actor_id()
-- remain owned by postgres. This supersedes the earlier controls ownership expectation.

-- POLICY EXPRESSION BLOCKER: exact normalized USING/WITH CHECK comparison is not
-- established from the approved migrations without executing catalog deparsing.
-- Refuse rollback until the expressions are extracted and compared explicitly.
do $$
begin
  raise exception 'rollback blocked: RLS USING/WITH CHECK expressions not verified';
end $$;

-- Ownership guards.
do $$
begin
  if exists (
    select 1 from pg_tables
    where schemaname='public' and tablename='economy_admin_users'
      and tableowner <> 'postgres'
  ) then raise exception 'rollback refused: economy_admin_users owner is not postgres'; end if;

  if exists (
    select 1 from pg_tables
    where schemaname='public'
      and tablename in ('economy_config','student_wallets','shop_items','shop_purchases',
        'assessment_award_events','wallet_transactions','student_inventory',
        'classroom_shop_settings')
      and tableowner <> 'nabta_economy_controls'
  ) then raise exception 'rollback refused: economy table owner mismatch'; end if;

  if exists (
    select 1 from pg_views
    where schemaname='public'
      and viewname in ('student_shop_items','classroom_shop_status')
      and viewowner <> 'nabta_economy_controls'
  ) then raise exception 'rollback refused: economy view owner mismatch'; end if;

  if exists (
    select 1 from pg_proc p
    where p.pronamespace='public'::regnamespace
      and p.proname in ('submit_challenge_core','submit_challenge_phase8_staged')
      and p.proowner <> 'postgres'::regrole
  ) then raise exception 'rollback refused: staged submission function owner mismatch'; end if;

  if exists (
    select 1 from pg_proc p
    where p.pronamespace='public'::regnamespace
      and p.proname='lock_classroom_ownership_change'
      and p.proowner <> 'postgres'::regrole
  ) then raise exception 'rollback refused: classroom lock function owner mismatch'; end if;

  if exists (
    select 1 from pg_proc p
    where p.pronamespace='public'::regnamespace
      and p.proname in ('purchase_shop_item','set_classroom_shop_enabled','assert_purchase_has_one_debit',
        'assert_purchase_has_one_inventory','assert_event_has_one_credit','assert_wallet_integrity',
        'validate_event','validate_event_credit','fund_event','provision_wallet')
      and p.proowner <> 'nabta_economy_controls'::regrole
  ) then raise exception 'rollback refused: economy function owner mismatch'; end if;

  if exists (
    select 1 from pg_auth_members
    where roleid = 'nabta_economy_controls'::regrole
      and member <> 'postgres'::regrole
  ) then raise exception 'rollback refused: unexpected economy role membership'; end if;

  if not exists (
    select 1 from pg_auth_members
    where roleid = 'nabta_economy_controls'::regrole
      and member = 'postgres'::regrole
  ) then raise exception 'rollback refused: expected postgres membership is missing'; end if;
end $$;

-- Prove that the admin role has no direct privileges before destructive steps.
-- Do not revoke broadly: unrelated permissions must not be changed.
do $$
declare v_admin oid := 'nabta_admin_economy'::regrole;
begin
  if exists (
    select 1 from pg_namespace n
    cross join lateral aclexplode(coalesce(n.nspacl, '{}'::aclitem[])) a
    where n.nspname='public' and a.grantee=v_admin
  ) then raise exception 'rollback refused: admin has direct schema privilege'; end if;

  if exists (
    select 1 from pg_class c
    cross join lateral aclexplode(coalesce(c.relacl, '{}'::aclitem[])) a
    where c.relnamespace='public'::regnamespace
      and c.relkind in ('r','p','v','m','S','f')
      and a.grantee=v_admin
  ) then raise exception 'rollback refused: admin has direct table/sequence privilege'; end if;

  if exists (
    select 1 from pg_proc p
    cross join lateral aclexplode(coalesce(p.proacl, '{}'::aclitem[])) a
    where p.pronamespace='public'::regnamespace and a.grantee=v_admin
  ) then raise exception 'rollback refused: admin has direct function privilege'; end if;

  if exists (
    select 1 from pg_attribute at
    join pg_class c on c.oid=at.attrelid
    cross join lateral aclexplode(coalesce(at.attacl, '{}'::aclitem[])) a
    where c.relnamespace='public'::regnamespace
      and at.attnum>0 and not at.attisdropped and a.grantee=v_admin
  ) then raise exception 'rollback refused: admin has direct column privilege'; end if;

  if exists (
    select 1 from pg_default_acl d
    cross join lateral aclexplode(coalesce(d.defaclacl, '{}'::aclitem[])) a
    where d.defaclrole=v_admin or a.grantee=v_admin
  ) then raise exception 'rollback refused: admin has default ACL privilege'; end if;

  if exists (
    select 1 from pg_class where relowner=v_admin
    union all
    select 1 from pg_proc where proowner=v_admin
    union all
    select 1 from pg_namespace where nspowner=v_admin
    union all
    select 1 from pg_type where typowner=v_admin
    union all
    select 1 from pg_database where datdba=v_admin
  ) then raise exception 'rollback refused: admin owns an object'; end if;

  if exists (
    select 1 from pg_auth_members
    where roleid=v_admin or member=v_admin
  ) then raise exception 'rollback refused: admin has an unexpected role membership'; end if;

  if exists (
    select 1 from pg_shdepend
    where refclassid='pg_authid'::regclass and refobjid=v_admin
  ) then raise exception 'rollback refused: admin has a shared dependency'; end if;
end $$;

-- Inspect the economy role's direct, non-ownership privileges before destructive steps.
-- Only Phase 8-specific grants are allowed; unrelated grants abort.
do $$
declare
  v_role oid := 'nabta_economy_controls'::regrole;
  v_bad text;
  v_expected_function_grants text[] := array[
    'public.purchase_shop_item(uuid,text)|nabta_economy_controls|EXECUTE|false',
    'public.set_classroom_shop_enabled(uuid,boolean)|nabta_economy_controls|EXECUTE|false',
    'public.assert_purchase_has_one_debit()|nabta_economy_controls|EXECUTE|false',
    'public.assert_purchase_has_one_inventory()|nabta_economy_controls|EXECUTE|false',
    'public.assert_event_has_one_credit()|nabta_economy_controls|EXECUTE|false',
    'public.assert_wallet_integrity()|nabta_economy_controls|EXECUTE|false',
    'public.validate_event()|nabta_economy_controls|EXECUTE|false',
    'public.validate_event_credit()|nabta_economy_controls|EXECUTE|false',
    'public.fund_event()|nabta_economy_controls|EXECUTE|false',
    'public.provision_wallet()|nabta_economy_controls|EXECUTE|false'
  ];
begin
  select string_agg(x, ', ') into v_bad
  from (
    select n.nspname || ':' || a.privilege_type
    from pg_namespace n
    cross join lateral aclexplode(coalesce(n.nspacl, '{}'::aclitem[])) a
    where a.grantee=v_role
      and not (n.nspname='public' and a.privilege_type='USAGE')
  ) s(x);
  if v_bad is not null then raise exception 'rollback refused: unexpected economy schema grant: %', v_bad; end if;

  select string_agg(x, ', ') into v_bad
  from (
    select c.relname || ':' || a.privilege_type
    from pg_class c
    cross join lateral aclexplode(coalesce(c.relacl, '{}'::aclitem[])) a
    where a.grantee=v_role
      and not (
        c.relnamespace='public'::regnamespace
        and c.relname in ('profiles','classrooms','classroom_memberships','xp_transactions','submissions','economy_admin_users')
        and c.relkind='r'
        and a.privilege_type='SELECT'
      )
  ) s(x);
  if v_bad is not null then raise exception 'rollback refused: unexpected economy table/sequence grant: %', v_bad; end if;

  select string_agg(x, ', ') into v_bad
  from (
    select p.oid::regprocedure::text || ':' || a.privilege_type || ':' || a.is_grantable
    from pg_proc p
    cross join lateral aclexplode(coalesce(p.proacl, '{}'::aclitem[])) a
    where a.grantee=v_role
      and not exists (
        select 1 from unnest(v_expected_function_grants) x
        where p.oid=to_regprocedure(split_part(x, '|', 1))
          and p.pronamespace='public'::regnamespace
          and a.privilege_type=split_part(x, '|', 3)
          and a.is_grantable=split_part(x, '|', 4)::boolean
      )
  ) s(x);
  if v_bad is not null then raise exception 'rollback refused: unexpected economy function grant: %', v_bad; end if;

  select string_agg(x, ', ') into v_bad
  from unnest(v_expected_function_grants) x
  where not exists (
    select 1
    from pg_proc p
    cross join lateral aclexplode(coalesce(p.proacl, '{}'::aclitem[])) a
    where p.oid=to_regprocedure(split_part(x, '|', 1))
      and p.pronamespace='public'::regnamespace
      and a.grantee=v_role
      and a.privilege_type=split_part(x, '|', 3)
      and a.is_grantable=split_part(x, '|', 4)::boolean
  );
  if v_bad is not null then raise exception 'rollback refused: missing economy function grant: %', v_bad; end if;

  select string_agg(x, ', ') into v_bad
  from (
    select c.relname || '.' || at.attname || ':' || a.privilege_type
    from pg_attribute at
    join pg_class c on c.oid=at.attrelid
    cross join lateral aclexplode(coalesce(at.attacl, '{}'::aclitem[])) a
    where a.grantee=v_role
      and c.relnamespace='public'::regnamespace
      and at.attnum>0 and not at.attisdropped
  ) s(x);
  if v_bad is not null then raise exception 'rollback refused: unexpected economy column grant: %', v_bad; end if;

  if exists (
    select 1 from pg_default_acl d
    cross join lateral aclexplode(coalesce(d.defaclacl, '{}'::aclitem[])) a
    where d.defaclrole=v_role or a.grantee=v_role
  ) then raise exception 'rollback refused: unexpected economy default ACL'; end if;
end $$;

-- Complete preflight inventory. Missing or extra Phase 8 objects abort the rollback.
do $$
declare
  v_missing text;
  v_unexpected text;
  v_bad integer;
  v_expected_tables text[] := array[
    'economy_config','student_wallets','shop_items','shop_purchases',
    'assessment_award_events','wallet_transactions','student_inventory',
    'classroom_shop_settings','economy_admin_users'
  ];
  v_expected_views text[] := array['student_shop_items','classroom_shop_status'];
  v_expected_functions text[] := array[
    'public.submit_challenge_core(uuid,jsonb)',
    'public.submit_challenge_phase8_staged(uuid,jsonb)',
    'public.lock_classroom_ownership_change()',
    'public.purchase_shop_item(uuid,text)',
    'public.set_classroom_shop_enabled(uuid,boolean)',
    'public.assert_purchase_has_one_debit()',
    'public.assert_purchase_has_one_inventory()',
    'public.assert_event_has_one_credit()',
    'public.assert_wallet_integrity()',
    'public.validate_event()',
    'public.validate_event_credit()',
    'public.fund_event()',
    'public.provision_wallet()',
    'public.reject_purchase_mutation()',
    'public.reject_event_mutation()',
    'public.reject_inventory_mutation()',
    'public.reject_wallet_mutation()',
    'public.reject_economy_config_mutation()',
    'public.reject_truncate()',
    'public.economy_actor_id()'
  ];
  v_expected_function_owners text[] := array[
    'public.submit_challenge_core(uuid,jsonb)|postgres',
    'public.submit_challenge_phase8_staged(uuid,jsonb)|postgres',
    'public.lock_classroom_ownership_change()|postgres',
    'public.purchase_shop_item(uuid,text)|nabta_economy_controls',
    'public.set_classroom_shop_enabled(uuid,boolean)|nabta_economy_controls',
    'public.assert_purchase_has_one_debit()|nabta_economy_controls',
    'public.assert_purchase_has_one_inventory()|nabta_economy_controls',
    'public.assert_event_has_one_credit()|nabta_economy_controls',
    'public.assert_wallet_integrity()|nabta_economy_controls',
    'public.validate_event()|nabta_economy_controls',
    'public.validate_event_credit()|nabta_economy_controls',
    'public.fund_event()|nabta_economy_controls',
    'public.provision_wallet()|nabta_economy_controls',
    'public.reject_purchase_mutation()|postgres',
    'public.reject_event_mutation()|postgres',
    'public.reject_inventory_mutation()|postgres',
    'public.reject_wallet_mutation()|postgres',
    'public.reject_economy_config_mutation()|postgres',
    'public.reject_truncate()|postgres',
    'public.economy_actor_id()|postgres'
  ];
  v_expected_trigger_tables text[] := array[
    'shop_purchases_immutable|shop_purchases|reject_purchase_mutation()|O|B|24|R|',
    'assessment_events_immutable|assessment_award_events|reject_event_mutation()|O|B|24|R|',
    'student_inventory_immutable|student_inventory|reject_inventory_mutation()|O|B|24|R|',
    'wallet_transactions_append_only|wallet_transactions|reject_wallet_mutation()|O|B|24|R|',
    'economy_config_immutable|economy_config|reject_economy_config_mutation()|O|B|24|R|',
    'wallet_transactions_no_truncate|wallet_transactions|reject_truncate()|O|B|32|S|',
    'shop_purchases_no_truncate|shop_purchases|reject_truncate()|O|B|32|S|',
    'assessment_events_no_truncate|assessment_award_events|reject_truncate()|O|B|32|S|',
    'student_inventory_no_truncate|student_inventory|reject_truncate()|O|B|32|S|',
    'student_wallets_no_delete|student_wallets|reject_wallet_mutation()|O|B|8|R|',
    'student_wallets_no_truncate|student_wallets|reject_truncate()|O|B|32|S|',
    'shop_purchases_one_debit|shop_purchases|assert_purchase_has_one_debit()|O|A|4|R|',
    'shop_purchases_one_inventory|shop_purchases|assert_purchase_has_one_inventory()|O|A|4|R|',
    'assessment_events_one_credit|assessment_award_events|assert_event_has_one_credit()|O|A|4|R|',
    'wallet_integrity_on_tx|wallet_transactions|assert_wallet_integrity()|O|A|4|R|',
    'wallet_integrity_on_wallet|student_wallets|assert_wallet_integrity()|O|A|20|R|',
    'assessment_events_validate|assessment_award_events|validate_event()|O|B|4|R|',
    'assessment_events_fund|assessment_award_events|fund_event()|O|A|4|R|',
    'wallet_transactions_validate|wallet_transactions|validate_event_credit()|O|B|20|R|',
    'profiles_wallet_provision|profiles|provision_wallet()|O|A|4|R|',
    'classrooms_lock_shop_ownership|classrooms|lock_classroom_ownership_change()|O|B|16|R|teacher_id'
  ];
  v_expected_policy_defs text[] := array[
    'economy_admin_users_select_controls|economy_admin_users|nabta_economy_controls|SELECT|PERMISSIVE',
    'student_wallets_select_own|student_wallets|authenticated|SELECT|PERMISSIVE',
    'wallet_transactions_select_own|wallet_transactions|authenticated|SELECT|PERMISSIVE',
    'assessment_events_select_own|assessment_award_events|authenticated|SELECT|PERMISSIVE',
    'shop_purchases_select_own|shop_purchases|authenticated|SELECT|PERMISSIVE',
    'student_inventory_select_own|student_inventory|authenticated|SELECT|PERMISSIVE',
    'classroom_settings_select_teacher|classroom_shop_settings|authenticated|SELECT|PERMISSIVE',
    'economy_controls_read_profiles|profiles|nabta_economy_controls|SELECT|PERMISSIVE',
    'economy_controls_read_classrooms|classrooms|nabta_economy_controls|SELECT|PERMISSIVE',
    'economy_controls_read_memberships|classroom_memberships|nabta_economy_controls|SELECT|PERMISSIVE',
    'economy_controls_read_xp|xp_transactions|nabta_economy_controls|SELECT|PERMISSIVE',
    'economy_controls_read_submissions|submissions|nabta_economy_controls|SELECT|PERMISSIVE'
  ];
  v_expected_constraint_defs text[] := array[
    'xp_transactions_assessment_submission_fkey|xp_transactions|f|FOREIGN KEY (assessment_submission_id) REFERENCES submissions(id) ON DELETE RESTRICT',
    'xp_transactions_id_source_student_key|xp_transactions|u|UNIQUE (id, source_id, student_id)',
    'xp_transactions_id_submission_student_key|xp_transactions|u|UNIQUE (id, assessment_submission_id, student_id)',
    'submissions_id_assessment_student_key|submissions|u|UNIQUE (id, assessment_id, student_id)'
  ];
begin
  select string_agg(t, ', ') into v_missing
  from unnest(v_expected_tables) t
  where to_regclass('public.' || t) is null;
  if v_missing is not null then
    raise exception 'rollback refused: missing expected table(s): %', v_missing;
  end if;

  select string_agg(v, ', ') into v_missing
  from unnest(v_expected_views) v
  where to_regclass('public.' || v) is null;
  if v_missing is not null then
    raise exception 'rollback refused: missing expected view(s): %', v_missing;
  end if;

  select string_agg(f, ', ') into v_missing
  from unnest(v_expected_functions) f
  where to_regprocedure(f) is null;
  if v_missing is not null then
    raise exception 'rollback refused: missing expected function(s): %', v_missing;
  end if;

  select string_agg(x, ', ') into v_missing
  from unnest(v_expected_function_owners) x
  where to_regprocedure(split_part(x, '|', 1)) is null
     or (select p.proowner from pg_proc p
         where p.oid = to_regprocedure(split_part(x, '|', 1)))
        <> split_part(x, '|', 2)::regrole;
  if v_missing is not null then
    raise exception 'rollback refused: missing/misowned expected function(s): %', v_missing;
  end if;

  select string_agg(x, ', ') into v_missing
  from unnest(v_expected_trigger_tables) x
  where not exists (
    select 1
    from pg_trigger g
    join pg_class c on c.oid = g.tgrelid
    where g.tgname = split_part(x, '|', 1)
      and c.relname = split_part(x, '|', 2)
      and c.relnamespace='public'::regnamespace
      and g.tgfoid = to_regprocedure('public.' || split_part(x, '|', 3))
      and g.tgenabled = split_part(x, '|', 4)
  );
  if v_missing is not null then
    raise exception 'rollback refused: missing/mismatched expected trigger(s): %', v_missing;
  end if;

  select string_agg(x, ', ') into v_missing
  from unnest(v_expected_policy_defs) x
  where not exists (
    select 1 from pg_policies q
    where q.schemaname='public'
      and q.policyname = split_part(x, '|', 1)
      and q.tablename = split_part(x, '|', 2)
      and q.roles = array[split_part(x, '|', 3)]::name[]
      and q.cmd = split_part(x, '|', 4)
      and q.permissive = split_part(x, '|', 5)
      and q.with_check is null
  );
  if v_missing is not null then
    raise exception 'rollback refused: missing/mis-scoped expected policy(s): %', v_missing;
  end if;

  select string_agg(x, ', ') into v_missing
  from unnest(v_expected_constraint_defs) x
  where not exists (
    select 1
    from pg_constraint k
    join pg_class c on c.oid = k.conrelid
    where k.conname = split_part(x, '|', 1)
      and c.relname = split_part(x, '|', 2)
      and c.relnamespace='public'::regnamespace
      and k.contype::text = split_part(x, '|', 3)
      and pg_get_constraintdef(k.oid) = split_part(x, '|', 4)
  );
  if v_missing is not null then
    raise exception 'rollback refused: missing/mismatched expected constraint(s): %', v_missing;
  end if;

  -- No unexpected Phase 8 tables or views.
  select string_agg(c.relname, ', ') into v_unexpected
  from pg_class c
  where c.relnamespace='public'::regnamespace
    and c.relkind in ('r','p','v','m','S','f')
    and (
      c.relname ~ '^(economy_|shop_|wallet_|student_wallet|assessment_award_|classroom_shop_|student_inventory|xp_transactions_)|phase8'
    )
    and not (
      c.relname = any(v_expected_tables) or c.relname = any(v_expected_views)
    );
  if v_unexpected is not null then
    raise exception 'rollback refused: unexpected Phase 8 table/view: %', v_unexpected;
  end if;

  -- No unexpected Phase 8 functions.
  select string_agg(p.proname, ', ') into v_unexpected
  from pg_proc p
  where p.pronamespace='public'::regnamespace
    and (
      p.proname ~ '^(submit_challenge_|purchase_shop_|set_classroom_shop_|assert_|validate_event|fund_event|provision_wallet|reject_|economy_actor_id|lock_classroom_)|phase8'
    )
    and not (
      p.proname in (
        'submit_challenge_core','submit_challenge_phase8_staged',
        'purchase_shop_item','set_classroom_shop_enabled',
        'assert_purchase_has_one_debit','assert_purchase_has_one_inventory',
        'assert_event_has_one_credit','assert_wallet_integrity',
        'validate_event','validate_event_credit','fund_event',
        'provision_wallet','reject_purchase_mutation','reject_event_mutation',
        'reject_inventory_mutation','reject_wallet_mutation',
        'reject_economy_config_mutation','reject_truncate',
        'economy_actor_id','lock_classroom_ownership_change'
      )
    );
  if v_unexpected is not null then
    raise exception 'rollback refused: unexpected Phase 8 function: %', v_unexpected;
  end if;

  -- No unexpected Phase 8 triggers, including expected names attached to the wrong table.
  select string_agg(g.tgname, ', ') into v_unexpected
  from pg_trigger g
  join pg_class c on c.oid=g.tgrelid
  where c.relnamespace='public'::regnamespace
    and g.tgname ~ '^(shop_|assessment_|student_|wallet_|economy_|profiles_wallet_|classrooms_lock_)|phase8'
    and not exists (
      select 1 from unnest(v_expected_trigger_tables) x
      where g.tgname = split_part(x, '|', 1)
        and c.relname = split_part(x, '|', 2)
        and g.tgfoid = to_regprocedure('public.' || split_part(x, '|', 3))
        and g.tgenabled = split_part(x, '|', 4)
        and (g.tgtype & 1) = case split_part(x, '|', 7) when 'R' then 1 else 0 end
        and (g.tgtype & 2) = case split_part(x, '|', 5) when 'B' then 2 else 0 end
        and (g.tgtype & 60) = split_part(x, '|', 6)::integer
        and (
          split_part(x, '|', 8) = ''
          or exists (
            select 1 from pg_attribute at
            where at.attrelid = c.oid
              and at.attname = split_part(x, '|', 8)
              and at.attnum = any(g.tgattr::int2[])
          )
        )
    );
  if v_unexpected is not null then
    raise exception 'rollback refused: unexpected Phase 8 trigger: %', v_unexpected;
  end if;

  -- No unexpected Phase 8 policies, including extra roles or wrong table.
  select string_agg(policyname, ', ') into v_unexpected
  from pg_policies
  where schemaname='public'
    and policyname ~ '^(economy_|student_wallets_|wallet_transactions_|assessment_events_|shop_purchases_|student_inventory_|classroom_settings_)|phase8'
    and not exists (
      select 1 from unnest(v_expected_policy_defs) x
      where policyname = split_part(x, '|', 1)
        and tablename = split_part(x, '|', 2)
        and roles = array[split_part(x, '|', 3)]::name[]
        and cmd = split_part(x, '|', 4)
        and permissive = split_part(x, '|', 5)
        and with_check is null
    );
  if v_unexpected is not null then
    raise exception 'rollback refused: unexpected Phase 8 policy: %', v_unexpected;
  end if;

  -- No unexpected Phase 8 constraints on existing XP/submissions objects.
  select string_agg(conname, ', ') into v_unexpected
  from pg_constraint k
  join pg_class c on c.oid=k.conrelid
  where c.relnamespace='public'::regnamespace
    and c.relname in ('xp_transactions','submissions')
    and k.conname ~ '^(xp_transactions_assessment_|xp_transactions_id_|submissions_id_assessment_)|phase8'
    and not exists (
      select 1 from unnest(v_expected_constraint_defs) x
      where k.conname = split_part(x, '|', 1)
        and c.relname = split_part(x, '|', 2)
    );
  if v_unexpected is not null then
    raise exception 'rollback refused: unexpected Phase 8 constraint: %', v_unexpected;
  end if;

  -- Any custom constraint on a Phase 8 table must follow that table's name prefix.
  select string_agg(k.conname, ', ') into v_unexpected
  from pg_constraint k
  join pg_class c on c.oid=k.conrelid
  where c.relnamespace='public'::regnamespace
    and c.relname = any(v_expected_tables)
    and k.conname not like c.relname || '%';
  if v_unexpected is not null then
    raise exception 'rollback refused: non-table-aligned Phase 8 constraint: %', v_unexpected;
  end if;
end $$;

-- 1. Staged submission definitions.
drop function if exists public.submit_challenge_phase8_staged(uuid,jsonb);
drop function if exists public.submit_challenge_core(uuid,jsonb);

-- 2. Classroom ownership trigger / lock helper.
drop trigger if exists classrooms_lock_shop_ownership on public.classrooms;
drop function if exists public.lock_classroom_ownership_change();

-- 3. Economy triggers.
drop trigger if exists shop_purchases_immutable on public.shop_purchases;
drop trigger if exists assessment_events_immutable on public.assessment_award_events;
drop trigger if exists student_inventory_immutable on public.student_inventory;
drop trigger if exists wallet_transactions_append_only on public.wallet_transactions;
drop trigger if exists economy_config_immutable on public.economy_config;
drop trigger if exists wallet_transactions_no_truncate on public.wallet_transactions;
drop trigger if exists shop_purchases_no_truncate on public.shop_purchases;
drop trigger if exists assessment_events_no_truncate on public.assessment_award_events;
drop trigger if exists student_inventory_no_truncate on public.student_inventory;
drop trigger if exists student_wallets_no_delete on public.student_wallets;
drop trigger if exists student_wallets_no_truncate on public.student_wallets;
drop trigger if exists shop_purchases_one_debit on public.shop_purchases;
drop trigger if exists shop_purchases_one_inventory on public.shop_purchases;
drop trigger if exists assessment_events_one_credit on public.assessment_award_events;
drop trigger if exists wallet_integrity_on_tx on public.wallet_transactions;
drop trigger if exists wallet_integrity_on_wallet on public.student_wallets;
drop trigger if exists assessment_events_validate on public.assessment_award_events;
drop trigger if exists assessment_events_fund on public.assessment_award_events;
drop trigger if exists wallet_transactions_validate on public.wallet_transactions;
drop trigger if exists profiles_wallet_provision on public.profiles;

-- 4. Views.
drop view if exists public.student_shop_items;
drop view if exists public.classroom_shop_status;

-- 5. Economy functions.
drop function if exists public.purchase_shop_item(uuid,text);
drop function if exists public.set_classroom_shop_enabled(uuid,boolean);
drop function if exists public.assert_purchase_has_one_debit();
drop function if exists public.assert_purchase_has_one_inventory();
drop function if exists public.assert_event_has_one_credit();
drop function if exists public.assert_wallet_integrity();
drop function if exists public.validate_event();
drop function if exists public.validate_event_credit();
drop function if exists public.fund_event();
drop function if exists public.provision_wallet();
drop function if exists public.reject_purchase_mutation();
drop function if exists public.reject_event_mutation();
drop function if exists public.reject_inventory_mutation();
drop function if exists public.reject_wallet_mutation();
drop function if exists public.reject_economy_config_mutation();
drop function if exists public.reject_truncate();
drop function if exists public.economy_actor_id();

-- 6. Internal read policies on pre-existing tables.
drop policy if exists economy_controls_read_profiles on public.profiles;
drop policy if exists economy_controls_read_classrooms on public.classrooms;
drop policy if exists economy_controls_read_memberships on public.classroom_memberships;
drop policy if exists economy_controls_read_xp on public.xp_transactions;
drop policy if exists economy_controls_read_submissions on public.submissions;

-- 7. Economy tables in dependency order.
drop table if exists public.wallet_transactions;
drop table if exists public.student_inventory;
drop table if exists public.shop_purchases;
drop table if exists public.assessment_award_events;
drop table if exists public.shop_items;
drop table if exists public.classroom_shop_settings;
drop table if exists public.student_wallets;
drop table if exists public.economy_config;
drop table if exists public.economy_admin_users;

-- 8. Phase 8 XP/submission constraints and column.
alter table public.xp_transactions drop constraint if exists xp_transactions_assessment_submission_fkey;
alter table public.xp_transactions drop constraint if exists xp_transactions_id_submission_student_key;
alter table public.xp_transactions drop constraint if exists xp_transactions_id_source_student_key;
alter table public.submissions drop constraint if exists submissions_id_assessment_student_key;
alter table public.xp_transactions drop column if exists assessment_submission_id;

-- Remove only the explicitly identified Phase 8 grants.
revoke usage on schema public from nabta_economy_controls;
revoke select on public.profiles, public.classrooms, public.classroom_memberships,
  public.xp_transactions, public.submissions
from nabta_economy_controls;

-- Remove the only expected membership.
revoke nabta_economy_controls from postgres;

-- Pre-DROP ROLE checks. Any failure aborts the whole rollback transaction.
do $$
declare
  v_role_oid oid := 'nabta_economy_controls'::regrole;
  v_admin_oid oid := 'nabta_admin_economy'::regrole;
  v_bad integer;
begin
  -- 9a. Neither economy role may own any remaining object.
  select count(*) into v_bad
  from (
    select 1 from pg_class where relowner in (v_role_oid, v_admin_oid)
    union all
    select 1 from pg_proc where proowner in (v_role_oid, v_admin_oid)
    union all
    select 1 from pg_namespace where nspowner in (v_role_oid, v_admin_oid)
    union all
    select 1 from pg_type where typowner in (v_role_oid, v_admin_oid)
    union all
    select 1 from pg_database where datdba in (v_role_oid, v_admin_oid)
  ) owned;
  if v_bad <> 0 then
    raise exception 'rollback refused: economy role still owns % object(s)', v_bad;
  end if;

  -- 9b. No direct schema privilege remains.
  select count(*) into v_bad
  from pg_namespace n
  cross join lateral aclexplode(coalesce(n.nspacl, '{}'::aclitem[])) a
  where n.nspname = 'public'
    and a.grantee in (v_role_oid, v_admin_oid);
  if v_bad <> 0 then
    raise exception 'rollback refused: direct schema privilege remains';
  end if;

  -- 9c. No direct table/sequence privilege remains on existing objects.
  select count(*) into v_bad
  from pg_class c
  cross join lateral aclexplode(coalesce(c.relacl, '{}'::aclitem[])) a
  where c.relnamespace = 'public'::regnamespace
    and c.relkind in ('r','p','v','m','S','f')
    and a.grantee in (v_role_oid, v_admin_oid);
  if v_bad <> 0 then
    raise exception 'rollback refused: direct table/sequence privilege remains';
  end if;

  -- 9d. No direct function privilege remains.
  select count(*) into v_bad
  from pg_proc p
  cross join lateral aclexplode(coalesce(p.proacl, '{}'::aclitem[])) a
  where p.pronamespace = 'public'::regnamespace
    and a.grantee in (v_role_oid, v_admin_oid);
  if v_bad <> 0 then
    raise exception 'rollback refused: direct function privilege remains';
  end if;

  -- 9e. No direct column privilege remains.
  select count(*) into v_bad
  from pg_attribute at
  join pg_class c on c.oid = at.attrelid
  cross join lateral aclexplode(coalesce(at.attacl, '{}'::aclitem[])) a
  where c.relnamespace = 'public'::regnamespace
    and at.attnum > 0
    and not at.attisdropped
    and a.grantee in (v_role_oid, v_admin_oid);
  if v_bad <> 0 then
    raise exception 'rollback refused: direct column privilege remains';
  end if;

  -- 9f. No role membership remains in either direction.
  select count(*) into v_bad
  from pg_auth_members
  where roleid in (v_role_oid, v_admin_oid)
     or member in (v_role_oid, v_admin_oid);
  if v_bad <> 0 then
    raise exception 'rollback refused: unexpected role membership remains';
  end if;

  -- 9g. No shared dependency on either role remains.
  select count(*) into v_bad
  from pg_shdepend
  where refclassid = 'pg_authid'::regclass
    and refobjid in (v_role_oid, v_admin_oid);
  if v_bad <> 0 then
    raise exception 'rollback refused: role dependency remains';
  end if;

  -- 9h. No default ACL grant or ownership remains.
  select count(*) into v_bad
  from pg_default_acl d
  cross join lateral aclexplode(coalesce(d.defaclacl, '{}'::aclitem[])) a
  where d.defaclrole in (v_role_oid, v_admin_oid)
     or a.grantee in (v_role_oid, v_admin_oid);
  if v_bad <> 0 then
    raise exception 'rollback refused: default ACL dependency remains';
  end if;

  -- 9i. The expected postgres membership is definitely gone.
  if pg_has_role('postgres'::name, 'nabta_economy_controls'::name, 'member') then
    raise exception 'rollback refused: postgres still belongs to economy role';
  end if;
end $$;

-- 9j. Drop only after every check passes. No CASCADE.
drop role if exists nabta_admin_economy;
drop role if exists nabta_economy_controls;

-- 10. Live public function must remain unchanged.
do $$
begin
  if not exists (
    select 1 from pg_proc
    where pronamespace='public'::regnamespace
      and proname='submit_challenge'
      and pg_get_function_identity_arguments(oid) = 'uuid, jsonb'
  ) then
    raise exception 'rollback failed: live submit_challenge is missing';
  end if;
end $$;

commit;
