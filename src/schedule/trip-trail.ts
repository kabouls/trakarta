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
