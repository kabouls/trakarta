import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const evaluation = readFileSync(new URL('../docs/PHASE_0_19_DEPLOYMENT_PROVIDER_EVALUATION.md', import.meta.url), 'utf8');
const checklist = readFileSync(new URL('../docs/PHASE_0_19_DEPLOYMENT_READINESS_CHECKLIST.md', import.meta.url), 'utf8');
const status = JSON.parse(readFileSync(new URL('../RELEASE_STATUS.json', import.meta.url), 'utf8'));

test('provider recommendation preserves PostGIS architecture and records tradeoffs', () => {
  assert.match(evaluation, /Supabase Free/);
  assert.match(evaluation, /Cloudflare D1/);
  assert.match(evaluation, /PostGIS/);
  assert.match(evaluation, /pause after inactivity/);
  assert.match(evaluation, /No automatic backups on Free/);
});

test('cost safety forbids automatic paid upgrade and unbounded retries', () => {
  assert.match(evaluation, /do not add a payment method or upgrade plan/i);
  assert.match(evaluation, /never queue unbounded retries/i);
});

test('deployment remains blocked until owner approval and external data rights close', () => {
  assert.match(checklist, /Owner creates\/authorizes Supabase/);
  assert.match(checklist, /GTFS redistribution permission/);
  assert.match(checklist, /39 GAPEKA regular rows/);
  assert.equal(status.deployment_status, 'NOT_PROVISIONED_OWNER_APPROVAL_REQUIRED');
});
