# Phase 0.4 — GAPEKA / GTFS segment reconciliation

## Scope

Compared all 1,040 visible DAOP 1 Annex IV rows from DJKA KP-DJKA 116/2026 with the supplied GTFS archive. Unlike the earlier exact `trip_id` crosswalk, this pass uses the ordered station segment encoded in each GAPEKA `route_code`, looks for that segment inside GTFS `stop_times`, and ranks candidates by departure and arrival time difference. Calendar activity was evaluated for 1 December 2026.

## Input coverage

- GAPEKA visible DAOP 1 rows: 1,040.
- GTFS trips: 1,139.
- GTFS stop-time rows: 18,416.
- GTFS effective date evaluated: 2026-12-01 (Tuesday).
- Candidate rows whose GTFS service calendar is active on that date: 951 (the 89 compound rows are not single-trip candidates).

## Results

| Candidate status | Rows |
|---|---:|
| Endpoint times within 2 minutes | 349 |
| Endpoint times within 5 minutes | 282 |
| Endpoint times within 15 minutes | 227 |
| Ambiguous top candidates with equal score | 44 |
| Segment exists but endpoint times differ by more than 15 minutes | 49 |
| Compound route code needs multi-trip/composite matching | 89 |
| **Total** | **1,040** |

The 89 compound rows are concentrated in Cikarang and use route codes with more than two waypoints (for example, paired/loop-style codes). They are deliberately not treated as ordinary single-segment matches. A future composite matcher must establish how the paired train numbers and multiple legs correspond to one or more GTFS trips.

## Interpretation

- 349 rows have a best segment candidate within two minutes at both endpoints. This is strong timetable similarity evidence, not proof of train identity.
- 282 additional rows are within five minutes and 227 additional rows are within fifteen minutes.
- 44 rows have equally ranked top candidates and need disambiguation using intermediate stop times, service identity, or authoritative source information.
- 49 rows have a matching ordered segment but materially different endpoint times; they should not be auto-imported as matched.
- The 89 compound Cikarang route-code rows require a composite multi-trip analysis.

## Limitations

1. GAPEKA train numbers are not assumed to equal GTFS `trip_id`.
2. Candidate match is based on the GAPEKA route-code waypoint segment and its endpoint times; it does not yet compare every intermediate stop time across the whole segment.
3. A time-near match is not proof of service identity, and the GTFS feed may be a different snapshot from the GAPEKA effective date.
4. GTFS calendar activity is checked only against the supplied weekday calendar and exceptions; the feed has no weekend service in its current calendar.
5. GTFS source freshness and redistribution rights remain unverified.
6. The unresolved 39 regular GAPEKA header discrepancy remains unchanged.

## Reproducibility

```bash
python scripts/reconcile_gapeka_gtfs_segments.py --date 2026-12-01
npm test
```

Outputs:
- `data/processed/gapeka_2026_gtfs_segment_reconciliation.csv`
- `data/processed/gapeka_2026_gtfs_segment_reconciliation.json`

No source timetable, official train number, or GTFS row has been modified by this analysis.
