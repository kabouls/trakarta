\set ON_ERROR_STOP on

BEGIN;

SELECT gen_random_uuid() AS user_a \gset
SELECT gen_random_uuid() AS user_b \gset

-- Create Auth users; trigger creates public.users.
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
  '{"display_name":"RLS Test A"}'::jsonb,
  now(), now()
),
(
  :'user_b', 'authenticated', 'authenticated',
  :'user_b' || '@rls-test.invalid', now(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  '{"display_name":"RLS Test B"}'::jsonb,
  now(), now()
);

-- One open journey per user.
INSERT INTO public.journey_sessions (
  user_id, origin_station_id, destination_station_id, status
)
VALUES
  (:'user_a', 'RLS_ORIGIN_A', 'RLS_DEST_A', 'PLANNED'),
  (:'user_b', 'RLS_ORIGIN_B', 'RLS_DEST_B', 'PLANNED');

-- Authenticate as User A.
SELECT set_config('request.jwt.claim.sub', :'user_a', true);
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', :'user_a', 'role', 'authenticated')::text,
  true
);

SET LOCAL ROLE authenticated;

DO $$
DECLARE
  visible_count integer;
  affected_count integer;
  boarding_time timestamptz;
  arrival_time timestamptz;
BEGIN
  SELECT count(*) INTO visible_count FROM public.users;
  IF visible_count <> 1 THEN
    RAISE EXCEPTION 'FAIL: User A sees % profiles, expected 1', visible_count;
  END IF;

  SELECT count(*) INTO visible_count FROM public.journey_sessions;
  IF visible_count <> 1 THEN
    RAISE EXCEPTION 'FAIL: User A sees % journeys, expected 1', visible_count;
  END IF;

  -- User A must not update User B's journey.
  UPDATE public.journey_sessions
  SET status = 'CANCELLED'
  WHERE origin_station_id = 'RLS_ORIGIN_B';

  GET DIAGNOSTICS affected_count = ROW_COUNT;
  IF affected_count <> 0 THEN
    RAISE EXCEPTION 'FAIL: User A modified User B journey';
  END IF;

  RAISE NOTICE 'PASS: User A cannot modify User B journey';

  -- User A may update own display name.
  UPDATE public.users
  SET display_name = 'RLS Test A Updated'
  WHERE id = auth.uid();

  GET DIAGNOSTICS affected_count = ROW_COUNT;
  IF affected_count <> 1 THEN
    RAISE EXCEPTION 'FAIL: User A could not update own display name';
  END IF;

  RAISE NOTICE 'PASS: User A can update own display name';

  -- Protected reputation column must not be writable.
  BEGIN
    UPDATE public.users
    SET reputation_score = 999
    WHERE id = auth.uid();

    RAISE EXCEPTION 'FAIL: reputation_score update unexpectedly succeeded';
  EXCEPTION
    WHEN insufficient_privilege THEN
      RAISE NOTICE 'PASS: reputation_score update denied';
  END;

  -- Invalid: PLANNED -> ONBOARD.
  BEGIN
    UPDATE public.journey_sessions
    SET status = 'ONBOARD'
    WHERE origin_station_id = 'RLS_ORIGIN_A';

    RAISE EXCEPTION 'FAIL: PLANNED -> ONBOARD unexpectedly succeeded';
  EXCEPTION
    WHEN raise_exception THEN
      IF SQLERRM = 'FAIL: PLANNED -> ONBOARD unexpectedly succeeded' THEN
        RAISE;
      END IF;
      RAISE NOTICE 'PASS: invalid PLANNED -> ONBOARD transition denied';
  END;

  -- Valid: PLANNED -> WAITING_TO_BOARD.
  UPDATE public.journey_sessions
  SET status = 'WAITING_TO_BOARD'
  WHERE origin_station_id = 'RLS_ORIGIN_A';

  GET DIAGNOSTICS affected_count = ROW_COUNT;
  IF affected_count <> 1 THEN
    RAISE EXCEPTION 'FAIL: PLANNED -> WAITING_TO_BOARD denied';
  END IF;

  RAISE NOTICE 'PASS: PLANNED -> WAITING_TO_BOARD';

  -- Valid: WAITING_TO_BOARD -> ONBOARD.
  UPDATE public.journey_sessions
  SET status = 'ONBOARD'
  WHERE origin_station_id = 'RLS_ORIGIN_A';

  SELECT boarding_confirmed_at INTO boarding_time
  FROM public.journey_sessions
  WHERE origin_station_id = 'RLS_ORIGIN_A';

  IF boarding_time IS NULL THEN
    RAISE EXCEPTION 'FAIL: boarding timestamp was not generated';
  END IF;

  RAISE NOTICE 'PASS: WAITING_TO_BOARD -> ONBOARD; timestamp generated';

  -- Valid: ONBOARD -> ARRIVED.
  UPDATE public.journey_sessions
  SET status = 'ARRIVED'
  WHERE origin_station_id = 'RLS_ORIGIN_A';

  SELECT arrived_at INTO arrival_time
  FROM public.journey_sessions
  WHERE origin_station_id = 'RLS_ORIGIN_A';

  IF arrival_time IS NULL OR arrival_time < boarding_time THEN
    RAISE EXCEPTION 'FAIL: arrival timestamp invalid';
  END IF;

  RAISE NOTICE 'PASS: ONBOARD -> ARRIVED; timestamp generated';
END;
$$;

RESET ROLE;

-- Authenticate as User B.
SELECT set_config('request.jwt.claim.sub', :'user_b', true);
SELECT set_config(
  'request.jwt.claims',
  json_build_object('sub', :'user_b', 'role', 'authenticated')::text,
  true
);

SET LOCAL ROLE authenticated;

DO $$
DECLARE
  visible_count integer;
BEGIN
  SELECT count(*) INTO visible_count FROM public.users;
  IF visible_count <> 1 THEN
    RAISE EXCEPTION 'FAIL: User B sees % profiles, expected 1', visible_count;
  END IF;

  SELECT count(*) INTO visible_count FROM public.journey_sessions;
  IF visible_count <> 1 THEN
    RAISE EXCEPTION 'FAIL: User B sees % journeys, expected 1', visible_count;
  END IF;

  RAISE NOTICE 'PASS: User B profile and journey isolation';
END;
$$;

RESET ROLE;

ROLLBACK;
