import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const sql = readFileSync(new URL('../db/migrations/0016_journey_and_report_integrity.sql', import.meta.url), 'utf8');

test('journey schema records explicit boarding and terminal timestamps', () => {
  for (const field of ['origin_station_id','destination_station_id','boarding_confirmed_at','arrived_at','cancelled_at']) assert.match(sql, new RegExp(field));
  assert.match(sql, /boarding_confirmed_at IS NULL OR boarding_confirmed_at >= started_at/);
});

test('journey events distinguish user declarations from authorized evidence', () => {
  assert.match(sql, /USER_DECLARATION/);
  assert.match(sql, /AUTHORIZED_DEVICE_LOCATION/);
  assert.match(sql, /OFFICIAL_SOURCE/);
  assert.match(sql, /server_received_at TIMESTAMPTZ NOT NULL DEFAULT now\(\)/);
});

test('carriage reports require a train instance and bounded carriage index', () => {
  assert.match(sql, /report_type = 'CARRIAGE_CROWD' AND train_instance_id IS NOT NULL AND carriage_index BETWEEN 1 AND 12/);
  assert.match(sql, /seat_availability/);
});

test('report idempotency and scoped indexes are present', () => {
  assert.match(sql, /community_reports_user_idempotency_idx/);
  assert.match(sql, /community_reports_train_carriage_current_idx/);
});

test('migration does not introduce raw GPS history or provider-specific RLS assumptions', () => {
  assert.match(sql, /do not add raw GPS history/i);
  assert.match(sql, /RLS and auth-provider policies are intentionally deferred/i);
});
