# GAPEKA extraction scripts

The committed CSV/JSON artifacts are the current extracted results. The original 61 MB GAPEKA PDF is intentionally not bundled in this repository.

Re-extraction requires Python 3, Poppler `pdftotext`, and the source PDF supplied by the project owner. Run from the repository root:

```bash
python scripts/extract_gapeka_annex_iv.py --pdf "/path/to/KP DJKA 116 TAHUN 2026 GAPEKA JAWA.pdf"
python scripts/extract_gapeka_annex_iii.py --pdf "/path/to/KP DJKA 116 TAHUN 2026 GAPEKA JAWA.pdf"
```

The scripts fail closed if expected row counts change. A changed count must be investigated against the source PDF before replacing committed data. Annex IV's known 39-row discrepancy is explicitly retained rather than fabricated away.

## GTFS segment reconciliation

Run from the repository root:

```bash
python scripts/reconcile_gapeka_gtfs_segments.py --date 2026-12-01
```

The script compares the ordered GAPEKA route-code segment with matching stop IDs in GTFS `stop_times`, then ranks candidates by the combined difference between departure and arrival times. Compound route codes with more than two waypoints are flagged for composite matching rather than flattened into a misleading single-trip match. The output is candidate evidence only; it does not establish identity or official schedule equivalence.
