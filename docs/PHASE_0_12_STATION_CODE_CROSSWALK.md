# Phase 12.1 — Station-code crosswalk audit

Date: 22 December 2026

## Result

All 19 distinct route-code tokens found in the extracted KCI Annex IV catalogue have a matching stop ID in the locally archived GTFS reference feed.

- 15 codes have a code/name cross-check in the official DJKA GAPEKA 2026 Annex I textual diagram material reviewed.
- 4 codes remain GTFS ID/name candidates only.
- 0 unmatched route-code tokens.

## Scope and provenance

The route-code tokens were derived from the 1,040-row Annex IV catalogue. Official Annex I text explicitly labels codes such as JAKK, MRI, BOO, DP, BJD and NMO in diagram I-3A; DURI, TANGERANG, PARUNGPANJANG, TIGARAKSA and RANGKASBITUNG in diagram I-1B; and TANJUNGPRIUK in diagram I-2B. The crosswalk records the specific page/diagram reference for each officially cross-checked entry.

The remaining four names and all candidate coordinates are cross-checked against the local third-party GTFS `stops.txt` only. They are not silently promoted to official DJKA station master data. The GTFS archive has no explicit redistribution license in its package and remains internal/reference-only.

## Files

- `data/processed/gapeka_2026_station_code_crosswalk.csv`
- `data/processed/gapeka_2026_station_code_crosswalk_summary.json`
- `scripts/build_station_code_crosswalk.py`
- `tests/phase12-station-code-crosswalk.test.js`

## Important limitations

- A route-code token is not proof of an operational stop on every train using that route code.
- This crosswalk does not create intermediate stop patterns or stop times.
- GTFS-derived coordinates are candidate values, not approved production coordinates.
- The crosswalk is internal pending GTFS rights review and independent station/coordinate validation.

## Primary source

DJKA, KP-DJKA 116 Tahun 2026, GAPEKA Jawa, Annex I diagram pages reviewed: I-1B (PDF p.8), I-2B (PDF p.14), and I-3A (PDF p.19), effective 1 December 2026. Official PDF: https://djka.kemenhub.go.id/uploads/202611/KP%20DJKA%20116%20TAHUN%202026%20GAPEKA%20JAWA.pdf
