# Trakarta — Phase 0 Data Availability & Validation Audit

**Audit date:** 2026-12-22 (WIB)
**Status:** GTFS archive successfully downloaded, parsed, and structurally validated; timetable freshness, weekend coverage, license, official schedule alignment, track geometry, and live API access remain unresolved.

## Executive decision

**PARTIAL PASS for local schedule-engine development; NO-GO for live operational claims or public timetable publication.** The actual KCI GTFS ZIP is now retained in `data/raw/` and has been parsed. Its structure is internally consistent, but the archive has important coverage and provenance limitations described below.

## Verified GTFS contents

- 1 agency: Kereta Commuter Indonesia (KCI), timezone Asia/Jakarta.
- 94 stops with numeric coordinates.
- 6 routes and 1,139 trips.
- 18,416 stop-time rows.
- 2 weekday-only service calendars and 1 calendar exception.
- 1,139 trips have stop times; all referenced IDs resolve.
- All 94 stops are used by at least one trip.
- No duplicate primary IDs, invalid stop sequences, or backwards consecutive stop times were detected.

Route distribution: Bogor 372 trips (356 regular + 16 special); Cikarang 361; Rangkasbitung 206; Tangerang 122; Tanjung Priok 64; Merak 14. Merak is retained in source data but is outside the initial Jabodetabek KRL core scope.

## Critical limitations

1. Calendar coverage is Monday-Friday only. No Saturday/Sunday service is represented.
2. `SVC_WD_FAK` covers 16 Bogor trips and is removed on 2026-12-25. The meaning of `FAK` is not documented in the archive.
3. `shapes.txt` is absent: station coordinates do not provide rail track geometry.
4. `feed_info.txt` is absent: no embedded feed version or publication timestamp.
5. Previously discovered directory metadata gives validity 2026-09-17 to 2026-12-31 but upstream last modified 2026-09-18, before GAPEKA 2026 effective 2026-12-01. Freshness and exact schedule alignment remain unverified.
6. No license is included in the archive. Do not assume public download permits republication.
7. Static GTFS does not provide live positions, delays, cancellations, or crowding.
8. Trip IDs do not map to physical trainsets or individual carriage serial numbers.

## What can proceed

- Build a local timetable parser and schedule-based journey matching against this versioned dataset.
- Build station selection using its 94 station IDs and coordinates.
- Test trip sequencing, service calendars, and after-midnight times.
- Use clear provenance: `SCHEDULED / REFERENCE GTFS`, with feed validity and stale warnings.

## What remains blocked

- Public or production timetable claims until GAPEKA/current operator schedule comparison and license clarification.
- Weekend journeys until a weekend schedule source is obtained.
- Actual route-map track geometry until a suitable licensed geometry source is validated.
- Physical trainset and per-car identification until fleet assignment/serial sources are obtained.
- Live train location until an authorized API or consent-based community observations are available.

See `FEED_VALIDATION_REPORT.md` for row-level checks and `data/processed/` for machine-readable summaries.


## Phase 0.2 addendum (22 December 2026)

See `PHASE_0_2_GAPEKA_RECONCILIATION.md`. Official DJKA GAPEKA 2026 and KAI 3 December operational adjustment statement were reviewed. A material aggregate discrepancy remains: 1,125 GTFS trip records across five core Jabodetabek corridors versus an arithmetic reference of 1,083 (1,079 initial official weekday count + 4 announced Bogor additions). These figures may not have identical counting definitions; do not treat the difference as a confirmed number of missing/extra services. Operational timetable publication remains blocked pending trip-level reconciliation.
