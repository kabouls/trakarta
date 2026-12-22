import test from 'node:test';
import assert from 'node:assert/strict';
import { getScheduledPosition, interpolateOnPolyline } from '../src/simulation.js';
import { summarizeCrowd, getActiveReports, recommendBoarding } from '../src/community.js';

test('polyline interpolation follows geometry endpoints', () => {
  const line = [{lat: -6.2, lon: 106.8}, {lat: -6.21, lon: 106.81}, {lat: -6.22, lon: 106.82}];
  assert.deepEqual(interpolateOnPolyline(line, 0), line[0]);
  assert.deepEqual(interpolateOnPolyline(line, 1), line[2]);
});

test('scheduled position labels every result as simulated and handles service seconds > 24h', () => {
  const stops = [
    {stationId:'A', arrivalSeconds: 86400 + 60, departureSeconds:86400 + 120},
    {stationId:'B', arrivalSeconds:86400 + 420, departureSeconds:86400 + 480},
  ];
  const geom = [[{lat:-6.2,lon:106.8},{lat:-6.21,lon:106.81}]];
  const result = getScheduledPosition(stops, geom, 86400 + 270);
  assert.equal(result.state, 'between_stops');
  assert.equal(result.source, 'SIMULATED');
  assert.ok(result.position.lat < -6.2);
});

test('missing geometry does not invent a position', () => {
  const stops = [{stationId:'A',departureSeconds:10},{stationId:'B',arrivalSeconds:20}];
  assert.equal(getScheduledPosition(stops, [], 15).state, 'geometry_missing');
});

test('crowd reports expire and deduplicate per reporter', () => {
  const now = Date.parse('2026-12-22T07:00:00Z');
  const reports = [
    {id:'1',reporterId:'u1',level:5,submittedAt:'2026-12-22T06:58:00Z',expiresAt:'2026-12-22T07:10:00Z'},
    {id:'2',reporterId:'u1',level:1,submittedAt:'2026-12-22T06:59:00Z',expiresAt:'2026-12-22T07:10:00Z'},
    {id:'3',reporterId:'u2',level:4,submittedAt:'2026-12-22T06:57:00Z',expiresAt:'2026-12-22T07:10:00Z'},
    {id:'4',reporterId:'u3',level:3,submittedAt:'2026-12-22T06:30:00Z',expiresAt:'2026-12-22T06:45:00Z'},
  ];
  assert.equal(getActiveReports(reports, now).length, 3);
  assert.equal(summarizeCrowd(reports, now).count, 2);
});

test('skip recommendation is withheld when crowd evidence is insufficient', () => {
  const now = Date.parse('2026-12-22T07:00:00Z');
  const result = recommendBoarding([{id:'t1',departureAt:'2026-12-22T07:01:00Z',scheduledArrivalAt:'2026-12-22T07:40:00Z',crowdReports:[]}], now);
  assert.equal(result.decision, 'NO_CLEAR_RECOMMENDATION');
});
