import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const summary = JSON.parse(fs.readFileSync(path.join(root, 'data/processed/gapeka_2026_kci_operational_overlay_audit.json'), 'utf8'));

test('Phase 10 KCI Annex IV inventory preserves all 1,040 extracted rows', () => {
  assert.equal(summary.base_schedule_summary.extracted_rows, 1040);
  assert.equal(summary.base_schedule_summary.regular_rows, 1016);
  assert.equal(summary.base_schedule_summary.facultative_rows, 24);
  assert.equal(summary.base_schedule_summary.regular_row_gap, 39);
});

test('Phase 10 includes all five KRL corridors without inventing missing rows', () => {
  assert.deepEqual(
    Object.keys(summary.base_schedule_summary.lines).sort(),
    [
      'Commuter Line Bogor',
      'Commuter Line Cikarang',
      'Commuter Line Rangkasbitung',
      'Commuter Line Tangerang',
      'Commuter Line Tanjungpriuk'
    ].sort()
  );
});

test('post-GAPEKA Cikarang changes remain dated overlays', () => {
  const cikarang = summary.overlay_match_audit.filter(x => x.line === 'Commuter Line Cikarang');
  assert.equal(cikarang.length, 2);
  assert.ok(cikarang.every(x => x.status === 'official_operational_overlay'));
  assert.ok(cikarang.every(x => x.base_gapeka_match === false));
});

test('Bogor additions do not receive fabricated train numbers', () => {
  const bogor = summary.overlay_match_audit.find(x => x.line === 'Commuter Line Bogor');
  assert.equal(bogor.train_number, null);
  assert.equal(bogor.status, 'official_operational_overlay');
});
