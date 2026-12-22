-- Phase 0.16: privacy-conscious journey and community report integrity.
-- PostgreSQL + PostGIS; additive migration. Do not apply until provider/auth roles are selected.

CREATE TABLE IF NOT EXISTS journey_sessions (
  id UUID PRIMARY KEY,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  origin_station_id TEXT NOT NULL,
  destination_station_id TEXT NOT NULL,
  feed_version_id BIGINT REFERENCES feed_versions(id) ON DELETE SET NULL,
  selected_trip_id TEXT,
  service_date DATE,
  status TEXT NOT NULL CHECK (status IN ('PLANNED','WAITING_TO_BOARD','ONBOARD','ARRIVED','CANCELLED')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  boarding_confirmed_at TIMESTAMPTZ,
  arrived_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (origin_station_id <> destination_station_id),
  CHECK (boarding_confirmed_at IS NULL OR boarding_confirmed_at >= started_at),
  CHECK (arrived_at IS NULL OR (boarding_confirmed_at IS NOT NULL AND arrived_at >= boarding_confirmed_at)),
  CHECK (cancelled_at IS NULL OR cancelled_at >= started_at),
  FOREIGN KEY (feed_version_id, selected_trip_id)
    REFERENCES trips(feed_version_id, id)
);
CREATE INDEX IF NOT EXISTS journey_sessions_user_recent_idx ON journey_sessions(user_id, started_at DESC);
CREATE INDEX IF NOT EXISTS journey_sessions_active_idx ON journey_sessions(status, updated_at DESC)
  WHERE status IN ('PLANNED','WAITING_TO_BOARD','ONBOARD');

CREATE TABLE IF NOT EXISTS journey_events (
  id UUID PRIMARY KEY,
  journey_id UUID NOT NULL REFERENCES journey_sessions(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK (event_type IN ('STARTED','BOARDING_CONFIRMED','ARRIVAL_CONFIRMED','CANCELLED','STATION_DECLARED')),
  station_id TEXT,
  user_observed_at TIMESTAMPTZ NOT NULL,
  server_received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  evidence_type TEXT NOT NULL DEFAULT 'USER_DECLARATION'
    CHECK (evidence_type IN ('USER_DECLARATION','AUTHORIZED_DEVICE_LOCATION','OFFICIAL_SOURCE')),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS journey_events_timeline_idx ON journey_events(journey_id, server_received_at);

ALTER TABLE community_reports
  ADD COLUMN IF NOT EXISTS seat_availability TEXT
    CHECK (seat_availability IS NULL OR seat_availability IN ('MANY','SOME','NONE_OBSERVED','UNKNOWN')),
  ADD COLUMN IF NOT EXISTS journey_id UUID REFERENCES journey_sessions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS evidence_type TEXT NOT NULL DEFAULT 'USER_DECLARATION'
    CHECK (evidence_type IN ('USER_DECLARATION','AUTHORIZED_DEVICE_LOCATION','OFFICIAL_SOURCE')),
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

ALTER TABLE community_reports
  ADD CONSTRAINT community_reports_carriage_scope_check
  CHECK (
    (report_type = 'CARRIAGE_CROWD' AND train_instance_id IS NOT NULL AND carriage_index BETWEEN 1 AND 12)
    OR (report_type <> 'CARRIAGE_CROWD' AND carriage_index IS NULL)
  );

CREATE UNIQUE INDEX IF NOT EXISTS community_reports_user_idempotency_idx
  ON community_reports(user_id, idempotency_key)
  WHERE user_id IS NOT NULL AND idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS community_reports_train_carriage_current_idx
  ON community_reports(train_instance_id, carriage_index, submitted_at DESC)
  WHERE moderation_status = 'VISIBLE' AND report_type = 'CARRIAGE_CROWD';
CREATE INDEX IF NOT EXISTS community_reports_station_current_idx
  ON community_reports(station_id, submitted_at DESC)
  WHERE moderation_status = 'VISIBLE';

-- Privacy rule: do not add raw GPS history to journey_events. If optional location is
-- introduced later, it requires a separate consent record, retention policy and migration.
-- RLS and auth-provider policies are intentionally deferred until deployment provider selection.
