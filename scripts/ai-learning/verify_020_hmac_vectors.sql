-- =============================================================================
-- B1 — PENDING activation verification: shared 17-field canonical/HMAC vectors
--
-- DO NOT RUN until migration 020 is applied to the local target and B1 is approved.
-- Single transaction with ROLLBACK; temporary table only; no Vault/persistent writes.
-- The vector fields and expected values are shared with
-- scripts/ai/fixtures/lesson-context-provenance-vectors.json and the Node test.
-- The SQL builder is helper-level; actual RPC/Vault behavior remains a pending test.
-- =============================================================================
\set ON_ERROR_STOP on
\pset pager off
\encoding UTF8

begin;

create temp table shared_vectors (
  label text primary key,
  fields jsonb not null,
  expected_canonical text not null,
  expected_signature text not null
) on commit drop;

insert into shared_vectors(label, fields, expected_canonical, expected_signature) values (
  'ascii',
  $vec${"requestId":"3f2504e0-4f89-41d3-9a0c-0305e82c3301","issuedAtEpoch":"1763337600","expiresAtEpoch":"1763337900","teacherId":"7e000000-0000-4000-8000-000000000001","lessonId":"7e000000-0000-4000-8000-000000000021","agentRunId":"9e000000-0000-4000-8000-000000000042","provider":"openai","model":"gpt-test-2026","promptVersion":"lesson-context.openai.v1","schemaVersion":"1","sourceHash":"lcs1_0123abcd","expectedVersion":"8","previousContextId":"7e000000-0000-4000-8000-0000000000c4","status":"succeeded","errorMessage":"","contextText":"{\"overview\":\"plain ASCII\"}"}$vec$::jsonb,
  'lcs1|309100bd5f2d1d9bf1fd8cd49ef94d660110d926298088139a35b430ef0f1094|16362f566387b3cf5a6e92fb0a986c76ca20eb3a0c12cbdfbd0b29501e0c18df|3388c63c9e0f875ba5eb7a48e97bf06708a11d181670a61b783f0d82e1ff3456|686aecb2efea81282d38897f361ad32171228f271bce20ff2215976cc217ef26|1972180d5394dce47f60186d276bea1f7950252b5421656955b722aaa0cef2fa|eb4c917bfc2da41c8acc930a16b4de4bf5f312f09118599ef1ab4c3b11ef7bea|2c061b3f2bba2debd721076eb80bb47f9f4606d7f84451c78547e08e52fe792a|7d3194f79e645c42e4396dda38be04766810ec6a00d00aced3ffc2a0a1f1a9ef|4722d39376c78059d2d88a9b49cc8cf57dfdfc35a8c12e40cb28bab82b5e975f|9bf6414254c84c8135c3a65123823420fe14d4d1b2e32846bd36e01976d8847f|6b86b273ff34fce19d6b804eff5a3f5747ada4eaa22f1d49c01e52ddb7875b4b|4898908ddc8b79fd951f07e71edbae01bf472ea68d8f924240997489c777f383|2c624232cdd221771294dfbb310aca000a0df6ac8b66b696d90ef06fdefb64a3|ff704d99e68181bedf113f90cd99b3c46eb83fa40b8b7dc305848dfa824c0002|5dceaeceb6d8a49d3665594710ace68dfbc1800e2d663d7febb302b4dbee3d27|e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855|37203419c4315818133b47b7e6174f594eb009d0fac56560e962761494bc89d4',
  'e4e44805c02ef9c75d07138d9e596fab0c6a35662f8f520f496ee015fc6ee344'
);
insert into shared_vectors(label, fields, expected_canonical, expected_signature) values (
  'arabic',
  $vec${"requestId":"3f2504e0-4f89-41d3-9a0c-0305e82c3301","issuedAtEpoch":"1763337600","expiresAtEpoch":"1763337900","teacherId":"7e000000-0000-4000-8000-000000000001","lessonId":"7e000000-0000-4000-8000-000000000021","agentRunId":"9e000000-0000-4000-8000-000000000042","provider":"openai","model":"gpt-test-2026","promptVersion":"lesson-context.openai.v1","schemaVersion":"1","sourceHash":"lcs1_0123abcd","expectedVersion":"8","previousContextId":"7e000000-0000-4000-8000-0000000000c4","status":"succeeded","errorMessage":"","contextText":"{\"overview\":\"مرحبا بالعالم\"}"}$vec$::jsonb,
  'lcs1|309100bd5f2d1d9bf1fd8cd49ef94d660110d926298088139a35b430ef0f1094|16362f566387b3cf5a6e92fb0a986c76ca20eb3a0c12cbdfbd0b29501e0c18df|3388c63c9e0f875ba5eb7a48e97bf06708a11d181670a61b783f0d82e1ff3456|686aecb2efea81282d38897f361ad32171228f271bce20ff2215976cc217ef26|1972180d5394dce47f60186d276bea1f7950252b5421656955b722aaa0cef2fa|eb4c917bfc2da41c8acc930a16b4de4bf5f312f09118599ef1ab4c3b11ef7bea|2c061b3f2bba2debd721076eb80bb47f9f4606d7f84451c78547e08e52fe792a|7d3194f79e645c42e4396dda38be04766810ec6a00d00aced3ffc2a0a1f1a9ef|4722d39376c78059d2d88a9b49cc8cf57dfdfc35a8c12e40cb28bab82b5e975f|9bf6414254c84c8135c3a65123823420fe14d4d1b2e32846bd36e01976d8847f|6b86b273ff34fce19d6b804eff5a3f5747ada4eaa22f1d49c01e52ddb7875b4b|4898908ddc8b79fd951f07e71edbae01bf472ea68d8f924240997489c777f383|2c624232cdd221771294dfbb310aca000a0df6ac8b66b696d90ef06fdefb64a3|ff704d99e68181bedf113f90cd99b3c46eb83fa40b8b7dc305848dfa824c0002|5dceaeceb6d8a49d3665594710ace68dfbc1800e2d663d7febb302b4dbee3d27|e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855|932e759094c377404edb958e697aa3861a9e334f974ec3fabd3a7055b20a42fc',
  '26ca553bbd38f6150c81479b37773bcab8c05654fb072830671a98365b921be6'
);
insert into shared_vectors(label, fields, expected_canonical, expected_signature) values (
  'emoji_zwj',
  $vec${"requestId":"3f2504e0-4f89-41d3-9a0c-0305e82c3301","issuedAtEpoch":"1763337600","expiresAtEpoch":"1763337900","teacherId":"7e000000-0000-4000-8000-000000000001","lessonId":"7e000000-0000-4000-8000-000000000021","agentRunId":"9e000000-0000-4000-8000-000000000042","provider":"openai","model":"gpt-test-2026","promptVersion":"lesson-context.openai.v1","schemaVersion":"1","sourceHash":"lcs1_0123abcd","expectedVersion":"8","previousContextId":"7e000000-0000-4000-8000-0000000000c4","status":"succeeded","errorMessage":"","contextText":"{\"overview\":\"👩🏽‍🏫\"}"}$vec$::jsonb,
  'lcs1|309100bd5f2d1d9bf1fd8cd49ef94d660110d926298088139a35b430ef0f1094|16362f566387b3cf5a6e92fb0a986c76ca20eb3a0c12cbdfbd0b29501e0c18df|3388c63c9e0f875ba5eb7a48e97bf06708a11d181670a61b783f0d82e1ff3456|686aecb2efea81282d38897f361ad32171228f271bce20ff2215976cc217ef26|1972180d5394dce47f60186d276bea1f7950252b5421656955b722aaa0cef2fa|eb4c917bfc2da41c8acc930a16b4de4bf5f312f09118599ef1ab4c3b11ef7bea|2c061b3f2bba2debd721076eb80bb47f9f4606d7f84451c78547e08e52fe792a|7d3194f79e645c42e4396dda38be04766810ec6a00d00aced3ffc2a0a1f1a9ef|4722d39376c78059d2d88a9b49cc8cf57dfdfc35a8c12e40cb28bab82b5e975f|9bf6414254c84c8135c3a65123823420fe14d4d1b2e32846bd36e01976d8847f|6b86b273ff34fce19d6b804eff5a3f5747ada4eaa22f1d49c01e52ddb7875b4b|4898908ddc8b79fd951f07e71edbae01bf472ea68d8f924240997489c777f383|2c624232cdd221771294dfbb310aca000a0df6ac8b66b696d90ef06fdefb64a3|ff704d99e68181bedf113f90cd99b3c46eb83fa40b8b7dc305848dfa824c0002|5dceaeceb6d8a49d3665594710ace68dfbc1800e2d663d7febb302b4dbee3d27|e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855|651b15d4cf228d8bbad64748dbe3636b9d11d1325165d2008d8e67db91aa82cb',
  'c251b49f210b5e04ed113cc5c466fbfcac0aa03b6e949e366ba401f8fcf68a53'
);
insert into shared_vectors(label, fields, expected_canonical, expected_signature) values (
  'mixed_unicode',
  $vec${"requestId":"3f2504e0-4f89-41d3-9a0c-0305e82c3301","issuedAtEpoch":"1763337600","expiresAtEpoch":"1763337900","teacherId":"7e000000-0000-4000-8000-000000000001","lessonId":"7e000000-0000-4000-8000-000000000021","agentRunId":"9e000000-0000-4000-8000-000000000042","provider":"openai","model":"gpt-test-2026","promptVersion":"lesson-context.openai.v1","schemaVersion":"1","sourceHash":"lcs1_0123abcd","expectedVersion":"8","previousContextId":"7e000000-0000-4000-8000-0000000000c4","status":"succeeded","errorMessage":"","contextText":"{\"overview\":\"naïve café — 你好 — مرحبا\"}"}$vec$::jsonb,
  'lcs1|309100bd5f2d1d9bf1fd8cd49ef94d660110d926298088139a35b430ef0f1094|16362f566387b3cf5a6e92fb0a986c76ca20eb3a0c12cbdfbd0b29501e0c18df|3388c63c9e0f875ba5eb7a48e97bf06708a11d181670a61b783f0d82e1ff3456|686aecb2efea81282d38897f361ad32171228f271bce20ff2215976cc217ef26|1972180d5394dce47f60186d276bea1f7950252b5421656955b722aaa0cef2fa|eb4c917bfc2da41c8acc930a16b4de4bf5f312f09118599ef1ab4c3b11ef7bea|2c061b3f2bba2debd721076eb80bb47f9f4606d7f84451c78547e08e52fe792a|7d3194f79e645c42e4396dda38be04766810ec6a00d00aced3ffc2a0a1f1a9ef|4722d39376c78059d2d88a9b49cc8cf57dfdfc35a8c12e40cb28bab82b5e975f|9bf6414254c84c8135c3a65123823420fe14d4d1b2e32846bd36e01976d8847f|6b86b273ff34fce19d6b804eff5a3f5747ada4eaa22f1d49c01e52ddb7875b4b|4898908ddc8b79fd951f07e71edbae01bf472ea68d8f924240997489c777f383|2c624232cdd221771294dfbb310aca000a0df6ac8b66b696d90ef06fdefb64a3|ff704d99e68181bedf113f90cd99b3c46eb83fa40b8b7dc305848dfa824c0002|5dceaeceb6d8a49d3665594710ace68dfbc1800e2d663d7febb302b4dbee3d27|e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855|2a7a178422db6c45565e11a12a35f04e80aef24c52ebbfac5b167bd147674fd8',
  '456d768fc0744a5a52d2c25cd03c0e5318a5358fe19e2b222432ae4670461622'
);
insert into shared_vectors(label, fields, expected_canonical, expected_signature) values (
  'nfc',
  $vec${"requestId":"3f2504e0-4f89-41d3-9a0c-0305e82c3301","issuedAtEpoch":"1763337600","expiresAtEpoch":"1763337900","teacherId":"7e000000-0000-4000-8000-000000000001","lessonId":"7e000000-0000-4000-8000-000000000021","agentRunId":"9e000000-0000-4000-8000-000000000042","provider":"openai","model":"gpt-test-2026","promptVersion":"lesson-context.openai.v1","schemaVersion":"1","sourceHash":"lcs1_0123abcd","expectedVersion":"8","previousContextId":"7e000000-0000-4000-8000-0000000000c4","status":"succeeded","errorMessage":"","contextText":"{\"overview\":\"é\"}"}$vec$::jsonb,
  'lcs1|309100bd5f2d1d9bf1fd8cd49ef94d660110d926298088139a35b430ef0f1094|16362f566387b3cf5a6e92fb0a986c76ca20eb3a0c12cbdfbd0b29501e0c18df|3388c63c9e0f875ba5eb7a48e97bf06708a11d181670a61b783f0d82e1ff3456|686aecb2efea81282d38897f361ad32171228f271bce20ff2215976cc217ef26|1972180d5394dce47f60186d276bea1f7950252b5421656955b722aaa0cef2fa|eb4c917bfc2da41c8acc930a16b4de4bf5f312f09118599ef1ab4c3b11ef7bea|2c061b3f2bba2debd721076eb80bb47f9f4606d7f84451c78547e08e52fe792a|7d3194f79e645c42e4396dda38be04766810ec6a00d00aced3ffc2a0a1f1a9ef|4722d39376c78059d2d88a9b49cc8cf57dfdfc35a8c12e40cb28bab82b5e975f|9bf6414254c84c8135c3a65123823420fe14d4d1b2e32846bd36e01976d8847f|6b86b273ff34fce19d6b804eff5a3f5747ada4eaa22f1d49c01e52ddb7875b4b|4898908ddc8b79fd951f07e71edbae01bf472ea68d8f924240997489c777f383|2c624232cdd221771294dfbb310aca000a0df6ac8b66b696d90ef06fdefb64a3|ff704d99e68181bedf113f90cd99b3c46eb83fa40b8b7dc305848dfa824c0002|5dceaeceb6d8a49d3665594710ace68dfbc1800e2d663d7febb302b4dbee3d27|e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855|55022db2b59cb9d1eb2076aa7410c3e4fbf7ca0cf34abc086317f133efe6e029',
  '1b6aa7cffbe8091fff8d8bdcefd68e64e8436bc790a895626721fee8d51a44c1'
);
insert into shared_vectors(label, fields, expected_canonical, expected_signature) values (
  'nfd',
  $vec${"requestId":"3f2504e0-4f89-41d3-9a0c-0305e82c3301","issuedAtEpoch":"1763337600","expiresAtEpoch":"1763337900","teacherId":"7e000000-0000-4000-8000-000000000001","lessonId":"7e000000-0000-4000-8000-000000000021","agentRunId":"9e000000-0000-4000-8000-000000000042","provider":"openai","model":"gpt-test-2026","promptVersion":"lesson-context.openai.v1","schemaVersion":"1","sourceHash":"lcs1_0123abcd","expectedVersion":"8","previousContextId":"7e000000-0000-4000-8000-0000000000c4","status":"succeeded","errorMessage":"","contextText":"{\"overview\":\"é\"}"}$vec$::jsonb,
  'lcs1|309100bd5f2d1d9bf1fd8cd49ef94d660110d926298088139a35b430ef0f1094|16362f566387b3cf5a6e92fb0a986c76ca20eb3a0c12cbdfbd0b29501e0c18df|3388c63c9e0f875ba5eb7a48e97bf06708a11d181670a61b783f0d82e1ff3456|686aecb2efea81282d38897f361ad32171228f271bce20ff2215976cc217ef26|1972180d5394dce47f60186d276bea1f7950252b5421656955b722aaa0cef2fa|eb4c917bfc2da41c8acc930a16b4de4bf5f312f09118599ef1ab4c3b11ef7bea|2c061b3f2bba2debd721076eb80bb47f9f4606d7f84451c78547e08e52fe792a|7d3194f79e645c42e4396dda38be04766810ec6a00d00aced3ffc2a0a1f1a9ef|4722d39376c78059d2d88a9b49cc8cf57dfdfc35a8c12e40cb28bab82b5e975f|9bf6414254c84c8135c3a65123823420fe14d4d1b2e32846bd36e01976d8847f|6b86b273ff34fce19d6b804eff5a3f5747ada4eaa22f1d49c01e52ddb7875b4b|4898908ddc8b79fd951f07e71edbae01bf472ea68d8f924240997489c777f383|2c624232cdd221771294dfbb310aca000a0df6ac8b66b696d90ef06fdefb64a3|ff704d99e68181bedf113f90cd99b3c46eb83fa40b8b7dc305848dfa824c0002|5dceaeceb6d8a49d3665594710ace68dfbc1800e2d663d7febb302b4dbee3d27|e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855|3e483d16d5dd7597365e51f87e35bdfeb73a1a746c1fcd34b2317d89986c165d',
  '000375767dee6686cd756690b47b1968ec6c0719f8c7c90059603e6a53d99c35'
);
insert into shared_vectors(label, fields, expected_canonical, expected_signature) values (
  'null_empty',
  $vec${"requestId":"3f2504e0-4f89-41d3-9a0c-0305e82c3301","issuedAtEpoch":"1763337600","expiresAtEpoch":"1763337900","teacherId":"7e000000-0000-4000-8000-000000000001","lessonId":"7e000000-0000-4000-8000-000000000021","agentRunId":"9e000000-0000-4000-8000-000000000042","provider":"openai","model":"gpt-test-2026","promptVersion":"lesson-context.openai.v1","schemaVersion":"1","sourceHash":"lcs1_0123abcd","expectedVersion":"8","previousContextId":null,"status":"succeeded","errorMessage":null,"contextText":""}$vec$::jsonb,
  'lcs1|309100bd5f2d1d9bf1fd8cd49ef94d660110d926298088139a35b430ef0f1094|16362f566387b3cf5a6e92fb0a986c76ca20eb3a0c12cbdfbd0b29501e0c18df|3388c63c9e0f875ba5eb7a48e97bf06708a11d181670a61b783f0d82e1ff3456|686aecb2efea81282d38897f361ad32171228f271bce20ff2215976cc217ef26|1972180d5394dce47f60186d276bea1f7950252b5421656955b722aaa0cef2fa|eb4c917bfc2da41c8acc930a16b4de4bf5f312f09118599ef1ab4c3b11ef7bea|2c061b3f2bba2debd721076eb80bb47f9f4606d7f84451c78547e08e52fe792a|7d3194f79e645c42e4396dda38be04766810ec6a00d00aced3ffc2a0a1f1a9ef|4722d39376c78059d2d88a9b49cc8cf57dfdfc35a8c12e40cb28bab82b5e975f|9bf6414254c84c8135c3a65123823420fe14d4d1b2e32846bd36e01976d8847f|6b86b273ff34fce19d6b804eff5a3f5747ada4eaa22f1d49c01e52ddb7875b4b|4898908ddc8b79fd951f07e71edbae01bf472ea68d8f924240997489c777f383|2c624232cdd221771294dfbb310aca000a0df6ac8b66b696d90ef06fdefb64a3|e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855|5dceaeceb6d8a49d3665594710ace68dfbc1800e2d663d7febb302b4dbee3d27|e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855|e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
  'b223fb9bda8b3e55dfe1d5970a65bffb2aaf33a99f2082a636a551bf508ebb1a'
);
insert into shared_vectors(label, fields, expected_canonical, expected_signature) values (
  'whitespace',
  $vec${"requestId":"3f2504e0-4f89-41d3-9a0c-0305e82c3301","issuedAtEpoch":"1763337600","expiresAtEpoch":"1763337900","teacherId":"7e000000-0000-4000-8000-000000000001","lessonId":"7e000000-0000-4000-8000-000000000021","agentRunId":"9e000000-0000-4000-8000-000000000042","provider":"openai","model":"gpt-test-2026","promptVersion":"lesson-context.openai.v1","schemaVersion":"1","sourceHash":"lcs1_0123abcd","expectedVersion":"8","previousContextId":"7e000000-0000-4000-8000-0000000000c4","status":"succeeded","errorMessage":"  ","contextText":"line one\n\tline two\r\n"}$vec$::jsonb,
  'lcs1|309100bd5f2d1d9bf1fd8cd49ef94d660110d926298088139a35b430ef0f1094|16362f566387b3cf5a6e92fb0a986c76ca20eb3a0c12cbdfbd0b29501e0c18df|3388c63c9e0f875ba5eb7a48e97bf06708a11d181670a61b783f0d82e1ff3456|686aecb2efea81282d38897f361ad32171228f271bce20ff2215976cc217ef26|1972180d5394dce47f60186d276bea1f7950252b5421656955b722aaa0cef2fa|eb4c917bfc2da41c8acc930a16b4de4bf5f312f09118599ef1ab4c3b11ef7bea|2c061b3f2bba2debd721076eb80bb47f9f4606d7f84451c78547e08e52fe792a|7d3194f79e645c42e4396dda38be04766810ec6a00d00aced3ffc2a0a1f1a9ef|4722d39376c78059d2d88a9b49cc8cf57dfdfc35a8c12e40cb28bab82b5e975f|9bf6414254c84c8135c3a65123823420fe14d4d1b2e32846bd36e01976d8847f|6b86b273ff34fce19d6b804eff5a3f5747ada4eaa22f1d49c01e52ddb7875b4b|4898908ddc8b79fd951f07e71edbae01bf472ea68d8f924240997489c777f383|2c624232cdd221771294dfbb310aca000a0df6ac8b66b696d90ef06fdefb64a3|ff704d99e68181bedf113f90cd99b3c46eb83fa40b8b7dc305848dfa824c0002|5dceaeceb6d8a49d3665594710ace68dfbc1800e2d663d7febb302b4dbee3d27|6c179f21e6f62b629055d8ab40f454ed02e48b68563913473b857d3638e23b28|a7a0d9321e5a13bedcfc236214fb49b431d8300266082266a732519c9e46eb36',
  '500a5deb7caedc128e26addece9b1f80e886a0333f326fbee3220ff48ada1e8f'
);

DO $$
DECLARE
  r record;
  v_canonical text;
  v_actual_signature text;
  v_secret text;
BEGIN
  select convert_from(decode('7878787878787878787878787878787878787878787878787878787878787878', 'hex'), 'UTF8') into v_secret;
  FOR r IN SELECT * FROM shared_vectors ORDER BY label LOOP
    v_canonical :=
      'lcs1|' ||
      encode(extensions.digest('lcs1', 'sha256'), 'hex') || '|' ||
      encode(extensions.digest(coalesce(r.fields->>'requestId', ''), 'sha256'), 'hex') || '|' ||
      encode(extensions.digest(coalesce(r.fields->>'issuedAtEpoch', ''), 'sha256'), 'hex') || '|' ||
      encode(extensions.digest(coalesce(r.fields->>'expiresAtEpoch', ''), 'sha256'), 'hex') || '|' ||
      encode(extensions.digest(coalesce(r.fields->>'teacherId', ''), 'sha256'), 'hex') || '|' ||
      encode(extensions.digest(coalesce(r.fields->>'lessonId', ''), 'sha256'), 'hex') || '|' ||
      encode(extensions.digest(coalesce(r.fields->>'agentRunId', ''), 'sha256'), 'hex') || '|' ||
      encode(extensions.digest(coalesce(r.fields->>'provider', ''), 'sha256'), 'hex') || '|' ||
      encode(extensions.digest(coalesce(r.fields->>'model', ''), 'sha256'), 'hex') || '|' ||
      encode(extensions.digest(coalesce(r.fields->>'promptVersion', ''), 'sha256'), 'hex') || '|' ||
      encode(extensions.digest(coalesce(r.fields->>'schemaVersion', ''), 'sha256'), 'hex') || '|' ||
      encode(extensions.digest(coalesce(r.fields->>'sourceHash', ''), 'sha256'), 'hex') || '|' ||
      encode(extensions.digest(coalesce(r.fields->>'expectedVersion', ''), 'sha256'), 'hex') || '|' ||
      encode(extensions.digest(coalesce(r.fields->>'previousContextId', ''), 'sha256'), 'hex') || '|' ||
      encode(extensions.digest(coalesce(r.fields->>'status', ''), 'sha256'), 'hex') || '|' ||
      encode(extensions.digest(coalesce(r.fields->>'errorMessage', ''), 'sha256'), 'hex') || '|' ||
      encode(extensions.digest(coalesce(r.fields->>'contextText', ''), 'sha256'), 'hex');
    IF v_canonical IS DISTINCT FROM r.expected_canonical THEN
      RAISE EXCEPTION 'shared vector % canonical mismatch', r.label;
    END IF;
    IF (length(v_canonical) <> 1109) OR (array_length(string_to_array(v_canonical, '|'), 1) <> 18) THEN
      RAISE EXCEPTION 'shared vector % canonical shape mismatch', r.label;
    END IF;
    v_actual_signature := encode(extensions.hmac(v_canonical, v_secret, 'sha256'), 'hex');
    IF v_actual_signature IS DISTINCT FROM r.expected_signature THEN
      RAISE EXCEPTION 'shared vector % signature mismatch', r.label;
    END IF;
    IF v_actual_signature !~ '^[0-9a-f]{64}$' THEN
      RAISE EXCEPTION 'shared vector % signature is not lowercase 64-char hex', r.label;
    END IF;
    RAISE NOTICE 'SHARED_VECTOR|%|PASS', r.label;
  END LOOP;
END $$;

DO $$
DECLARE def text;
BEGIN
  IF octet_length('x') <> 1 OR octet_length(repeat('x', 32)) <> 32 THEN
    RAISE EXCEPTION 'unexpected octet_length behavior';
  END IF;
  def := pg_get_functiondef(
    'public.record_lesson_context_signed(uuid,bigint,bigint,uuid,uuid,uuid,text,text,text,text,text,integer,uuid,text,text,text,text)'::regprocedure
  );
  IF position('octet_length(v_secret) < 32' in def) = 0 THEN
    RAISE EXCEPTION 'migration 020 secret minimum missing';
  END IF;
  IF position($q$length(coalesce(p_context_text, '')) > 200000$q$ in def) = 0 THEN
    RAISE EXCEPTION 'migration 020 context limit missing';
  END IF;
  IF length(repeat('x', 200000)) <> 200000 OR length(repeat('あ', 200000)) <> 200000 THEN
    RAISE EXCEPTION 'unexpected measured context boundary';
  END IF;
  RAISE NOTICE 'HMAC_VECTOR|sql_contract|PASS';
END $$;

rollback;