-- Journey rating & optional commuter feedback (Rp0 Cloudflare D1)
CREATE TABLE IF NOT EXISTS journey_feedback (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  note TEXT,
  origin_id TEXT NOT NULL,
  dest_id TEXT NOT NULL,
  variant TEXT NOT NULL,
  modes TEXT NOT NULL,
  source TEXT NOT NULL,
  platform TEXT NOT NULL,
  client_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_journey_feedback_created ON journey_feedback (created_at DESC);
