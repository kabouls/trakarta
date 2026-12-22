# Phase 12 — KCI service catalogue from GAPEKA Annex IV

Date: 22 December 2026

## Delivered

- Generated `data/processed/gapeka_2026_kci_service_catalogue.csv` from the existing extracted Annex IV inventory.
- Preserved each extracted service row, train number, service identity number, line, service class, route code, departure/arrival endpoint times, distance, effective date, PDF page and source ordinal.
- Added a stable catalogue key, route-code endpoint fields, WIB labels and elapsed scheduled duration (including midnight rollover).
- Added a machine-readable limitations summary and a reproducible build script.
- Added tests for row preservation, line totals, service classes, time validity, provenance, non-fabrication of intermediate stops and separation of operational overlays.

## Inventory result

| Line | Extracted rows |
|---|---:|
| Bogor | 386 |
| Cikarang | 299 |
| Rangkasbitung | 206 |
| Tangerang | 124 |
| Tanjungpriuk | 25 |
| **Total** | **1,040** |

Service classes: 1,016 regular and 24 facultative.

## Interpretation rules

1. This catalogue is a structured index of the 1,040 rows already extracted from the official GAPEKA 2026 Annex IV source. It does not resolve the previously documented 39-row discrepancy: the source heading declares 1,055 regular plus 24 facultative services.
2. Route codes are kept as codes. The first and last code tokens are not presented as validated station names until an authoritative code dictionary is available.
3. Annex IV records in this extraction provide route/distance/departure-arrival endpoint data. The catalogue does not invent intermediate stop sequences or station-level times.
4. Dated operational changes, including the 5758/5750 Cikarang extensions and four added Bogor trips, remain separate overlays. They are not merged into the baseline catalogue.
5. The data is a dated GAPEKA snapshot effective 1 December 2026, not a live service-status or train-location feed.
6. GTFS remains reference-only pending redistribution rights and freshness/identity validation.

## Rebuild

```bash
python3 scripts/build_service_catalogue.py
npm test
npm run validate:geo
```

## Validation

Phase 12 focused tests: 5 passed, 0 failed. Full project verification is recorded in `RELEASE_STATUS.json`.

## Source basis

- DJKA, KP-DJKA 116 Tahun 2026, GAPEKA Jawa, effective 1 December 2026; Annex IV extracted KCI inventory already registered as SRC-001/SRC-015.
- KAI public operational update dated 3 December 2026 confirms four additional weekday Bogor trips from 4 December and Cikarang formation optimization. The notice does not supply all train-level details needed to rewrite the Annex IV baseline. See SRC-012.
- The official GAPEKA decision describes Annex I as graphical journey diagrams and Annex IV as train-number/capacity/interstation-distance material. See the official DJKA PDF in SRC-015.

## Remaining blockers

- Reconcile the 39 missing regular rows against the official source extraction.
- Obtain an authoritative route-code-to-station dictionary and service-specific intermediate stop patterns/times.
- Resolve GTFS redistribution permission and source freshness.
- Confirm public-use terms for the official PDF-derived data and any downstream redistribution.
