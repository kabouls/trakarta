-- Starter migration only. Review and adapt before applying to any database.
-- Stores official GAPEKA source rows separately from GTFS trips and dated operational deltas.
-- No trainset-to-service assignment is inferred by this migration.

ALTER TABLE trainsets
  ADD COLUMN depot_code TEXT,
  ADD COLUMN depot_sequence_no INTEGER,
  ADD COLUMN source_page INTEGER;

ALTER TABLE trainset_formations
  ADD COLUMN empty_weight_tonnes NUMERIC(8,3),
  ADD COLUMN seated_capacity INTEGER,
  ADD COLUMN standing_capacity INTEGER,
  ADD COLUMN source_page INTEGER;

ALTER TABLE car_units
  ADD COLUMN source_vehicle_label TEXT,
  ADD COLUMN empty_weight_kg INTEGER,
  ADD COLUMN carriage_position_type TEXT,
  ADD COLUMN source_page INTEGER;

-- Official timetable record is not the same entity as a GTFS trip. Keep both.
CREATE TABLE official_service_records (
  id BIGSERIAL PRIMARY KEY,
  source_id BIGINT NOT NULL REFERENCES data_sources(id),
  effective_date DATE NOT NULL,
  source_page INTEGER NOT NULL,
  source_ordinal INTEGER NOT NULL,
  train_number TEXT NOT NULL,
  service_type TEXT NOT NULL CHECK (service_type IN ('REGULER','FAKULTATIF')),
  service_name TEXT NOT NULL,
  service_identity TEXT NOT NULL,
  service_identity_number TEXT,
  route_code TEXT NOT NULL,
  operator_name TEXT NOT NULL,
  distance_km NUMERIC(8,3),
  distance_rounded_km INTEGER,
  departure_time TIME NOT NULL,
  arrival_time TIME NOT NULL,
  duration_hh_mm TEXT,
  record_status TEXT NOT NULL DEFAULT 'OFFICIAL_SCHEDULE'
    CHECK (record_status IN ('OFFICIAL_SCHEDULE','SUPERSEDED','UNDER_REVIEW')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(source_id, effective_date, source_ordinal)
);
CREATE INDEX official_service_records_number_idx
  ON official_service_records(train_number, effective_date);
CREATE INDEX official_service_records_route_time_idx
  ON official_service_records(route_code, departure_time);

CREATE TABLE official_service_adjustments (
  id BIGSERIAL PRIMARY KEY,
  source_id BIGINT NOT NULL REFERENCES data_sources(id),
  effective_from DATE NOT NULL,
  effective_until DATE,
  adjustment_type TEXT NOT NULL CHECK (adjustment_type IN (
    'ADDITIONAL_WEEKDAY_TRIP','EXTENDED_SERVICE_RELATION','FORMATION_CAPACITY_RULE','CANCELLATION','OTHER'
  )),
  line_name TEXT NOT NULL,
  train_number TEXT,
  origin_station_name TEXT,
  destination_station_name TEXT,
  departure_time TIME,
  arrival_time TIME,
  formation_rule TEXT,
  notes TEXT NOT NULL,
  source_reference TEXT NOT NULL,
  verification_status TEXT NOT NULL DEFAULT 'PARTIALLY_VERIFIED'
    CHECK (verification_status IN ('VERIFIED','PARTIALLY_VERIFIED','UNVERIFIED','CONFLICTING','STALE')),
  CHECK (effective_until IS NULL OR effective_until > effective_from)
);
CREATE INDEX official_service_adjustments_effective_idx
  ON official_service_adjustments(effective_from, line_name);

-- Explicitly retain known source-count discrepancies; never fabricate missing records.
CREATE TABLE source_data_quality_issues (
  id BIGSERIAL PRIMARY KEY,
  source_id BIGINT NOT NULL REFERENCES data_sources(id),
  issue_key TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('INFO','WARNING','BLOCKER')),
  expected_value JSONB,
  observed_value JSONB,
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','RESOLVED','ACCEPTED_SOURCE_ERROR')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at TIMESTAMPTZ,
  UNIQUE(source_id, issue_key)
);

-- The 2026 Annex IV DAOP 1 header says 1,079 services, while 1,040 visible numbered
-- rows were extracted (1,016 regular + 24 facultative). Record the discrepancy.
-- The 1,008 carriage rows also contain repeated vehicle-code strings across consists;
-- car_serial therefore must not be globally unique.
