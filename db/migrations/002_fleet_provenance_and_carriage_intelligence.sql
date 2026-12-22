-- Starter migration only. Review against the target database before applying.
-- Adds source provenance and physical fleet identity without assuming trip-to-trainset mappings.

CREATE TABLE data_sources (
  id BIGSERIAL PRIMARY KEY,
  source_type TEXT NOT NULL CHECK (source_type IN ('OFFICIAL','AUTHORIZED_PARTNER','PUBLIC_DATASET','COMMUNITY','DERIVED','SIMULATED','UNKNOWN')),
  source_name TEXT NOT NULL,
  source_url TEXT,
  license_or_terms TEXT,
  coverage_notes TEXT,
  expected_update_interval_seconds INTEGER CHECK (expected_update_interval_seconds IS NULL OR expected_update_interval_seconds > 0),
  last_retrieved_at TIMESTAMPTZ,
  validation_status TEXT NOT NULL DEFAULT 'UNVERIFIED' CHECK (validation_status IN ('VERIFIED','PARTIALLY_VERIFIED','UNVERIFIED','REJECTED','STALE')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE trainsets (
  id UUID PRIMARY KEY,
  operator_name TEXT NOT NULL DEFAULT 'KAI Commuter',
  trainset_code TEXT,
  series_name TEXT,
  manufacturer TEXT,
  build_year SMALLINT CHECK (build_year IS NULL OR build_year BETWEEN 1900 AND 2200),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(operator_name, trainset_code)
);

CREATE TABLE trainset_formations (
  id BIGSERIAL PRIMARY KEY,
  trainset_id UUID NOT NULL REFERENCES trainsets(id) ON DELETE CASCADE,
  formation_code TEXT NOT NULL CHECK (formation_code IN ('SF8','SF10','SF12','OTHER')),
  car_count SMALLINT NOT NULL CHECK (car_count BETWEEN 1 AND 20),
  numbering_convention TEXT,
  valid_from TIMESTAMPTZ NOT NULL,
  valid_until TIMESTAMPTZ,
  source_id BIGINT REFERENCES data_sources(id),
  verification_status TEXT NOT NULL DEFAULT 'UNVERIFIED' CHECK (verification_status IN ('VERIFIED','PARTIALLY_VERIFIED','UNVERIFIED','CONFLICTING','STALE')),
  CHECK (valid_until IS NULL OR valid_until > valid_from)
);

CREATE TABLE car_units (
  id UUID PRIMARY KEY,
  trainset_id UUID NOT NULL REFERENCES trainsets(id) ON DELETE CASCADE,
  car_position SMALLINT NOT NULL CHECK (car_position BETWEEN 1 AND 20),
  car_serial TEXT,
  car_type TEXT,
  source_id BIGINT REFERENCES data_sources(id),
  verification_status TEXT NOT NULL DEFAULT 'UNVERIFIED' CHECK (verification_status IN ('VERIFIED','PARTIALLY_VERIFIED','UNVERIFIED','CONFLICTING','STALE')),
  valid_from TIMESTAMPTZ,
  valid_until TIMESTAMPTZ,
  UNIQUE(trainset_id, car_position, valid_from),
  CHECK (valid_until IS NULL OR valid_from IS NULL OR valid_until > valid_from)
);
-- Do not enforce global uniqueness: the GAPEKA 2026 composition tables repeat
-- some technical vehicle-code strings across different trainset rows. Preserve
-- each occurrence with trainset + car_position context until the operator clarifies
-- whether these are shared/alternative compositions or source notation.
CREATE INDEX car_units_serial_idx ON car_units(car_serial) WHERE car_serial IS NOT NULL;

CREATE TABLE train_instance_assignments (
  id BIGSERIAL PRIMARY KEY,
  train_instance_id UUID NOT NULL REFERENCES train_instances(id) ON DELETE CASCADE,
  trainset_id UUID NOT NULL REFERENCES trainsets(id),
  source_id BIGINT REFERENCES data_sources(id),
  evidence_type TEXT NOT NULL CHECK (evidence_type IN ('OFFICIAL_ASSIGNMENT','AUTHORIZED_PARTNER','OBSERVED_AND_CONFIRMED','COMMUNITY_UNVERIFIED','MANUAL_REVIEW')),
  verification_status TEXT NOT NULL CHECK (verification_status IN ('VERIFIED','PARTIALLY_VERIFIED','UNVERIFIED','CONFLICTING','STALE')),
  valid_from TIMESTAMPTZ NOT NULL,
  valid_until TIMESTAMPTZ,
  notes TEXT,
  CHECK (valid_until IS NULL OR valid_until > valid_from)
);
CREATE INDEX train_instance_assignments_current_idx ON train_instance_assignments(train_instance_id, valid_from DESC, valid_until);

CREATE TABLE data_observations (
  id BIGSERIAL PRIMARY KEY,
  source_id BIGINT REFERENCES data_sources(id),
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  attribute_key TEXT NOT NULL,
  attribute_value JSONB NOT NULL,
  source_reference TEXT,
  retrieved_at TIMESTAMPTZ,
  observed_at TIMESTAMPTZ,
  effective_from TIMESTAMPTZ,
  effective_until TIMESTAMPTZ,
  verification_status TEXT NOT NULL CHECK (verification_status IN ('VERIFIED','PARTIALLY_VERIFIED','UNVERIFIED','CONFLICTING','STALE','SIMULATED')),
  limitation_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (effective_until IS NULL OR effective_from IS NULL OR effective_until > effective_from)
);
CREATE INDEX data_observations_entity_idx ON data_observations(entity_type, entity_id, attribute_key, created_at DESC);

-- Add carriage-level qualitative seat observation, independent of crowd level.
ALTER TABLE community_reports
  ADD COLUMN seat_availability TEXT CHECK (seat_availability IN ('MANY','SOME','NONE_OBSERVED','UNKNOWN')),
  ADD COLUMN source_reference TEXT,
  ADD COLUMN observed_at TIMESTAMPTZ,
  ADD COLUMN verification_status TEXT NOT NULL DEFAULT 'UNVERIFIED'
    CHECK (verification_status IN ('VERIFIED','PARTIALLY_VERIFIED','UNVERIFIED','CONFLICTING','STALE','SIMULATED'));

-- Existing source_label remains for compatibility. New writes should use explicit COMMUNITY provenance.
