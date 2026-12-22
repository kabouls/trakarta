-- GPS-free manual journey observations. Review and adapt before production.
-- Depends on 001_active_journey_and_report_context.sql.

ALTER TABLE journey_sessions
  ADD COLUMN location_mode TEXT NOT NULL DEFAULT 'GPS_OPTIONAL'
    CHECK (location_mode IN ('GPS_OPTIONAL','MANUAL_NO_LOCATION')),
  ADD COLUMN last_user_prompt_at TIMESTAMPTZ,
  ADD COLUMN arrival_prompted_at TIMESTAMPTZ;

CREATE TABLE journey_station_observations (
  id UUID PRIMARY KEY,
  journey_session_id UUID NOT NULL REFERENCES journey_sessions(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  station_id TEXT NOT NULL,
  observation_type TEXT NOT NULL CHECK (observation_type IN (
    'CURRENT_STATION_DECLARATION','BOARDING_CONFIRMATION','ARRIVAL_CONFIRMATION','INTERMEDIATE_STATION_CONFIRMATION'
  )),
  observed_at TIMESTAMPTZ NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  selected_trip_id TEXT,
  matched_trip_id TEXT,
  feed_version_id BIGINT REFERENCES feed_versions(id),
  schedule_difference_seconds INTEGER,
  match_state TEXT NOT NULL DEFAULT 'UNMATCHED' CHECK (match_state IN (
    'UNMATCHED','UNIQUE_CANDIDATE','AMBIGUOUS','SCHEDULE_CONSISTENT','SCHEDULE_INCONSISTENT'
  )),
  source_label TEXT NOT NULL DEFAULT 'COMMUNITY_USER_DECLARATION'
    CHECK (source_label = 'COMMUNITY_USER_DECLARATION'),
  evidence_label TEXT NOT NULL CHECK (evidence_label IN (
    'USER_DECLARED_STATION','USER_CONFIRMED_BOARDED','USER_CONFIRMED_ARRIVAL','TRIP_MATCH_SUPPORTED','UNCONFIRMED'
  )),
  client_timezone TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX journey_station_observations_session_time_idx
  ON journey_station_observations(journey_session_id, observed_at DESC);
CREATE INDEX journey_station_observations_station_time_idx
  ON journey_station_observations(station_id, observed_at DESC);

-- No GPS coordinates are stored. observed_at is user-event time; received_at is server time.
-- Never treat a timetable match as proof that the user boarded or that a train is physically there.
