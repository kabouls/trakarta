/**
 * GPS-free journey observations. These are user declarations matched against
 * timetable data; they are never proof of physical presence or train occupancy.
 */

const validDate = (value) => Number.isFinite(Date.parse(value));

export function startManualJourney({ originStationId, destinationStationId, startedAt = new Date().toISOString() }) {
  if (!originStationId || !destinationStationId) throw new TypeError('Stasiun asal dan tujuan wajib dipilih.');
  if (originStationId === destinationStationId) throw new RangeError('Stasiun asal dan tujuan harus berbeda.');
  if (!validDate(startedAt)) throw new TypeError('Waktu mulai tidak valid.');
  return {
    mode: 'MANUAL_NO_LOCATION',
    status: 'WAITING_AT_ORIGIN',
    originStationId,
    destinationStationId,
    startedAt: new Date(startedAt).toISOString(),
    boardingConfirmedAt: null,
    arrivalConfirmedAt: null,
    selectedTripId: null,
    observations: [],
  };
}

/**
 * Match a user-confirmed boarding time to scheduled departures at the
 * declared station. Candidate stops must use ISO timestamps with timezone.
 */
export function matchBoardingToTrips({ stationId, observedAt, trips, maxDifferenceMinutes = 20 }) {
  if (!stationId || !validDate(observedAt) || !Array.isArray(trips)) {
    throw new TypeError('Stasiun, waktu observasi, dan daftar perjalanan wajib valid.');
  }
  const observedMs = Date.parse(observedAt);
  const matches = [];
  for (const trip of trips) {
    for (const stop of trip.stops || []) {
      if (stop.stationId !== stationId || !validDate(stop.departureAt)) continue;
      const differenceMinutes = (Date.parse(stop.departureAt) - observedMs) / 60000;
      if (Math.abs(differenceMinutes) <= maxDifferenceMinutes) {
        matches.push({
          tripId: trip.id,
          routeId: trip.routeId ?? null,
          direction: trip.direction ?? null,
          scheduledDepartureAt: new Date(stop.departureAt).toISOString(),
          observedAt: new Date(observedAt).toISOString(),
          differenceMinutes: Math.round(differenceMinutes * 10) / 10,
          source: 'SCHEDULE_MATCH_DERIVED',
          evidence: 'USER_CONFIRMED_BOARDED',
        });
      }
    }
  }
  return matches.sort((a, b) => Math.abs(a.differenceMinutes) - Math.abs(b.differenceMinutes));
}

/**
 * Estimate the schedule-relative segment for a selected trip at an observation
 * time. This is a timetable estimate, not a live position or GPS fix.
 */
export function estimateManualJourneyPosition({ trip, observedAt }) {
  if (!trip || !Array.isArray(trip.stops) || trip.stops.length < 2 || !validDate(observedAt)) {
    return { state: 'insufficient_schedule_data', source: 'DERIVED', evidence: 'UNCONFIRMED' };
  }
  const time = Date.parse(observedAt);
  const stops = trip.stops;
  const firstDeparture = Date.parse(stops[0].departureAt || stops[0].arrivalAt);
  const lastArrival = Date.parse(stops.at(-1).arrivalAt || stops.at(-1).departureAt);
  if (!Number.isFinite(firstDeparture) || !Number.isFinite(lastArrival)) {
    return { state: 'insufficient_schedule_data', source: 'DERIVED', evidence: 'UNCONFIRMED' };
  }
  if (time < firstDeparture) return { state: 'before_departure', stationId: stops[0].stationId, source: 'SCHEDULE_ESTIMATE', evidence: 'TRIP_MATCH_SUPPORTED' };
  if (time > lastArrival) return { state: 'after_scheduled_arrival', stationId: stops.at(-1).stationId, source: 'SCHEDULE_ESTIMATE', evidence: 'TRIP_MATCH_SUPPORTED' };
  for (let i = 0; i < stops.length - 1; i++) {
    const departure = Date.parse(stops[i].departureAt || stops[i].arrivalAt);
    const arrival = Date.parse(stops[i + 1].arrivalAt || stops[i + 1].departureAt);
    if (Number.isFinite(departure) && Number.isFinite(arrival) && time >= departure && time <= arrival) {
      const duration = arrival - departure;
      const progress = duration > 0 ? Math.max(0, Math.min(1, (time - departure) / duration)) : null;
      return {
        state: 'between_stops',
        fromStationId: stops[i].stationId,
        toStationId: stops[i + 1].stationId,
        scheduledProgress: progress,
        source: 'SCHEDULE_ESTIMATE',
        evidence: 'TRIP_MATCH_SUPPORTED',
        disclaimer: 'Estimasi berdasarkan jadwal, bukan posisi aktual kereta.',
      };
    }
    const nextArrival = Date.parse(stops[i + 1].arrivalAt);
    const nextDeparture = Date.parse(stops[i + 1].departureAt);
    if (Number.isFinite(nextArrival) && Number.isFinite(nextDeparture) && time > nextArrival && time < nextDeparture) {
      return { state: 'at_scheduled_station', stationId: stops[i + 1].stationId, source: 'SCHEDULE_ESTIMATE', evidence: 'TRIP_MATCH_SUPPORTED' };
    }
  }
  return { state: 'schedule_gap', source: 'DERIVED', evidence: 'UNCONFIRMED' };
}

export function confirmManualBoarding(journey, { confirmedAt = new Date().toISOString(), stationId, tripId = null, candidateMatches = [] }) {
  if (!journey || journey.mode !== 'MANUAL_NO_LOCATION' || journey.status !== 'WAITING_AT_ORIGIN') {
    throw new Error('Perjalanan tidak sedang menunggu konfirmasi naik.');
  }
  if (!validDate(confirmedAt) || stationId !== journey.originStationId) throw new Error('Konfirmasi harus menggunakan waktu valid dan stasiun asal yang dipilih.');
  const match = tripId ? candidateMatches.find((item) => item.tripId === tripId) : null;
  return {
    ...journey,
    status: 'ONBOARD_UNVERIFIED',
    boardingConfirmedAt: new Date(confirmedAt).toISOString(),
    selectedTripId: match?.tripId ?? null,
    observations: [...journey.observations, {
      type: 'BOARDING_CONFIRMATION', stationId, observedAt: new Date(confirmedAt).toISOString(),
      source: 'COMMUNITY_USER_DECLARATION', evidence: 'USER_CONFIRMED_BOARDED',
      tripMatch: match ?? null,
    }],
  };
}

export function confirmManualArrival(journey, { confirmedAt = new Date().toISOString(), stationId }) {
  if (!journey || journey.mode !== 'MANUAL_NO_LOCATION' || journey.status !== 'ONBOARD_UNVERIFIED') {
    throw new Error('Tidak ada perjalanan aktif yang menunggu konfirmasi tiba.');
  }
  if (!validDate(confirmedAt) || stationId !== journey.destinationStationId) throw new Error('Konfirmasi tiba harus sesuai stasiun tujuan.');
  return {
    ...journey,
    status: 'COMPLETED',
    arrivalConfirmedAt: new Date(confirmedAt).toISOString(),
    observations: [...journey.observations, {
      type: 'ARRIVAL_CONFIRMATION', stationId, observedAt: new Date(confirmedAt).toISOString(),
      source: 'COMMUNITY_USER_DECLARATION', evidence: 'USER_CONFIRMED_ARRIVAL',
    }],
  };
}

/** Suggested prompt state; caller schedules notifications using the trip's timetable. */
export function getManualJourneyPrompt(journey, { scheduledArrivalAt, now = new Date().toISOString() } = {}) {
  if (!journey || journey.mode !== 'MANUAL_NO_LOCATION') return null;
  if (journey.status === 'WAITING_AT_ORIGIN') return { type: 'BOARDING_CHECK', stationId: journey.originStationId };
  if (journey.status === 'ONBOARD_UNVERIFIED' && validDate(scheduledArrivalAt) && validDate(now)) {
    const minutesUntil = (Date.parse(scheduledArrivalAt) - Date.parse(now)) / 60000;
    if (minutesUntil <= 5 && minutesUntil >= -10) return { type: 'ARRIVAL_CHECK', stationId: journey.destinationStationId };
  }
  return null;
}

/** Record a user-declared station touchpoint without using device location. */
export function recordManualStationObservation(journey, { stationId, observedAt = new Date().toISOString(), intermediate = false }) {
  if (!journey || journey.mode !== 'MANUAL_NO_LOCATION' || !['WAITING_AT_ORIGIN', 'ONBOARD_UNVERIFIED'].includes(journey.status)) {
    throw new Error('Tidak ada perjalanan manual aktif.');
  }
  if (!stationId || !validDate(observedAt)) throw new TypeError('Stasiun dan waktu observasi wajib valid.');
  const type = intermediate ? 'INTERMEDIATE_STATION_CONFIRMATION' : 'CURRENT_STATION_DECLARATION';
  return {
    ...journey,
    observations: [...journey.observations, {
      type, stationId, observedAt: new Date(observedAt).toISOString(),
      source: 'COMMUNITY_USER_DECLARATION', evidence: 'USER_DECLARED_STATION',
    }],
  };
}
