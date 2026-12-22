-- Trakarta public data minimization.
-- Keep internal diagnostics and provenance inaccessible to client roles.

BEGIN;

-- 1. Internal data-quality diagnostics are not a public API.
REVOKE ALL PRIVILEGES ON TABLE
  public.source_data_quality_issues
FROM anon, authenticated;

DROP POLICY IF EXISTS source_data_quality_issues_public_read
ON public.source_data_quality_issues;

-- 2. Raw provenance observations remain internal.
REVOKE ALL PRIVILEGES ON TABLE
  public.data_observations
FROM anon, authenticated;

DROP POLICY IF EXISTS data_observations_public_read
ON public.data_observations;

-- 3. Train positions: expose only operational fields.
REVOKE ALL PRIVILEGES ON TABLE
  public.train_positions
FROM anon, authenticated;

GRANT SELECT (
  id,
  train_instance_id,
  observed_at,
  position_source,
  location
)
ON TABLE public.train_positions
TO anon, authenticated;

-- 4. Community reports: hide free-text notes and moderation internals.
REVOKE SELECT (
  note,
  moderation_status
)
ON TABLE public.community_reports
FROM anon, authenticated;

COMMIT;
