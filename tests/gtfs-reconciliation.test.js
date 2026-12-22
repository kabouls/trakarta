import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const summary = JSON.parse(fs.readFileSync(path.join(root, 'data/processed/gapeka_2026_gtfs_segment_reconciliation.json'), 'utf8'));
const rows = fs.readFileSync(path.join(root, 'data/processed/gapeka_2026_gtfs_segment_reconciliation.csv'), 'utf8').trim().split(/\r?\n/);

test('segment reconciliation covers every extracted GAPEKA service row', () => {
  assert.equal(summary.source_gapeka_rows, 1040);
  assert.equal(rows.length - 1, 1040);
  assert.equal(Object.values(summary.status_counts).reduce((a, b) => a + b, 0), 1040);
});

test('compound route codes are not silently flattened into single-segment matches', () => {
  assert.equal(summary.status_counts.MULTI_SEGMENT_ROUTE_REQUIRES_COMPOSITE_MATCH, 89);
});

test('reconciliation retains ambiguity and time mismatch as separate statuses', () => {
  assert.equal(summary.status_counts.AMBIGUOUS_TOP_CANDIDATES, 44);
  assert.equal(summary.status_counts.SEGMENT_FOUND_TIME_MISMATCH, 49);
});

test('single-trip GTFS candidates are active on the selected weekday', () => {
  assert.equal(summary.candidate_rows_with_GTFS_service_active_on_effective_date, 951);
});
