# Trakarta data directory

- `raw/krl_gtfs_v1.zip`: immutable copy of the uploaded KCI GTFS archive. Do not edit or replace without recording a new SHA-256 and source metadata.
- `processed/gtfs_stops.csv`: parsed station list and coordinates.
- `processed/gtfs_route_summary.csv`: route-level trip and stop counts.
- `processed/gtfs_trip_summary.csv`: trip endpoints, first/last times, headsign and stop count.
- `processed/gtfs_audit_summary.json`: machine-readable structural audit.
- `source-register.csv`: source provenance, license and validation status.

All processed GTFS data remains reference-only until schedule freshness, weekend coverage, and redistribution rights are confirmed. GTFS times greater than 24:00 must retain their service-day meaning.


## GAPEKA 2026 extracted datasets

- `processed/gapeka_2026_daop1_services.csv`: 1,040 visible DAOP 1 service rows from Annex IV. Header declares 1,079; 39 regular rows remain unaccounted for.
- `processed/gapeka_2026_trainsets_full.csv`: 98 trainset composition records from Annex III.
- `processed/gapeka_2026_carriages_full.csv`: 1,008 carriage composition rows; duplicate technical codes are preserved with trainset context.
- `processed/gapeka_2026_operational_adjustments.csv`: separate dated operational adjustments announced by KAI after 1 December.
- `processed/gapeka_2026_gtfs_trip_crosswalk.csv`: exact trip-ID matches only; not a full validated timetable reconciliation.

All GAPEKA-derived records are document snapshots or scheduled data, never live positions. Refer to `../docs/PHASE_0_3_FULL_GAPEKA_INSPECTION.md` for limitations.
- `processed/gapeka_2026_gtfs_segment_reconciliation.csv` and `.json`: segment-level candidate reconciliation of GAPEKA origin/destination waypoints and endpoint times against GTFS `stop_times`, evaluated for 1 December 2026. This is a ranked candidate analysis, not proof of train identity or schedule equivalence. Compound route codes are deliberately left for composite multi-trip reconciliation.
