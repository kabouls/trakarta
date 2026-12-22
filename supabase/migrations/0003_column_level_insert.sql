BEGIN;

-- Remove table-wide INSERT permissions.
REVOKE INSERT ON TABLE
  public.community_reports,
  public.journey_sessions,
  public.journey_station_observations,
  public.report_confirmations
FROM authenticated;

-- Community reports: user-submitted content only.
-- Moderation, verification, provenance labels and server timestamps
-- retain their database defaults.
GRANT INSERT (
  user_id,
  report_type,
  crowd_level,
  seat_availability,
  station_id,
  train_instance_id,
  segment_id,
  carriage_index,
  journey_id,
  note,
  source_reference,
  observed_at,
  idempotency_key,
  expires_at
)
ON TABLE public.community_reports
TO authenticated;

-- Journey creation: client supplies route and initial state.
-- IDs and timestamps are database-generated.
GRANT INSERT (
  user_id,
  origin_station_id,
  destination_station_id,
  feed_version_id,
  selected_trip_id,
  service_date,
  status
)
ON TABLE public.journey_sessions
TO authenticated;

-- Observation input: server-generated matching fields are excluded.
ALTER TABLE public.journey_station_observations
  ALTER COLUMN evidence_label SET DEFAULT 'UNCONFIRMED';

GRANT INSERT (
  journey_session_id,
  user_id,
  station_id,
  observation_type,
  observed_at,
  selected_trip_id,
  client_timezone,
  metadata
)
ON TABLE public.journey_station_observations
TO authenticated;

-- A confirmation contains only the report, user and vote.
GRANT INSERT (
  report_id,
  user_id,
  vote
)
ON TABLE public.report_confirmations
TO authenticated;

COMMIT;
