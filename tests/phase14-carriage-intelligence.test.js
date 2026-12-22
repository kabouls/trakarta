import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeCarriage } from '../src/carriage-intelligence.js';

const now = Date.parse('2026-12-22T07:00:00Z');
const report = (id, reporterId, level, minute, extra = {}) => ({
  id, reporterId, level, reportType: 'CARRIAGE_CROWD', trainInstanceId: 'trip-1', carriageIndex: 3,
  submittedAt: new Date(now - minute * 60000).toISOString(),
  expiresAt: new Date(now + (20-minute) * 60000).toISOString(),
  status: 'VISIBLE', ...extra,
});

test('no report remains unknown and is never interpreted as an empty carriage', () => {
  const result = summarizeCarriage({ reports: [], trainInstanceId: 'trip-1', carriageIndex: 3, now });
  assert.equal(result.state, 'unknown');
  assert.equal(result.crowd.value, null);
  assert.equal(result.seats.value, null);
});

test('carriage summaries exclude train-level, other-carriage, and other-trip reports', () => {
  const reports = [
    report('a','u1',5,2),
    { ...report('b','u2',1,1), reportType:'TRAIN_CROWD' },
    { ...report('c','u3',1,1), carriageIndex:2 },
    { ...report('d','u4',1,1), trainInstanceId:'trip-2' },
  ];
  const result = summarizeCarriage({ reports, trainInstanceId:'trip-1', carriageIndex:3, now });
  assert.equal(result.distinctContributors, 1);
  assert.equal(result.crowd.value, 5);
  assert.equal(result.state, 'limited_sample');
});

test('multiple independent observations preserve crowd and seat dimensions separately', () => {
  const reports = [
    report('a','u1',4,2,{seatAvailability:'SOME'}),
    report('b','u2',5,3,{seatAvailability:'NONE_OBSERVED'}),
  ];
  const result = summarizeCarriage({ reports, trainInstanceId:'trip-1', carriageIndex:3, now });
  assert.equal(result.distinctContributors, 2);
  assert.equal(result.crowd.value, 4.5);
  assert.equal(result.seats.state, 'conflicting');
  assert.equal(result.seats.value, null);
});

test('latest report per contributor wins and aging evidence is labelled', () => {
  const reports = [report('a','u1',5,18), report('b','u1',2,12), report('c','u2',3,14)];
  const result = summarizeCarriage({ reports, trainInstanceId:'trip-1', carriageIndex:3, now });
  assert.equal(result.distinctContributors, 2);
  assert.equal(result.crowd.value, 2.5);
  assert.equal(result.freshness, 'AGING');
});

test('invalid carriage scope is rejected', () => {
  assert.throws(() => summarizeCarriage({ reports:[], trainInstanceId:'trip-1', carriageIndex:0, now }), TypeError);
});
