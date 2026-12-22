# Phase 0.2 — GAPEKA / GTFS Reconciliation

**Audit date:** 22 December 2026 (WIB)
**Decision:** BLOCKED FOR OPERATIONAL TIMETABLE RELEASE — material aggregate discrepancy remains.

## Official references reviewed

1. DJKA, **Keputusan Direktur Jenderal Perkeretaapian KP-DJKA 116 Tahun 2026**, dated 30 October 2026 and effective 1 December 2026. The decision identifies four supporting materials: Lampiran I graphical train paths; Lampiran II train journey book; Lampiran III rolling-stock support book; Lampiran IV train numbering, line capacity, and inter-station distances.

   Official PDF: https://djka.kemenhub.go.id/uploads/202611/KP%20DJKA%20116%20TAHUN%202026%20GAPEKA%20JAWA.pdf

2. KAI, **Perbaikan Terus Dilakukan, KAI Tambah Perjalanan Commuter Line dan Percepat Pengadaan KRL Baru**, 3 December 2026: https://www.kai.id/publikasi/siaran-pers/perbaikan-terus-dilakukan-kai-tambah-perjalanan-commuter-line-dan-percepat-pengadaan-krl-baru

   KAI states that initial GAPEKA 2026 Commuter Line Jabodetabek weekday service increased from 1,065 to 1,079 journeys/day. KAI also announced four additional Bogor Line weekday journeys from 4 December 2026 and Cikarang rolling-stock composition optimization.

## Aggregate comparison

| Dataset / scope | Count | Interpretation |
|---|---:|---|
| GTFS Bogor | 372 | Feed trip records |
| GTFS Cikarang | 361 | Feed trip records |
| GTFS Rangkasbitung | 206 | Feed trip records |
| GTFS Tangerang | 122 | Feed trip records |
| GTFS Tanjung Priok | 64 | Feed trip records |
| **GTFS five Jabodetabek corridors** | **1,125** | Sum of feed trip records |
| GTFS Merak | 14 | Outside initial Jabodetabek core |
| **GTFS all routes** | **1,139** | All feed trip records |
| KAI official initial GAPEKA weekday count | 1,079 | Official operator statement |
| Arithmetic reference after +4 Bogor trips | 1,083 | Derived arithmetic only; not a separately confirmed official total |
| **Difference: GTFS core vs derived reference** | **+42** | Unresolved discrepancy |

### Critical interpretation

The difference of 42 is **not** proof that 42 services are missing or extra. GTFS count is a count of `trips.txt` records under its service calendars. KAI's press-release number is an operational daily service count. We have not established that both counts use identical definitions, scope, direction handling, or treatment of special/duplicate/short-turn services.

Therefore: do not modify GTFS to force its count to match 1,083; do not delete or fabricate trips; do not publish this GTFS as the current operational timetable; preserve the source archive and SHA-256.

## Additional reconciliation findings

- GTFS calendars cover weekdays only; weekend service is absent from this archive.
- 16 special Bogor trips use `SVC_WD_FAK`; this service is removed on 25 December 2026. The meaning of `FAK` is undocumented.
- No `shapes.txt`: no actual rail alignment can be derived from this archive.
- No `feed_info.txt`: no embedded publication timestamp or version.
- DJKA's decision explicitly references the journey book, rolling-stock support book, and train-numbering / capacity / inter-station-distance book. These are the highest-value official documents for trip-level and fleet-level matching.
- KAI's 3 December statement records a post-GAPEKA operational adjustment effective 4 December. The GTFS archive's upstream metadata previously identified in this project predates that adjustment; inclusion has not been proven.

## What this phase established

**Established:** official GAPEKA legal instrument and effective date; KAI's official statement on initial weekday service count and subsequent Bogor additions; a material aggregate discrepancy; and the official supporting annex types needed for deeper reconciliation.

**Not established:** one-to-one mapping between GTFS trip IDs and GAPEKA train numbers; exact trip list after 4 December; weekend service; trainset allocation per trip; individual carriage serial numbers; live positions, cancellations, or delays.

## Next actions

1. Obtain / extract Lampiran II (Buku Perjalanan KA) and Lampiran III (Buku Dukungan Sarana) for relevant Jabodetabek corridors.
2. Obtain / extract Lampiran IV for train numbering and inter-station distances.
3. Build a normalized crosswalk between GTFS `trip_id`, route, station sequence, times, and official train number.
4. Reconcile every candidate trip, not only aggregate counts.
5. Obtain weekend timetable data and operator-issued changes after 4 December.
6. Ask KCI / KAI for feed license and clarification of feed publication/version date.

## Machine-readable outputs

- `data/processed/gapeka_gtfs_comparison.json`
- `data/processed/gapeka_gtfs_route_comparison.csv`
