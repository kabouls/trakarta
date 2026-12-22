-- Trakarta security hardening
-- Preserve existing RLS policies; restrict SQL privileges separately.

BEGIN;

-- 1. Remove excessive table privileges.
REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public
FROM anon, authenticated;

-- Public reference and operational data.
GRANT SELECT ON TABLE
  public.agencies,
  public.car_units,
  public.data_observations,
  public.data_sources,
  public.feed_versions,
  public.lines,
  public.official_service_adjustments,
  public.official_service_records,
  public.routes,
  public.service_alerts,
  public.source_data_quality_issues,
  public.stations,
  public.stop_times,
  public.track_segments,
  public.train_instance_assignments,
  public.train_instances,
  public.train_positions,
  public.trainset_formations,
  public.trainsets,
  public.trips
TO anon, authenticated;

-- Community reports: expose only approved public fields.
GRANT SELECT (
  id,
  report_type,
  crowd_level,
  seat_availability,
  station_id,
  train_instance_id,
  segment_id,
  carriage_index,
  note,
  evidence_type,
  observed_at,
  verification_status,
  submitted_at,
  updated_at,
  expires_at,
  moderation_status,
  source_label
)
ON TABLE public.community_reports
TO anon, authenticated;

-- Private, account-scoped data: authenticated users only.
GRANT SELECT ON TABLE
  public.journey_sessions,
  public.journey_events,
  public.journey_station_observations,
  public.report_confirmations,
  public.users
TO authenticated;

-- No client access to moderation internals.
REVOKE ALL PRIVILEGES ON TABLE public.moderation_events
FROM anon, authenticated;

-- 2. Allow only the intended application write operations.
GRANT INSERT ON TABLE
  public.community_reports,
  public.journey_sessions,
  public.journey_station_observations,
  public.report_confirmations
TO authenticated;

-- Journey state changes only. Server-managed timestamps remain protected.
GRANT UPDATE (status)
ON TABLE public.journey_sessions
TO authenticated;

-- Users can edit their display name only.
GRANT UPDATE (display_name)
ON TABLE public.users
TO authenticated;

-- 3. Remove direct sequence access from application roles.
REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public
FROM anon, authenticated;

-- 4. Do not expose database functions as RPC by default.
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public
FROM PUBLIC, anon, authenticated;

-- 5. Secure future objects created by the postgres migration role.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON TABLES FROM anon, authenticated;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON SEQUENCES FROM anon, authenticated;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated;

COMMIT;
