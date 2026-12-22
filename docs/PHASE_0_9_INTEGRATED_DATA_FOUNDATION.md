# Phase 9 — Integrated data foundation and reproducible QA

Date: 22 December 2026

## What changed
- Consolidated the Phase 0.4 product/data foundation with geospatial artifacts from Phases 1–8.
- Added a geospatial manifest with byte sizes and SHA-256 checksums.
- Added a reproducible GeoJSON structural validator.
- Kept official schedule/fleet snapshots, OSM geometry candidates, and derived research paths in distinct layers.
- Kept 2024 route-map sequences and provisional GAPEKA corridor sequences out of canonical service-stop data.

## Verification
The existing Node test suite was run from the Phase 0.4 project snapshot:
- 27 tests passed
- 0 failed

The GeoJSON validator checks JSON validity, FeatureCollection structure, geometry presence, and WGS84 coordinate bounds. Passing this validator does not prove railway topology, current operation, licensing, or station identity.

## Key source and model boundaries
1. GAPEKA 2026 is effective 1 December 2026. DJKA's decision explicitly includes the graphic, train journey book, rolling-stock support book, and train numbering/line capacity/interstation distance appendices.
2. KAI operational changes after the GAPEKA effective date remain separate, dated overlays.
3. The Annex IV DAOP 1 extracted list contains 1,040 visible rows while its heading declares 1,055 regular + 24 facultative. The 39-row regular discrepancy remains unresolved.
4. The GTFS-to-GAPEKA mapping is candidate evidence only; GTFS source freshness and redistribution rights remain unverified.
5. OSM geometries and station centroids are research candidates. OSM ODbL attribution/share-alike implications must be reviewed before distributing a derived database.
6. Geometric shortest paths are not train movements. Switches, grade separation, directionality, operating permissions and route-specific service patterns are not represented.

## Commands
```bash
npm test
python3 scripts/validate_geospatial.py
```

## Not production-ready
No production live-location feed, authoritative current stop-pattern API, confirmed track-switch graph, weekend-complete public timetable, or redistribution permission has been established. Do not present simulated positions as live GPS or use geometry-only paths for passenger ETA.

## Operational updates checked through 17 December 2026

- KAI reported 1,079 weekday Commuter Line trips at the start of GAPEKA 2026. This aggregate supports the timetable header count but does not identify the 39 missing extracted service rows.
- Four additional weekday Bogor Line journeys were announced effective 4 December; the release provides only origin/destination and one departure time per journey, not full stop-time rows.
- Two Cikarang services (5758 and 5750) were extended from Manggarai to Cikarang effective 7 December; these are relation changes, not newly counted trains.
- On 17 December, the eighth INKA iE305/CLI-225 trainset entered Bogor Line service in SF12. The public release does not identify the corresponding Annex III roster code.

See `data/processed/official_operational_updates_2026-12.csv`. The updates remain separate from the base GAPEKA snapshot.
