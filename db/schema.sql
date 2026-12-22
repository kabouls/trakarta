-- KRL Jakarta Live starter schema. Requires PostgreSQL + PostGIS.
CREATE EXTENSION IF NOT EXISTS postgis;

CREATE TABLE feed_versions (
  id BIGSERIAL PRIMARY KEY,
  source_name TEXT NOT NULL,
  source_url TEXT NOT NULL,
  retrieved_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  effective_start DATE,
  effective_end DATE,
  checksum_sha256 TEXT,
  validation_status TEXT NOT NULL CHECK (validation_status IN ('STAGED','VALID','REJECTED','EXPIRED')),
  validation_notes TEXT,
  is_active BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE UNIQUE INDEX one_active_feed_version ON feed_versions (is_active) WHERE is_active;

CREATE TABLE agencies (
  id TEXT PRIMARY KEY,
  feed_version_id BIGINT NOT NULL REFERENCES feed_versions(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  url TEXT,
  timezone TEXT NOT NULL DEFAULT 'Asia/Jakarta'
);

CREATE TABLE stations (
  id TEXT NOT NULL,
  feed_version_id BIGINT NOT NULL REFERENCES feed_versions(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  location GEOGRAPHY(POINT, 4326),
  parent_station_id TEXT,
  PRIMARY KEY (feed_version_id, id)
);
CREATE INDEX stations_location_gix ON stations USING GIST(location);

CREATE TABLE lines (
  id TEXT PRIMARY KEY,
  public_name TEXT NOT NULL,
  color_hex TEXT,
  active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE routes (
  id TEXT NOT NULL,
  feed_version_id BIGINT NOT NULL REFERENCES feed_versions(id) ON DELETE CASCADE,
  line_id TEXT REFERENCES lines(id),
  agency_id TEXT,
  short_name TEXT,
  long_name TEXT,
  direction_id SMALLINT,
  PRIMARY KEY (feed_version_id, id)
);

CREATE TABLE trips (
  id TEXT NOT NULL,
  feed_version_id BIGINT NOT NULL REFERENCES feed_versions(id) ON DELETE CASCADE,
  route_id TEXT NOT NULL,
  service_id TEXT NOT NULL,
  headsign TEXT,
  direction_id SMALLINT,
  PRIMARY KEY (feed_version_id, id),
  FOREIGN KEY (feed_version_id, route_id) REFERENCES routes(feed_version_id, id)
);

CREATE TABLE stop_times (
  feed_version_id BIGINT NOT NULL,
  trip_id TEXT NOT NULL,
  stop_sequence INTEGER NOT NULL,
  station_id TEXT NOT NULL,
  arrival_seconds INTEGER,
  departure_seconds INTEGER,
  pickup_type SMALLINT,
  drop_off_type SMALLINT,
  PRIMARY KEY (feed_version_id, trip_id, stop_sequence),
  FOREIGN KEY (feed_version_id, trip_id) REFERENCES trips(feed_version_id, id),
  FOREIGN KEY (feed_version_id, station_id) REFERENCES stations(feed_version_id, id),
  CHECK (arrival_seconds IS NULL OR arrival_seconds >= 0),
  CHECK (departure_seconds IS NULL OR departure_seconds >= 0)
);
CREATE INDEX stop_times_station_idx ON stop_times(feed_version_id, station_id);

CREATE TABLE track_segments (
  id BIGSERIAL PRIMARY KEY,
  line_id TEXT REFERENCES lines(id),
  direction_key TEXT NOT NULL,
  sequence_no INTEGER NOT NULL,
  from_station_id TEXT,
  to_station_id TEXT,
  geom GEOMETRY(LINESTRING, 4326) NOT NULL,
  source_name TEXT NOT NULL,
  source_version TEXT,
  UNIQUE(line_id, direction_key, sequence_no)
);
CREATE INDEX track_segments_geom_gix ON track_segments USING GIST(geom);

CREATE TABLE train_instances (
  id UUID PRIMARY KEY,
  feed_version_id BIGINT NOT NULL REFERENCES feed_versions(id),
  trip_id TEXT NOT NULL,
  service_date DATE NOT NULL,
  instance_status TEXT NOT NULL CHECK (instance_status IN ('SCHEDULED','OBSERVED','CANCELLED','UNKNOWN')),
  UNIQUE(feed_version_id, trip_id, service_date),
  FOREIGN KEY (feed_version_id, trip_id) REFERENCES trips(feed_version_id, id)
);

CREATE TABLE train_positions (
  id BIGSERIAL PRIMARY KEY,
  train_instance_id UUID NOT NULL REFERENCES train_instances(id) ON DELETE CASCADE,
  observed_at TIMESTAMPTZ NOT NULL,
  position_source TEXT NOT NULL CHECK (position_source IN ('SIMULATED','OFFICIAL_LIVE','AUTHORIZED_PARTNER','MANUAL_OBSERVATION')),
  location GEOGRAPHY(POINT, 4326) NOT NULL,
  source_record_id TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX train_positions_time_idx ON train_positions(train_instance_id, observed_at DESC);
CREATE INDEX train_positions_location_gix ON train_positions USING GIST(location);

CREATE TABLE service_alerts (
  id UUID PRIMARY KEY,
  source_name TEXT NOT NULL,
  source_url TEXT,
  title TEXT NOT NULL,
  description TEXT,
  affected_line_ids TEXT[] NOT NULL DEFAULT '{}',
  affected_station_ids TEXT[] NOT NULL DEFAULT '{}',
  valid_from TIMESTAMPTZ,
  valid_until TIMESTAMPTZ,
  retrieved_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  status TEXT NOT NULL CHECK (status IN ('OFFICIAL','COMMUNITY_OBSERVATION','RESOLVED','EXPIRED'))
);

CREATE TABLE users (
  id UUID PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  display_name TEXT,
  account_status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (account_status IN ('ACTIVE','LIMITED','SUSPENDED')),
  reputation_score NUMERIC(5,2) NOT NULL DEFAULT 0
);

CREATE TABLE community_reports (
  id UUID PRIMARY KEY,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  report_type TEXT NOT NULL CHECK (report_type IN ('TRAIN_CROWD','CARRIAGE_CROWD','PLATFORM_CROWD','QUEUE','SERVICE_OBSERVATION')),
  crowd_level SMALLINT CHECK (crowd_level BETWEEN 1 AND 5),
  station_id TEXT,
  train_instance_id UUID REFERENCES train_instances(id),
  segment_id BIGINT REFERENCES track_segments(id),
  carriage_index SMALLINT,
  note TEXT,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  moderation_status TEXT NOT NULL DEFAULT 'VISIBLE' CHECK (moderation_status IN ('VISIBLE','FLAGGED','HIDDEN','REMOVED')),
  source_label TEXT NOT NULL DEFAULT 'COMMUNITY'
);
CREATE INDEX community_reports_current_idx ON community_reports(expires_at, submitted_at DESC) WHERE moderation_status = 'VISIBLE';

CREATE TABLE report_confirmations (
  report_id UUID NOT NULL REFERENCES community_reports(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  vote TEXT NOT NULL CHECK (vote IN ('CONFIRM','DISAGREE')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY(report_id, user_id)
);

CREATE TABLE moderation_events (
  id BIGSERIAL PRIMARY KEY,
  report_id UUID REFERENCES community_reports(id) ON DELETE SET NULL,
  moderator_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
