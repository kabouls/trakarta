# GTFS Feed Validation Report — Archive inspected

**Audit date:** 2026-12-22 (WIB)
**Feed publisher identified in agency.txt:** Kereta Commuter Indonesia (KCI)
**Archive:** `data/raw/krl_gtfs_v1.zip`
**SHA-256:** `cd1a2f75763d807cacc1388fcaa9410c13ea1da3ef6400a63cdd8fe3573f813c`

## Executive decision

**PARTIAL PASS for structural ingestion; NO-GO for live operational claims or full-network deployment.** The archive is readable and its core foreign-key and stop-sequence checks pass. It contains 94 stops, 6 routes, 1,139 trips, and 18,416 stop-time rows. It is suitable for controlled timetable-engine development after its scope and calendar limitations are handled. It is not yet certified as the current complete KRL timetable.

## Archive contents

| File | Rows | Purpose |
|---|---:|---|
| agency.txt | 1 | KCI agency metadata |
| stops.txt | 94 | Station IDs, names, coordinates |
| routes.txt | 6 | Route IDs, names, colors |
| trips.txt | 1,139 | Scheduled trips and headsigns |
| stop_times.txt | 18,416 | Stop sequence and arrival/departure times |
| calendar.txt | 2 | Base service calendars |
| calendar_dates.txt | 1 | One service exception |

## Route breakdown

| Route | Trips | Regular weekday | Special weekday | Stops used |
|---|---:|---:|---:|---:|
| Commuter Line Bogor (BOGOR) | 372 | 356 | 16 | 27 |
| Commuter Line Cikarang (CIKARANG) | 361 | 361 | 0 | 27 |
| Commuter Line Merak (MERAK) | 14 | 14 | 0 | 11 |
| Commuter Line Rangkasbitung (RANGKASBITUNG) | 206 | 206 | 0 | 25 |
| Commuter Line Tangerang (TANGERANG) | 122 | 122 | 0 | 15 |
| Commuter Line Tanjung Priok (TANJUNGPRIUK) | 64 | 64 | 0 | 5 |

## Structural validation

- Primary-key duplicates: none found in stops, routes, trips, or calendar.
- Foreign-key references: no unknown route, service, trip, or stop IDs found.
- Every trip has stop-time rows.
- Every stop in stops.txt is referenced by at least one trip.
- Stop sequences are unique and increasing within each trip.
- No time reversal was found between consecutive stops.
- All station coordinates parse as numeric values and fall within valid latitude/longitude ranges.
- GTFS times after 24:00 occur and are valid GTFS service-day notation; do not truncate them to 00:xx without carrying the service date forward.
- No `shapes.txt` or `feed_info.txt` is included.

## Material limitations and risks

1. **Weekday-only calendar:** both base service calendars run Monday-Friday only. There is no Saturday/Sunday base service in this archive. Trakarta must not show an empty weekend timetable as proof that no KRL operates; weekend service is simply not represented here.
2. **Special service:** 16 Bogor trips use `SVC_WD_FAK`. `calendar_dates.txt` removes that service on 2026-12-25. The other 1,123 trips use `SVC_WD_REG`. The publisher's intended meaning of `FAK` is not documented in the archive; preserve the ID and do not expand its meaning by guess.
3. **No geometry:** `shapes.txt` is absent. Stop coordinates are present, but these are station points, not track alignments. Straight-line connections must not be presented as actual railway geometry.
4. **No embedded feed version metadata:** `feed_info.txt` is absent. The archive does not self-identify a publication timestamp or feed version.
5. **Freshness:** directory metadata previously found by the project lists validity 2026-09-17 to 2026-12-31 and upstream last-modified 2026-09-18. This predates GAPEKA 2026 effective 2026-12-01. The archive's date range is not proof that it incorporates the December timetable changes.
6. **License:** no license file or license field is included. Public accessibility is not a redistribution license. Confirm permission with the feed publisher before publishing derived timetable data.
7. **Route scope:** the feed contains a Merak route in addition to the five core Jabodetabek KRL corridors. Preserve it in source data, but keep it outside the initial KRL Jabodetabek product scope unless the product explicitly expands.
8. **Fleet linkage:** GTFS trip IDs do not identify a physical trainset or per-car serial number. Do not infer fleet identity from trip ID.
9. **Real-time:** static GTFS does not provide live train positions, delays, cancellations, or occupancy.

## Decision

- **Allowed now:** parse and use as a versioned reference dataset in local development; build schedule matching and test date/time handling; show provenance and stale/coverage warnings.
- **Not allowed yet:** claim official live position, guarantee current departure times, assume weekend coverage, draw precise track geometry, assign a physical trainset to a trip, or redistribute the feed without license confirmation.

## Reproducibility

The original ZIP is retained at `data/raw/krl_gtfs_v1.zip`. The SHA-256 above should be recomputed after any replacement. Derived outputs are in `data/processed/`: `gtfs_stops.csv`, `gtfs_route_summary.csv`, `gtfs_trip_summary.csv`, and `gtfs_audit_summary.json`.
