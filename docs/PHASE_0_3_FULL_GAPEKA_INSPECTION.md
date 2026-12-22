# Phase 0.3 — Full GAPEKA extraction and operational delta audit

**Primary source:** User-provided *KP DJKA 116 TAHUN 2026 GAPEKA JAWA.pdf* (1,887 pages).
**Effective date of base GAPEKA:** 1 December 2026.
**Extraction status:** Annex III trainset and carriage composition tables extracted; Annex IV DAOP 1 service rows extracted; post-effective-date KAI operational adjustments recorded separately.

## 1. Annex III — complete trainset and carriage composition extraction

The Jabodetabek fleet summary on PDF page 1778 reports 98 ready-use trainsets and 1,008 ready-use units. Pages 1779–1786 contain the depot-level trainset roster and per-car composition.

Machine extraction now contains:

- **98 trainset composition rows** (79 × 205JR, 11 × 125CLI, 6 × 225CLI, 2 × 226CLI).
- **1,008 carriage composition rows**, with trainset ID, depot, car order, raw carriage label, technical vehicle code, empty weight, and position/type label.
- Depot carriage totals: BOO 252, DP 266, BUD 268, MRI 222.
- Depot trainset totals: BOO 28, DP 25, BUD 26, MRI 19.

The 98 trainset rows and 1,008 carriage rows reconcile arithmetically with the ready-use summary. They remain an **OFFICIAL_DOCUMENT_SNAPSHOT**, not live operational availability.

### Carriage identifier caveat

The extracted 1,008 rows contain 869 distinct technical vehicle-code strings. 129 code groups appear in more than one trainset composition row (139 repeated occurrences). This may reflect shared/overlapping composition notation or source-table conventions; it has not been validated with KAI. Preserve the trainset context for every occurrence. Do not use `vehicle_technical_code` as a globally unique key, and do not assume each listed composition operates simultaneously.

Files:

- `data/processed/gapeka_2026_trainsets_full.csv`
- `data/processed/gapeka_2026_carriages_full.csv`
- `data/processed/gapeka_2026_carriage_extraction_summary.json`
- `data/processed/gapeka_2026_fleet_availability.csv`

## 2. Annex IV — DAOP 1 service extraction

The DAOP 1 block is on PDF pages 1838–1852. A fixed-layout text extraction produced **1,040 numbered service rows**:

| Line | Extracted rows |
|---|---:|
| Bogor | 386 |
| Cikarang | 299 |
| Rangkasbitung | 206 |
| Tangerang | 124 |
| Tanjung Priok | 25 |
| **Total** | **1,040** |

Service type counts in those rows are 1,016 regular and 24 facultative.

### Material discrepancy — not resolved

The DAOP 1 table heading itself declares **1,055 regular + 24 facultative = 1,079**. The visible numbered rows in the same DAOP 1 block yield **1,016 regular + 24 facultative = 1,040**, leaving **39 regular rows unaccounted for**. The separate 70-row Commuter Line BST table immediately before DAOP 1 is classified as intercity and has its own heading; it was not silently added to DAOP 1.

This is a source/document inconsistency or a limitation in the extracted representation. The dataset intentionally preserves the 1,040 visible rows and records the 39-row discrepancy. No synthetic train numbers or trips are created to force the count to 1,079.

File: `data/processed/gapeka_2026_daop1_services.csv`.

## 3. GTFS crosswalk — preliminary only

The uploaded GTFS contains 1,139 trip records: 1,125 across the five Jabodetabek corridors and 14 Merak records. Exact `trip_id` matching against the extracted GAPEKA train number yields 297 exact ID-and-route matches and 743 rows without an exact trip-ID match.

Exact IDs are only candidate links. They do not prove equivalence. Remaining work is to compare direction, stop sequence, stop times, service calendar, and effective date. The current GTFS calendar is weekday-only; it must not be presented as complete weekend coverage.

Files:

- `data/processed/gapeka_2026_gtfs_trip_crosswalk.csv`
- `data/processed/gapeka_2026_daop1_extraction_summary.json`
- Existing GTFS audit files in `data/processed/`.

## 4. KAI operational adjustments after 1 December

The base GAPEKA must be kept separate from subsequent operational changes.

- **From 4 December 2026:** KAI announced four additional weekday Bogor Line journeys: Bogor–Jakarta Kota (15:46), Jakarta Kota–Bogor (17:28), Manggarai–Bogor (19:10), and Bogor–Tebet (20:25). The cited announcement does not supply train numbers or full stop-by-stop times; these fields remain blank.
- **From 4 December 2026:** Cikarang Line formation deployment was optimized toward SF10/SF12; eight-car operation was limited to at most two formations. This is a capacity change, not a frequency change.
- **From 7 December 2026:** KA 5758 (Manggarai 18:05 → Cikarang 18:55) and KA 5750 (Manggarai 18:23 → Cikarang 19:13) were extended from Manggarai to Cikarang.
- **From 7 December 2026:** all morning departures from Cikarang were assigned SF12 formations. This changes capacity, not frequency.
- **17 December 2026:** KAI announced the eighth KRL INKA iE305/CLI-225 trainset entered service in SF12 on Bogor Line. The announcement does not identify which exact Annex III trainset code it corresponds to, so no code is assigned in this dataset.

These are stored as separate dated deltas in `data/processed/gapeka_2026_operational_adjustments.csv`. Do not add the two extended services as new trains if they already exist in the base timetable; the adjustment changes their relation/terminal.

Official KAI sources:

- 3 December 2026: https://www.kai.id/publikasi/siaran-pers/perbaikan-terus-dilakukan-kai-tambah-perjalanan-commuter-line-dan-percepat-pengadaan-krl-baru
- 5 December 2026: https://www.kai.id/publikasi/artikel-berita/kai-tambah-perjalanan-dan-kapasitas-krl-untuk-atasi-kepadatan-commuter-line-jabodetabek
- 6 December 2026: https://www.kai.id/publikasi/artikel-berita/kai-perkuat-layanan-commuter-line-cikarang-tambah-kapasitas-dan-perpanjang-dua-perjalanan
- 17 December 2026: https://www.kai.id/publikasi/siaran-pers/tingkatkan-kapasitas-angkut-bogor-line-kai-operasikan-krl-inka-rangkaian-kedelapan
- 17 December 2026: https://www.kai.id/publikasi/siaran-pers/tingkatkan-kapasitas-angkut-bogor-line-kai-operasikan-krl-inka-rangkaian-kedelapan

## 5. What this data does and does not support

Supported:

- Searchable official base timetable records as extracted from Annex IV.
- Trainset and carriage composition references from Annex III.
- Fleet capacity metadata (seated/standing) for each listed trainset.
- Dated operational adjustment annotations with explicit provenance.

Not supported yet:

- Live train positions, GPS, delays, or current formation assignment.
- Complete 1,079-row DAOP 1 service dataset until the 39-row discrepancy is resolved.
- A fully reconciled GTFS-to-GAPEKA trip map.
- Weekend timetable completeness.
- Global uniqueness of technical carriage codes.
- Trainset-to-service assignments.

## 6. User input required to close the remaining source blockers

The next blocking inputs are external source clarifications, not product preferences:

1. A KAI/KCI-issued machine-readable or revised DAOP 1 service list that explains the 39 regular rows absent from the visible Annex IV table, or confirmation that the heading count is erroneous.
2. Confirmation whether repeated carriage technical codes across multiple trainset composition rows are intentional (e.g. alternative/overlapping compositions) or extraction/source errors.
3. Permission/licensing terms for redistributing the uploaded GTFS feed and any extracted official timetable/fleet data in a public app. Public availability alone is not proof of redistribution rights.

Until then, keep these datasets as provenance-tagged research artifacts and do not publish them as a complete live timetable or unique fleet registry.
