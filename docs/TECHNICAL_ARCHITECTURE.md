# Technical Architecture

## Recommended logical architecture

### Client
- Responsive web application; public browsing without login.
- Map renderer with a provider abstraction.
- Schedule timeline and train detail panels.
- Community report submission and moderation states.
- Clear data-mode badge: OFFICIAL / SCHEDULED / SIMULATED / LIVE / COMMUNITY / STALE.

### Backend domains
1. Transit catalog: agencies, lines, stations, routes, track geometry.
2. Timetable ingestion: feed discovery, download, validation, versioning, activation.
3. Journey engine: stop-time graph, transfer search, scheduled journey results.
4. Simulation engine: train instances and interpolated positions along track geometry.
5. Community service: reports, confirmations, reputation, expiry, moderation.
6. Notification service: service alerts and followed journeys.
7. Admin/observability: import status, data freshness, errors, moderation audit.

### Storage
- PostgreSQL for transactional and relational data.
- PostGIS for stations, route geometries, and spatial queries.
- Redis only when measured caching/queue needs justify it.
- Object storage for source feed archives and operator documents.

### Interfaces
- REST for catalog, schedules, journeys, and reports.
- Server-Sent Events for one-way public updates where useful.
- WebSocket only if bidirectional low-latency interactions are actually required.
- GTFS static importer as an adapter; GTFS Realtime adapter only when a real authorized feed exists.

## Data pipeline
1. Discover source and retrieve feed.
2. Archive original bytes and metadata.
3. Parse into staging tables.
4. Validate schema, effective dates, IDs, references, and anomalies.
5. Compare with prior feed and generate a change report.
6. Require approval for major unexplained changes during early operation.
7. Promote validated version to active timetable.
8. Build derived trip instances and cache.

## Position model
- Scheduled simulation: derive position from stop times and track geometry. Always label as simulated.
- Actual live position: accept only from an authorized source with timestamp, vehicle/trip mapping, and documented semantics.
- Never merge simulated and actual positions without preserving `position_source` and `observed_at`.

## Accounts, localization, offline, and privacy
- Public read endpoints are rate limited.
- Guest browsing is supported; authenticated writes and personalization require an account.
- Public identity is anonymous; internal pseudonymous identifiers support abuse controls and contributor reputation.
- Externalize UI strings and support Indonesian and English from initial release.
- Use a service worker for app shell and versioned last-known station, route, timetable, and recent journey data. Every offline view displays last-updated time.
- Keep precise user location optional, foreground-only in the initial web/PWA release, and ephemeral.
- GPS permission is requested only after Active Journey starts and after an explanation.
- Ending/cancelling a journey or revoking permission stops location collection.
- Avoid collecting passenger identity, face images, or sensitive travel histories.
- Keep moderator actions in an audit log.
- Secrets remain in environment variables and are never committed.

## Deployment approach
Start with a simple deployable monolith plus background ingestion job. Split services only after workload or ownership boundaries justify it. Do not add Kafka, Kubernetes, or microservices to the MVP without a demonstrated need.


## Zero-cost-first deployment
Prefer static hosting plus a small serverless API and one managed free-tier database. Evaluate Cloudflare Pages/Workers and either D1 or Supabase Free; choose one primary database. Enforce hard quotas, disable automatic paid upgrades, and implement graceful degradation. Revalidate provider terms before launch. See `ZERO_COST_DEPLOYMENT.md`.
