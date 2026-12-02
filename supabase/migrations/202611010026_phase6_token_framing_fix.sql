-- Phase 6 Step 3 hardening follow-up — use a delimiter that cannot occur in the
-- signed JSON payload. The epoch value in the payload contains a decimal point,
-- so the original dot delimiter was unsafe.

create or replace function public.learning_recommendation_authorization_valid(
  p_authorization text,
  p_student_id uuid,
  p_operation text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_secret text;
  v_payload text;
  v_signature text;
  v_expected text;
  v_json jsonb;
  v_jti uuid;
  v_expires_at timestamptz;
begin
  if p_authorization is null or length(p_authorization) < 20 then
    return false;
  end if;
  if p_student_id is null or p_operation <> 'refresh' then
    return false;
  end if;

  v_payload := split_part(p_authorization, '|', 1);
  v_signature := split_part(p_authorization, '|', 2);
  if v_payload = '' or v_signature = '' or position('|' in substr(v_payload, 1, length(v_payload))) > 0 then
    return false;
  end if;

  select decrypted_secret into v_secret
    from vault.decrypted_secrets
   where name = 'phase6_recommendation_signing_secret'
   limit 1;
  if v_secret is null or v_secret = '' then
    return false;
  end if;

  v_expected := encode(extensions.hmac(v_payload::bytea, v_secret::bytea, 'sha256'), 'hex');
  if v_signature <> v_expected then
    return false;
  end if;

  begin
    v_json := v_payload::jsonb;
  exception when others then
    return false;
  end;
  if jsonb_typeof(v_json) <> 'object' then
    return false;
  end if;
  if (v_json ->> 'studentId')::uuid is distinct from p_student_id then
    return false;
  end if;
  if (v_json ->> 'operation') is distinct from p_operation then
    return false;
  end if;
  begin
    v_jti := (v_json ->> 'jti')::uuid;
    v_expires_at := to_timestamp((v_json ->> 'exp')::double precision);
  exception when others then
    return false;
  end;
  if v_expires_at <= now() then
    return false;
  end if;

  insert into public.learning_recommendation_authorizations
    (jti, student_id, operation, expires_at)
  values (v_jti, p_student_id, p_operation, v_expires_at)
  on conflict (jti) do nothing;
  if not found then
    return false;
  end if;
  return true;
end;
$$;

revoke all on function public.learning_recommendation_authorization_valid(text, uuid, text) from public, anon, authenticated;
