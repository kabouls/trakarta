import test from 'node:test';
import assert from 'node:assert/strict';
import {
  startManualJourney, matchBoardingToTrips, estimateManualJourneyPosition,
  confirmManualBoarding, confirmManualArrival, getManualJourneyPrompt, recordManualStationObservation,
} from '../src/manual-journey.js';

const trips = [{
  id: 'trip-1', routeId: 'bogor', direction: 'southbound',
  stops: [
    { stationId: 'MGR', arrivalAt: '2026-12-22T07:00:00+07:00', departureAt: '2026-12-22T07:02:00+07:00' },
    { stationId: 'DPB', arrivalAt: '2026-12-22T07:20:00+07:00', departureAt: '2026-12-22T07:21:00+07:00' },
    { stationId: 'BGR', arrivalAt: '2026-12-22T07:45:00+07:00', departureAt: '2026-12-22T07:46:00+07:00' },
  ],
}];

test('manual journey starts without requesting or requiring location permission', () => {
  const journey = startManualJourney({ originStationId: 'MGR', destinationStationId: 'BGR', startedAt: '2026-12-22T06:55:00+07:00' });
  assert.equal(journey.mode, 'MANUAL_NO_LOCATION');
  assert.equal(journey.status, 'WAITING_AT_ORIGIN');
  assert.equal('gpsConsentAt' in journey, false);
});

test('boarding time matches nearby scheduled departure at declared station', () => {
  const matches = matchBoardingToTrips({ stationId: 'MGR', observedAt: '2026-12-22T07:03:00+07:00', trips });
  assert.equal(matches[0].tripId, 'trip-1');
  assert.equal(matches[0].differenceMinutes, -1);
  assert.equal(matches[0].source, 'SCHEDULE_MATCH_DERIVED');
});

test('boarding match rejects schedule outside configured time window', () => {
  assert.equal(matchBoardingToTrips({ stationId: 'MGR', observedAt: '2026-12-22T07:40:00+07:00', trips }).length, 0);
});

test('position estimate is schedule-derived and labels its limitation', () => {
  const position = estimateManualJourneyPosition({ trip: trips[0], observedAt: '2026-12-22T07:10:00+07:00' });
  assert.equal(position.state, 'between_stops');
  assert.equal(position.source, 'SCHEDULE_ESTIMATE');
  assert.match(position.disclaimer, /bukan posisi aktual/);
});

test('manual boarding and arrival confirmations advance journey state', () => {
  const started = startManualJourney({ originStationId: 'MGR', destinationStationId: 'BGR', startedAt: '2026-12-22T06:55:00+07:00' });
  const matches = matchBoardingToTrips({ stationId: 'MGR', observedAt: '2026-12-22T07:03:00+07:00', trips });
  const boarded = confirmManualBoarding(started, { confirmedAt: '2026-12-22T07:03:00+07:00', stationId: 'MGR', tripId: 'trip-1', candidateMatches: matches });
  assert.equal(boarded.status, 'ONBOARD_UNVERIFIED');
  assert.equal(getManualJourneyPrompt(boarded, { scheduledArrivalAt: '2026-12-22T07:45:00+07:00', now: '2026-12-22T07:41:00+07:00' }).type, 'ARRIVAL_CHECK');
  const arrived = confirmManualArrival(boarded, { confirmedAt: '2026-12-22T07:46:00+07:00', stationId: 'BGR' });
  assert.equal(arrived.status, 'COMPLETED');
});

test('manual journey rejects arrival at a station other than the selected destination', () => {
  const started = startManualJourney({ originStationId: 'MGR', destinationStationId: 'BGR' });
  const boarded = confirmManualBoarding(started, { stationId: 'MGR' });
  assert.throws(() => confirmManualArrival(boarded, { stationId: 'DPB' }), /stasiun tujuan/);
});


test('manual station check-ins are retained as user declarations, not GPS observations', () => {
  const started = startManualJourney({ originStationId: 'MGR', destinationStationId: 'BGR', startedAt: '2026-12-22T06:55:00+07:00' });
  const checkedIn = recordManualStationObservation(started, { stationId: 'MGR', observedAt: '2026-12-22T06:56:00+07:00' });
  assert.equal(checkedIn.observations[0].type, 'CURRENT_STATION_DECLARATION');
  assert.equal(checkedIn.observations[0].evidence, 'USER_DECLARED_STATION');
  assert.equal('coordinates' in checkedIn.observations[0], false);
});
