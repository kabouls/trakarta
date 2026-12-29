CREATE TABLE IF NOT EXISTS alerts (
  id TEXT PRIMARY KEY,
  source_kind TEXT NOT NULL,
  source_name TEXT NOT NULL,
  source_url TEXT NOT NULL,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  severity TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  affected_routes TEXT NOT NULL DEFAULT '[]',
  affected_stations TEXT NOT NULL DEFAULT '[]',
  published_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_alerts_expires ON alerts(expires_at DESC);
CREATE INDEX IF NOT EXISTS idx_alerts_published ON alerts(published_at DESC);

CREATE TABLE IF NOT EXISTS crowd_reports (
  id TEXT PRIMARY KEY,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  level INTEGER NOT NULL,
  reporter_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  retracted INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_crowd_created ON crowd_reports(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_crowd_target ON crowd_reports(target_type, target_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_crowd_reporter ON crowd_reports(reporter_hash, created_at DESC);
