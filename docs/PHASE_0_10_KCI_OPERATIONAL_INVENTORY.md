# Phase 10 — KCI train inventory and operational overlay audit

Date: 22 December 2026

## What was completed
- Rebuilt the KCI-only inventory from the extracted DAOP 1 Annex IV rows.
- Preserved train number, service type, service name, service identity number, route code, operator, distance, departure/arrival endpoints, source page and source ordinal.
- Added a grouped route-pattern inventory by line, route code and regular/facultative class.
- Added an explicit matching audit for the December operational announcements.

## Verified counts
- 1,040 extracted KCI rows.
- 1,016 regular rows.
- 24 facultative rows.
- The source heading declares 1,055 regular rows and 24 facultative rows, leaving 39 regular rows unexplained.
- Five KRL line groups are present: Bogor, Cikarang, Rangkasbitung, Tangerang and Tanjungpriuk.

## Operational overlay reconciliation
- Cikarang trains 5758 and 5750 are not present in the extracted Annex IV DAOP 1 baseline. They remain dated 7 December operational overlays, not synthetic base timetable rows.
- Four Bogor additions announced from 4 December remain one overlay record because KAI did not publish train numbers or complete intermediate stop times in the announcement.
- The December 7 Cikarang formation count (16 SF12 + 9 SF10) is a dated fleet/capacity snapshot, not a train-by-train permanent assignment.
- The 17 December eighth iE305/CLI-225 introduction is a dated fleet event; do not infer its exact Annex III roster identifier.

## Important limits
Annex IV's extracted rows are train-level route/distance/departure-arrival endpoint records. They do not provide intermediate stop arrival/departure times for every station. A full station-by-station KRL timetable cannot be reconstructed from these fields alone. Annex II per-train pages or an authoritative machine-readable stop timetable is still required.

## Files
- `data/processed/gapeka_2026_kci_train_service_inventory.csv`
- `data/processed/gapeka_2026_kci_route_pattern_inventory.csv`
- `data/processed/gapeka_2026_kci_operational_overlay_audit.json`
- `tests/phase10-operational-inventory.test.js`

## Primary source basis
- DJKA decision KP-DJKA 116 Tahun 2026, dated 30 October 2026 and effective 1 December 2026.
- The decision explicitly includes the train journey book (Annex II), rolling-stock support book (Annex III), and train-number/line-capacity/interstation-distance book (Annex IV).
- KAI operational overlay announcements dated 4, 6 and 17 December 2026 are registered in `data/source-register.csv`.
