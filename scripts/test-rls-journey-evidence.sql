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
  '{"display_name":"Evidence Test A"}'::jsonb,
  now(), now()
),
(
  :'user_b', 'authenticated', 'authenticated',
  :'user_b' || '@rls-test.invalid', now(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  '{"display_name":"Evidence Test B"}'::jsonb,
  now(), now()
);

-- Create one journey per user.
INSERT INTO public.journey_sessions (
  user_id, origin_station_id, destination_station_id, status
)
VALUES
  (:'user_a', 'EVIDENCE_ORIGIN_A', 'EVIDENCE_DEST_A', 'PLANNED'),
  (:'user_b', 'EVIDENCE_ORIGIN_B', 'EVIDENCE_DEST_B', 'PLANNED');

-- Create three reports: public, hidden, and expired.
INSERT INTO public.community_reports (
  user_id, report_type, note, submitted_at, expires_at,
  moderation_status, source_label, evidence_type, verification_status
)
VALUES
(
  :'user_b', 'TRAIN_CROWD', 'Evidence public report',
  now(), now() + interval '1 hour',
  'VISIBLE', 'COMMUNITY', 'USER_DECLARATION', 'UNVERIFIED'
),
(
  :'user_b', 'TRAIN_CROWD', 'Evidence hidden report',
  now(), now() + interval '1 hour',
  'HIDDEN', 'COMMUNITY', 'USER_DECLARATION', 'UNVERIFIED'
),
(
  :'user_b', 'TRAIN_CROWD', 'Evidence expired report',
  now() - interval '2 hours', now() - interval '1 hour',
  'VISIBLE', 'COMMUNITY', 'USER_DECLARATION', 'UNVERIFIED'
);

SELECT id AS public_report
FROM public.community_reports
WHERE note = 'Evidence public report'
\gset

SELECT id AS hidden_report
FROM public.community_reports
WHERE note = 'Evidence hidden report'
\gset

SELECT id AS expired_report
FROM public.community_reports
WHERE note = 'Evidence expired report'
\gset

SELECT id AS journey_a
FROM public.journey_sessions
WHERE origin_station_id = 'EVIDENCE_ORIGIN_A'
\gset

SELECT id AS journey_b
FROM public.journey_sessions
WHERE origin_station_id = 'EVIDENCE_ORIGIN_B'
\gset

-- Authenticate as User A.
SELECT set_config('request.jwt.claim.sub', :'user_a', true);
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', :'user_a', 'role', 'authenticated')::text,
  true
);

SELECT set_config('rls_test.journey_b', :'journey_b', true);
SELECT set_config('rls_test.public_report', :'public_report', true);
SELECT set_config('rls_test.hidden_report', :'hidden_report', true);
SELECT set_config('rls_test.expired_report', :'expired_report', true);

SET LOCAL ROLE authenticated;

DO $$
DECLARE
  visible_count integer;
BEGIN
  -- A can submit an observation for own journey.
  INSERT INTO public.journey_station_observations (
    journey_session_id, user_id, station_id,
    observation_type, observed_at
  )
  VALUES (
    (SELECT id FROM public.journey_sessions
     WHERE origin_station_id = 'EVIDENCE_ORIGIN_A'),
    auth.uid(),
    'EVIDENCE_STATION_A',
    'CURRENT_STATION_DECLARATION',
    now()
  );

  RAISE NOTICE 'PASS: observation on own journey accepted';

  -- A cannot submit an observation for B's journey.
  BEGIN
    INSERT INTO public.journey_station_observations (
      journey_session_id, user_id, station_id,
      observation_type, observed_at
    )
    VALUES (
      current_setting('rls_test.journey_b')::uuid,
      auth.uid(),
      'EVIDENCE_STATION_B',
      'CURRENT_STATION_DECLARATION',
      now()
    );

    RAISE EXCEPTION 'FAIL: cross-user journey observation accepted';
  EXCEPTION
    WHEN insufficient_privilege THEN
      RAISE NOTICE 'PASS: cross-user journey observation denied';
  END;

  -- A can confirm a visible, unexpired report by another user.
  INSERT INTO public.report_confirmations (
    report_id, user_id, vote
  )
  VALUES (
    current_setting('rls_test.public_report')::uuid,
    auth.uid(),
    'CONFIRM'
  );

  RAISE NOTICE 'PASS: visible report confirmation accepted';

  -- A cannot confirm a hidden report.
  BEGIN
    INSERT INTO public.report_confirmations (
      report_id, user_id, vote
    )
    VALUES (
      current_setting('rls_test.hidden_report')::uuid,
      auth.uid(),
      'CONFIRM'
    );

    RAISE EXCEPTION 'FAIL: hidden report confirmation accepted';
  EXCEPTION
    WHEN insufficient_privilege THEN
      RAISE NOTICE 'PASS: hidden report confirmation denied';
  END;

  -- A cannot confirm an expired report.
  BEGIN
    INSERT INTO public.report_confirmations (
      report_id, user_id, vote
    )
    VALUES (
      current_setting('rls_test.expired_report')::uuid,
      auth.uid(),
      'CONFIRM'
    );

    RAISE EXCEPTION 'FAIL: expired report confirmation accepted';
  EXCEPTION
    WHEN insufficient_privilege THEN
      RAISE NOTICE 'PASS: expired report confirmation denied';
  END;

  SELECT count(*) INTO visible_count
  FROM public.report_confirmations
  WHERE user_id = auth.uid();

  IF visible_count <> 1 THEN
    RAISE EXCEPTION 'FAIL: expected one own confirmation, found %', visible_count;
  END IF;

  RAISE NOTICE 'PASS: confirmation visibility is restricted to its author';
END;
$$;

RESET ROLE;

ROLLBACK;
