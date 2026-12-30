import type { CorridorsAsset, RouteId, ScheduleAsset, StationsAsset } from '../data/types.js';

function nearestVertex(merc: number[], mx: number, my: number): { idx: number; d2: number } {
  let bestIdx = 0;
  let bestD2 = Infinity;
  const n = merc.length >> 1;
  for (let i = 0; i < n; i++) {
    const dx = merc[i * 2] - mx;
    const dy = merc[i * 2 + 1] - my;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD2) {
      bestD2 = d2;
      bestIdx = i;
    }
  }
  return { idx: bestIdx, d2: bestD2 };
}

/**
 * Slice the selected train's exact origin -> destination path along the rendered corridor
 * geometry (including Nambo single-track branch and multi-corridor Cikarang loops) so the
 * green dashed candidate trail follows real tracks everywhere with zero straight chords.
 */
export function buildTripTrailMerc(
  tripId: string,
  schedule: ScheduleAsset,
  stations: StationsAsset,
  corridors: CorridorsAsset,
): number[] | null {
  const trip = schedule.trips.find((t) => t.id === tripId);
  if (!trip || trip.s.length < 2) return null;

  const routeId: RouteId = trip.r;
  const stationById = new Map(stations.stations.map((s) => [s.id, s]));
  const routeCorridors = corridors.corridors.filter((c) => c.routeId === routeId);
  const allCorridors = routeCorridors.length > 0 ? routeCorridors : corridors.corridors;
  if (!allCorridors.length) return null;

  const stops = trip.s
    .map((entry) => stationById.get(schedule.stationIds[entry[0]]))
    .filter((s): s is NonNullable<typeof s> => Boolean(s));
  if (stops.length < 2) return null;

  // Fast path: single corridor covers the entire trip cleanly (e.g. Bogor main, Rangkasbitung, Tangerang, TJP)
  const firstSt = stops[0];
  const lastSt = stops[stops.length - 1];
  let bestSingle: { merc: number[]; i0: number; i1: number; score: number } | null = null;
  for (const c of allCorridors) {
    const a = nearestVertex(c.merc, firstSt.mx, firstSt.my);
    const b = nearestVertex(c.merc, lastSt.mx, lastSt.my);
    const score = a.d2 + b.d2;
    if (score < 2e-8 && a.idx !== b.idx) {
      // Verify mid-stop also lies close to this corridor (prevents wrong side of Cikarang loop!)
      const midSt = stops[stops.length >> 1];
      const m = nearestVertex(c.merc, midSt.mx, midSt.my);
      const lo = Math.min(a.idx, b.idx);
      const hi = Math.max(a.idx, b.idx);
      if (m.d2 < 2e-8 && m.idx >= lo - 2 && m.idx <= hi + 2) {
        if (!bestSingle || score < bestSingle.score) {
          bestSingle = { merc: c.merc, i0: a.idx, i1: b.idx, score };
        }
      }
    }
  }

  if (bestSingle) {
    const out: number[] = [];
    if (bestSingle.i0 < bestSingle.i1) {
      for (let i = bestSingle.i0; i <= bestSingle.i1; i++) {
        out.push(bestSingle.merc[i * 2], bestSingle.merc[i * 2 + 1]);
      }
    } else {
      for (let i = bestSingle.i0; i >= bestSingle.i1; i--) {
        out.push(bestSingle.merc[i * 2], bestSingle.merc[i * 2 + 1]);
      }
    }
    return out.length >= 4 ? out : null;
  }

  // Multi-corridor exact slicing (Nambo branch via Citayam, Cikarang loops via Manggarai/Pasar Senen, etc.):
  // slice each consecutive stop-to-stop leg along its exact matching corridor polyline.
  const out: number[] = [];
  const pushUnique = (mx: number, my: number) => {
    const n = out.length;
    if (n >= 2 && Math.hypot(out[n - 2] - mx, out[n - 1] - my) < 1e-9) return;
    out.push(mx, my);
  };

  for (let s = 0; s < stops.length - 1; s++) {
    const stA = stops[s];
    const stB = stops[s + 1];
    let bestLeg: { merc: number[]; i0: number; i1: number; score: number } | null = null;

    for (const c of allCorridors) {
      const a = nearestVertex(c.merc, stA.mx, stA.my);
      const b = nearestVertex(c.merc, stB.mx, stB.my);
      const score = a.d2 + b.d2;
      if (a.idx === b.idx) continue;
      if (!bestLeg || score < bestLeg.score) {
        bestLeg = { merc: c.merc, i0: a.idx, i1: b.idx, score };
      }
    }

    if (bestLeg && bestLeg.score < 4e-8) {
      if (bestLeg.i0 < bestLeg.i1) {
        for (let i = bestLeg.i0; i <= bestLeg.i1; i++) {
          pushUnique(bestLeg.merc[i * 2], bestLeg.merc[i * 2 + 1]);
        }
      } else {
        for (let i = bestLeg.i0; i >= bestLeg.i1; i--) {
          pushUnique(bestLeg.merc[i * 2], bestLeg.merc[i * 2 + 1]);
        }
      }
    } else {
      pushUnique(stA.mx, stA.my);
      pushUnique(stB.mx, stB.my);
    }
  }

  return out.length >= 4 ? out : null;
}

/**
 * Build a continuous Mercator polyline covering the exact legs (fromId -> toId) of a
 * planned multi-mode journey so users can preview the full route on the map before starting.
 */
export function buildJourneyPreviewTrailMerc(
  legs: ReadonlyArray<{ tripId: string; routeId: RouteId; fromId: string; toId: string }>,
  schedule: ScheduleAsset,
  stations: StationsAsset,
  corridors: CorridorsAsset,
): number[] | null {
  if (legs.length === 0) return null;
  const stationById = new Map(stations.stations.map((s) => [s.id, s]));
  const out: number[] = [];
  const pushUnique = (mx: number, my: number) => {
    const n = out.length;
    if (n >= 2 && Math.hypot(out[n - 2] - mx, out[n - 1] - my) < 1e-9) return;
    out.push(mx, my);
  };

  for (const leg of legs) {
    const trip = schedule.trips.find((t) => t.id === leg.tripId);
    const routeCorridors = corridors.corridors.filter((c) => c.routeId === leg.routeId);
    const allCorridors = routeCorridors.length > 0 ? routeCorridors : corridors.corridors;
    let legStops: NonNullable<ReturnType<typeof stationById.get>>[] = [];

    if (trip) {
      const fromIdx = schedule.stationIds.indexOf(leg.fromId);
      const toIdx = schedule.stationIds.indexOf(leg.toId);
      const iO = trip.s.findIndex((s) => s[0] === fromIdx);
      const iD = iO >= 0 ? trip.s.findIndex((s, i) => i > iO && s[0] === toIdx) : -1;
      if (iO >= 0 && iD > iO) {
        legStops = trip.s
          .slice(iO, iD + 1)
          .map((e) => stationById.get(schedule.stationIds[e[0]]))
          .filter((s): s is NonNullable<typeof s> => Boolean(s));
      }
    }
    if (legStops.length < 2) {
      const a = stationById.get(leg.fromId);
      const b = stationById.get(leg.toId);
      if (a && b) legStops = [a, b];
    }

    for (let s = 0; s < legStops.length - 1; s++) {
      const stA = legStops[s];
      const stB = legStops[s + 1];
      let bestSeg: { merc: number[]; i0: number; i1: number; score: number } | null = null;
      for (const c of allCorridors) {
        const a = nearestVertex(c.merc, stA.mx, stA.my);
        const b = nearestVertex(c.merc, stB.mx, stB.my);
        if (a.idx === b.idx) continue;
        const score = a.d2 + b.d2;
        if (!bestSeg || score < bestSeg.score) {
          bestSeg = { merc: c.merc, i0: a.idx, i1: b.idx, score };
        }
      }
      if (bestSeg && bestSeg.score < 4e-8) {
        if (bestSeg.i0 < bestSeg.i1) {
          for (let i = bestSeg.i0; i <= bestSeg.i1; i++) {
            pushUnique(bestSeg.merc[i * 2], bestSeg.merc[i * 2 + 1]);
          }
        } else {
          for (let i = bestSeg.i0; i >= bestSeg.i1; i--) {
            pushUnique(bestSeg.merc[i * 2], bestSeg.merc[i * 2 + 1]);
          }
        }
      } else {
        pushUnique(stA.mx, stA.my);
        pushUnique(stB.mx, stB.my);
      }
    }
  }

  return out.length >= 4 ? out : null;
}
