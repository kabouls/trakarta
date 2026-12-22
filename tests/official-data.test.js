import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const data = join(here, '..', 'data', 'processed');
const lines = (name) => readFileSync(join(data, name), 'utf8').trim().split(/\r?\n/);

test('GAPEKA DAOP 1 extraction preserves 1,040 visible source rows and 39-row header discrepancy', () => {
  const rows = lines('gapeka_2026_daop1_services.csv');
  assert.equal(rows.length - 1, 1040);
  const summary = JSON.parse(readFileSync(join(data, 'gapeka_2026_daop1_extraction_summary.json'), 'utf8'));
  assert.equal(summary.annex_iv.extracted_regular, 1016);
  assert.equal(summary.annex_iv.extracted_facultative, 24);
  assert.equal(summary.annex_iv.regular_count_variance_vs_header, -39);
});

test('GAPEKA fleet extraction contains 98 trainsets and 1,008 carriage composition rows', () => {
  assert.equal(lines('gapeka_2026_trainsets_full.csv').length - 1, 98);
  assert.equal(lines('gapeka_2026_carriages_full.csv').length - 1, 1008);
  const summary = JSON.parse(readFileSync(join(data, 'gapeka_2026_carriage_extraction_summary.json'), 'utf8'));
  assert.equal(summary.trainsets, 98);
  assert.equal(summary.carriage_rows, 1008);
  assert.ok(summary.duplicate_vehicle_code_groups > 0);
});

test('operational changes remain a separate delta dataset with no invented Bogor train numbers', () => {
  const rows = lines('gapeka_2026_operational_adjustments.csv');
  assert.equal(rows.length - 1, 8);
  const bogorAdds = rows.filter((r) => r.includes('ADDITIONAL_WEEKDAY_TRIP'));
  assert.equal(bogorAdds.length, 4);
  for (const row of bogorAdds) assert.match(row, /,Bogor,,/);
});

test('fleet migration does not impose global uniqueness on repeated carriage technical codes', () => {
  const migration = readFileSync(join(here, '..', 'db', 'migrations', '002_fleet_provenance_and_carriage_intelligence.sql'), 'utf8');
  assert.match(migration, /CREATE INDEX car_units_serial_idx/);
  assert.doesNotMatch(migration, /CREATE UNIQUE INDEX car_units_serial_unique/);
});
