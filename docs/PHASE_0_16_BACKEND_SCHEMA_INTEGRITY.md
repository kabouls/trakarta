# Phase 0.16 — Backend schema integrity foundation

## Delivered
- Added an additive PostgreSQL migration for explicit journey sessions and append-only journey events.
- Journey state stores explicit user-confirmed boarding, arrival and cancellation timestamps; it does not infer boarding from GPS.
- Journey events distinguish user declarations, authorized device location, and official-source evidence, with separate user-observed and server-received timestamps.
- Added optional report-to-journey association, qualitative seat availability, evidence type, idempotency key, and update timestamp.
- Added a carriage scope constraint: carriage reports require a train instance and carriage index 1–12; non-carriage reports cannot carry a carriage index.
- Added indexes for recent journeys, active journeys, journey event timelines, current carriage reports, station reports, and idempotent writes.
- Added static migration contract tests.

## Not activated
- Migration has not been applied to a database. No database credentials or deployment target are configured.
- Row-level security and authentication policies are intentionally deferred until the hosting/auth provider is chosen. A provider-neutral schema must not pretend to secure public write endpoints by itself.
- No raw GPS history is added. Optional location requires separate consent and retention decisions.

## Verification
- SQL contract tests verify explicit journey transitions, evidence provenance, carriage constraints, idempotency, and privacy comments.
- This is static contract validation, not a live PostgreSQL migration test. Run against a disposable PostgreSQL + PostGIS instance before production.
