# Risks and Open Questions

## High-priority risks
1. Current GTFS feed may be incomplete, stale, incorrectly indexed, or subject to restrictive terms.
2. Official C-Access train-position capability may not have a public developer API.
3. Timetable changes and operational disruptions can invalidate schedule-derived positions.
4. OSM rail geometry may be incomplete, directionally ambiguous, or not aligned to station platforms.
5. Crowd reports may be sparse, stale, biased, duplicated, or malicious.
6. Carriage indexing may be ambiguous because formation length and numbering conventions can vary.
7. Public OSM tile servers are not a production tile-hosting commitment.
8. Community reports and user location can create privacy and safety concerns.

## Open questions to resolve before production
- What are the exact terms and provenance of the current KCI GTFS feed?
- Does the feed match the post-2026-12-01 GAPEKA timetable and subsequent adjustments?
- Can KAI/KCI provide a documented public or partner API for vehicle positions and service alerts?
- Which route geometry source is accurate enough for each line and direction?
- What is the intended public name, domain, and visual identity?
- Will reporting require an account, or can limited anonymous reports be supported safely?
- Which map tile provider and usage plan will be used in production?
- What retention period is appropriate for reports and account data?

## Non-goals
This is an independent information product, not an official KAI/KCI application. It must not imply operator endorsement or access to internal railway control systems.
