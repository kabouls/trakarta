-- KRL Jakarta Live: Active Journey and community context migration
-- Review and adapt before applying to production.
CREATE TABLE journey_sessions (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  selected_trip_id TEXT,
  feed_version_id BIGINT REFERENCES feed_versions(id),
  origin_station_id TEXT,
  destination_station_id TEXT,
  service_date DATE,
  status TEXT NOT NULL CHECK (status IN ('PLANNED','ACTIVE','COMPLETED','CANCELLED')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  boarding_confirmed_at TIMESTAMPTZ,
  ended_at TIMESTAMPTZ,
  gps_consent_at TIMESTAMPTZ,
  gps_consent_revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (ended_at IS NULL OR ended_at >= started_at)
);
CREATE INDEX journey_sessions_user_active_idx ON journey_sessions(user_id, started_at DESC) WHERE status = 'ACTIVE';
ALTER TABLE community_reports
  ADD COLUMN journey_session_id UUID REFERENCES journey_sessions(id) ON DELETE SET NULL,
  ADD COLUMN association_method TEXT NOT NULL DEFAULT 'MANUAL' CHECK (association_method IN ('MANUAL','USER_SELECTED_TRIP','TIME_ROUTE_MATCH','LOCATION_SUPPORTED','UNKNOWN')),
  ADD COLUMN association_evidence TEXT NOT NULL DEFAULT 'UNCONFIRMED' CHECK (association_evidence IN ('USER_DECLARED_ACTIVE','USER_CONFIRMED_BOARDED','LOCATION_SUPPORTED','TRIP_MATCH_SUPPORTED','UNCONFIRMED')),
  ADD COLUMN seat_observation TEXT CHECK (seat_observation IN ('SEATS_OBSERVED_AVAILABLE','NO_SEAT_OBSERVED','UNKNOWN'));
-- Raw GPS samples are deliberately not stored by this migration.
