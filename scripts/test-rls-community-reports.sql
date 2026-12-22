\set ON_ERROR_STOP on

BEGIN;

SELECT gen_random_uuid() AS user_a \gset
SELECT gen_random_uuid() AS user_b \gset

INSERT INTO auth.users (
  id, aud, role, email, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at
)
VALUES
(
  :'user_a', 'authenticated', 'authenticated',
  :'user_a' || '@rls-test.invalid', now(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  '{"display_name":"Report Test A"}'::jsonb,
  now(), now()
),
(
  :'user_b', 'authenticated', 'authenticated',
  :'user_b' || '@rls-test.invalid', now(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  '{"display_name":"Report Test B"}'::jsonb,
  now(), now()
);

-- Create one public report and one expired report as database owner.
INSERT INTO public.community_reports (
  user_id, report_type, note, submitted_at, expires_at,
  moderation_status, source_label, evidence_type, verification_status
)
VALUES
(
  :'user_a', 'TRAIN_CROWD', 'RLS visible test',
  now(), now() + interval '1 hour',
  'VISIBLE', 'COMMUNITY', 'USER_DECLARATION', 'UNVERIFIED'
),
(
  :'user_b', 'TRAIN_CROWD', 'RLS expired test',
  now() - interval '2 hours', now() - interval '1 hour',
  'VISIBLE', 'COMMUNITY', 'USER_DECLARATION', 'UNVERIFIED'
);

-- Test anonymous access.
SET LOCAL ROLE anon;

DO $$
DECLARE
  visible_count integer;
BEGIN
  SELECT count(id) INTO visible_count
  FROM public.community_reports
  WHERE submitted_at > now() - interval '1 minute'
    AND expires_at > now();

  IF visible_count <> 1 THEN
    RAISE EXCEPTION 'FAIL: anon sees % test reports, expected 1', visible_count;
  END IF;

  RAISE NOTICE 'PASS: anon sees visible, unexpired report only';

  BEGIN
    PERFORM * FROM public.users;

    RAISE EXCEPTION 'FAIL: anon unexpectedly read private users table';
  EXCEPTION
    WHEN insufficient_privilege THEN
      RAISE NOTICE 'PASS: anon cannot read users table';
  END;

  BEGIN
    PERFORM * FROM public.journey_sessions;

    RAISE EXCEPTION 'FAIL: anon unexpectedly read private journeys';
  EXCEPTION
    WHEN insufficient_privilege THEN
      RAISE NOTICE 'PASS: anon cannot read journey_sessions';
  END;

  BEGIN
    INSERT INTO public.community_reports (
      user_id, report_type, note, expires_at
    )
    VALUES (
      NULL, 'TRAIN_CROWD', 'Anonymous insert attempt',
      now() + interval '1 hour'
    );

    RAISE EXCEPTION 'FAIL: anon unexpectedly inserted a report';
  EXCEPTION
    WHEN insufficient_privilege THEN
      RAISE NOTICE 'PASS: anon cannot insert community reports';
  END;
END;
$$;

RESET ROLE;

-- Authenticate as User A.
SELECT set_config('request.jwt.claim.sub', :'user_a', true);
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', :'user_a', 'role', 'authenticated')::text,
  true
);

SELECT set_config('rls_test.user_b', :'user_b', true);

SET LOCAL ROLE authenticated;

DO $$
DECLARE
  affected_count integer;
  inserted_report_id uuid;
BEGIN
  -- User A may insert their own report.
  INSERT INTO public.community_reports (
    user_id, report_type, note, observed_at, expires_at
  )
  VALUES (
    auth.uid(), 'TRAIN_CROWD', 'RLS authenticated insert',
    now(), now() + interval '1 hour'
  )
  RETURNING id INTO inserted_report_id;

  RAISE NOTICE 'PASS: authenticated user can submit own report';

  -- User A must not submit a report under User B's identity.
  BEGIN
    INSERT INTO public.community_reports (
      user_id, report_type, note, expires_at
    )
    VALUES (
      current_setting('rls_test.user_b')::uuid,
      'TRAIN_CROWD', 'RLS spoof attempt',
      now() + interval '1 hour'
    );

    RAISE EXCEPTION 'FAIL: User A inserted report as User B';
  EXCEPTION
    WHEN insufficient_privilege THEN
      RAISE NOTICE 'PASS: user identity spoofing denied';
  END;

  -- Client must not set server-managed moderation fields.
  BEGIN
    INSERT INTO public.community_reports (
      user_id, report_type, note, expires_at, moderation_status
    )
    VALUES (
      auth.uid(), 'TRAIN_CROWD', 'RLS protected field attempt',
      now() + interval '1 hour', 'FLAGGED'
    );

    RAISE EXCEPTION 'FAIL: client set moderation_status';
  EXCEPTION
    WHEN insufficient_privilege THEN
      RAISE NOTICE 'PASS: moderation_status is not client-writable';
  END;

  SELECT count(id) INTO affected_count
  FROM public.community_reports
  WHERE id = inserted_report_id;

  IF affected_count <> 1 THEN
    RAISE EXCEPTION 'FAIL: own report not visible to its author';
  END IF;

  RAISE NOTICE 'PASS: author can read own report';
END;
$$;

RESET ROLE;

ROLLBACK;
