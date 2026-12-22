/**
 * Schedule-based KRL movement simulation.
 * Input times are GTFS service-day seconds (may exceed 86,400).
 * This module never claims to produce GPS/live positions.
 */

export function interpolateOnPolyline(points, fraction) {
  if (!Array.isArray(points) || points.length < 2) return null;
  const f = Math.max(0, Math.min(1, fraction));
  const distances = [];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const d = haversineMeters(points[i - 1], points[i]);
    distances.push(d);
    total += d;
  }
  if (total === 0) return { lat: points[0].lat, lon: points[0].lon };
  const target = total * f;
  let traversed = 0;
  for (let i = 0; i < distances.length; i++) {
    const segment = distances[i];
    if (traversed + segment >= target || i === distances.length - 1) {
      const local = segment === 0 ? 0 : (target - traversed) / segment;
      return {
        lat: points[i].lat + (points[i + 1].lat - points[i].lat) * local,
        lon: points[i].lon + (points[i + 1].lon - points[i].lon) * local,
      };
    }
    traversed += segment;
  }
  return { ...points.at(-1) };
}

function haversineMeters(a, b) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const lat1 = a.lat * rad;
  const lat2 = b.lat * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/**
 * @param {Array<{arrivalSeconds:number|null,departureSeconds:number|null,stationId:string}>} stops
 * @param {Array<Array<{lat:number,lon:number}>>} legGeometries One polyline per adjacent stop pair.
 * @param {number} serviceSeconds Seconds since GTFS service-day midnight; can exceed 86400.
 */
export function getScheduledPosition(stops, legGeometries, serviceSeconds) {
  if (!Array.isArray(stops) || stops.length < 2) return { state: 'invalid_trip', source: 'SIMULATED' };
  const firstDeparture = stops[0].departureSeconds ?? stops[0].arrivalSeconds;
  const lastArrival = stops.at(-1).arrivalSeconds ?? stops.at(-1).departureSeconds;
  if (!Number.isFinite(firstDeparture) || !Number.isFinite(lastArrival)) {
    return { state: 'invalid_timetable', source: 'SIMULATED' };
  }
  if (serviceSeconds < firstDeparture) return { state: 'not_started', source: 'SIMULATED' };
  if (serviceSeconds > lastArrival) return { state: 'completed', source: 'SIMULATED' };

  for (let i = 0; i < stops.length - 1; i++) {
    const current = stops[i];
    const next = stops[i + 1];
    const depart = current.departureSeconds ?? current.arrivalSeconds;
    const arrive = next.arrivalSeconds ?? next.departureSeconds;
    if (!Number.isFinite(depart) || !Number.isFinite(arrive) || arrive < depart) {
      return { state: 'invalid_timetable', source: 'SIMULATED' };
    }
    if (serviceSeconds >= depart && serviceSeconds <= arrive) {
      const geometry = legGeometries?.[i];
      if (!Array.isArray(geometry) || geometry.length < 2) {
        return { state: 'geometry_missing', fromStationId: current.stationId, toStationId: next.stationId, source: 'SIMULATED' };
      }
      const fraction = arrive === depart ? 1 : (serviceSeconds - depart) / (arrive - depart);
      const position = interpolateOnPolyline(geometry, fraction);
      return {
        state: serviceSeconds === depart ? 'departing' : serviceSeconds === arrive ? 'arriving' : 'between_stops',
        fromStationId: current.stationId,
        toStationId: next.stationId,
        progress: fraction,
        position,
        source: 'SIMULATED',
      };
    }
    const arrivalAtCurrent = current.arrivalSeconds;
    if (Number.isFinite(arrivalAtCurrent) && serviceSeconds >= arrivalAtCurrent && serviceSeconds < depart) {
      return { state: 'at_station', stationId: current.stationId, source: 'SIMULATED' };
    }
  }
  const finalStop = stops.at(-1);
  return { state: 'at_station', stationId: finalStop.stationId, source: 'SIMULATED' };
}
