import {
  matchesRouteFilter,
  ROUTE_ORDER,
  SPINE_POINT_STRIDE,
  TRAIN_POSE_STRIDE,
  TRAIN_SPINE_HALF_SPAN_M,
  TRAIN_SPINE_SAMPLES,
  type ActiveTrainMeta,
  type CompactTrip,
  type CorridorsAsset,
  type CorridorFeature,
  type RouteFilterSpec,
  type RouteId,
  type ScheduleAsset,
  type SimulationFrame,
  type StationInfo,
  type StationsAsset,
} from '../data/types.js';

const ACTIVE_WINDOW_SECONDS = 45 * 60;
/** Max terminus turnaround layover (45 min) for chaining an arriving trainset to its next outbound trip */
const MAX_TURNAROUND_LAYOVER_SEC = 45 * 60;
const METERS_TO_MERC = 1 / 40075016.685; // near Jakarta (-6.2 deg lat, cos ~ 0.994)

const ROUTE_INDEX: Record<RouteId, number> = {
  BOGOR: 0,
  CIKARANG: 1,
  RANGKASBITUNG: 2,
  TANGERANG: 3,
  TANJUNGPRIUK: 4,
  BASOETTA: 5,
  MRT_NS: 6,
  LRT_CB: 7,
  LRT_BK: 8,
  LRT_JKT: 9,
};

interface StationProjection {
  corridorIdx: number;
  vertexIdx: number;
  distSq: number;
  cumM: number;
}

interface PathView {
  merc: number[];
  cumM: number[];
  singleTrack: boolean;
}

interface ResolvedHop {
  path: PathView;
  fromM: number;
  toM: number;
}

/**
 * Whole-trip stitched C1-smooth Cubic Hermite spine from origin to destination
 * with 180m terminal heading extensions on both ends so trains never clamp or
 * wiggle across intermediate stations or polyline vertices.
 */
interface TripSpine {
  merc: Float64Array;
  tx: Float64Array;
  ty: Float64Array;
  segMercLen: Float64Array;
  cumM: Float64Array;
  stopCumM: Float64Array;
  singleTrackAtStop: Uint8Array;
}

function smoothKinematics(frac: number): number {
  if (frac <= 0) return 0;
  if (frac >= 1) return 1;
  const smooth = frac * frac * (3 - 2 * frac);
  return 0.65 * frac + 0.35 * smooth;
}

function samplePathAtMeters(
  path: PathView,
  targetM: number,
  forward: boolean,
): { mx: number; my: number; bearingRad: number } {
  const cum = path.cumM;
  const merc = path.merc;
  const n = cum.length;
  if (n < 2) {
    return { mx: merc[0] ?? 0, my: merc[1] ?? 0, bearingRad: 0 };
  }

  const clamped = Math.max(0, Math.min(cum[n - 1], targetM));
  let lo = 0;
  let hi = n - 2;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (cum[mid] <= clamped) lo = mid;
    else hi = mid - 1;
  }

  const segLen = Math.max(1e-6, cum[lo + 1] - cum[lo]);
  const f = Math.max(0, Math.min(1, (clamped - cum[lo]) / segLen));
  const x0 = merc[lo * 2];
  const y0 = merc[lo * 2 + 1];
  const x1 = merc[(lo + 1) * 2];
  const y1 = merc[(lo + 1) * 2 + 1];

  const mx = x0 + (x1 - x0) * f;
  const my = y0 + (y1 - y0) * f;
  const dx = forward ? x1 - x0 : x0 - x1;
  const dy = forward ? y1 - y0 : y0 - y1;
  return { mx, my, bearingRad: Math.atan2(dy, dx) };
}

function appendSlice(
  outMerc: number[],
  outCum: number[],
  src: PathView,
  startM: number,
  endM: number,
  baseOffsetM: number,
): number {
  const forward = endM >= startM;
  const loM = Math.min(startM, endM);
  const hiM = Math.max(startM, endM);
  const n = src.cumM.length;
  const pts: { mx: number; my: number; d: number }[] = [];

  const sPt = samplePathAtMeters(src, startM, forward);
  pts.push({ mx: sPt.mx, my: sPt.my, d: 0 });

  if (forward) {
    for (let i = 0; i < n; i++) {
      const m = src.cumM[i];
      if (m > loM && m < hiM) {
        pts.push({ mx: src.merc[i * 2], my: src.merc[i * 2 + 1], d: m - startM });
      }
    }
  } else {
    for (let i = n - 1; i >= 0; i--) {
      const m = src.cumM[i];
      if (m > loM && m < hiM) {
        pts.push({ mx: src.merc[i * 2], my: src.merc[i * 2 + 1], d: startM - m });
      }
    }
  }

  const ePt = samplePathAtMeters(src, endM, forward);
  pts.push({ mx: ePt.mx, my: ePt.my, d: Math.abs(endM - startM) });

  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const absD = baseOffsetM + p.d;
    if (outCum.length > 0 && absD <= outCum[outCum.length - 1] + 0.35) continue;
    outMerc.push(p.mx, p.my);
    outCum.push(absD);
  }
  return baseOffsetM + Math.abs(endM - startM);
}

/**
 * Evaluate C1-smooth Cubic Hermite position & analytical unit tangent along a TripSpine.
 * Both position and tangent are continuous across every vertex (zero step-jumps).
 */
function sampleTripSpine(spine: TripSpine, targetM: number): { mx: number; my: number; dx: number; dy: number } {
  const cum = spine.cumM;
  const n = cum.length;
  if (n < 2) {
    return { mx: spine.merc[0] ?? 0, my: spine.merc[1] ?? 0, dx: 1, dy: 0 };
  }

  const clamped = Math.max(0, Math.min(cum[n - 1], targetM));
  let lo = 0;
  let hi = n - 2;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (cum[mid] <= clamped) lo = mid;
    else hi = mid - 1;
  }

  const segM = Math.max(1e-6, cum[lo + 1] - cum[lo]);
  const f = Math.max(0, Math.min(1, (clamped - cum[lo]) / segM));
  const f2 = f * f;
  const f3 = f2 * f;

  const x0 = spine.merc[lo * 2];
  const y0 = spine.merc[lo * 2 + 1];
  const x1 = spine.merc[(lo + 1) * 2];
  const y1 = spine.merc[(lo + 1) * 2 + 1];
  const L = spine.segMercLen[lo];
  const m0x = spine.tx[lo] * L;
  const m0y = spine.ty[lo] * L;
  const m1x = spine.tx[lo + 1] * L;
  const m1y = spine.ty[lo + 1] * L;

  const h00 = 2 * f3 - 3 * f2 + 1;
  const h10 = f3 - 2 * f2 + f;
  const h01 = -2 * f3 + 3 * f2;
  const h11 = f3 - f2;

  const mx = h00 * x0 + h10 * m0x + h01 * x1 + h11 * m1x;
  const my = h00 * y0 + h10 * m0y + h01 * y1 + h11 * m1y;

  const dh00 = 6 * f2 - 6 * f;
  const dh10 = 3 * f2 - 4 * f + 1;
  const dh01 = -6 * f2 + 6 * f;
  const dh11 = 3 * f2 - 2 * f;

  const rdx = dh00 * x0 + dh10 * m0x + dh01 * x1 + dh11 * m1x;
  const rdy = dh00 * y0 + dh10 * m0y + dh01 * y1 + dh11 * m1y;
  const rl = Math.hypot(rdx, rdy);
  if (rl > 1e-12) {
    return { mx, my, dx: rdx / rl, dy: rdy / rl };
  }
  return { mx, my, dx: spine.tx[lo], dy: spine.ty[lo] };
}

export class ScheduleEngine {
  private corridors: CorridorFeature[];
  private stations: StationInfo[];
  private stationById: Map<string, StationInfo>;
  private schedule: ScheduleAsset;
  private stationProj = new Map<string, StationProjection[]>();
  private junctions = new Map<string, { mA: number; mB: number; distSq: number }>();
  private hopCache = new Map<string, ResolvedHop | null>();
  private tripSpines = new Map<string, TripSpine>();
  private turnaroundByTripIdx = new Map<number, { prevTripId: string; layoverStartSec: number }>();

  constructor(corridorsAsset: CorridorsAsset, stationsAsset: StationsAsset, scheduleAsset: ScheduleAsset) {
    this.corridors = corridorsAsset.corridors;
    this.stations = stationsAsset.stations;
    this.stationById = new Map(this.stations.map((s) => [s.id, s]));
    this.schedule = scheduleAsset;
    this.precomputeStationProjections();
    this.precomputeJunctions();
    this.buildTurnaroundChains();
  }

  /**
   * Deterministically chain arriving trips at terminus stations to their next scheduled outbound trip
   * on the same route (FIFO within MAX_TURNAROUND_LAYOVER_SEC) so operating trainsets dwell visibly
   * at the terminus and depart smoothly on their next trip without ever disappearing from the map.
   */
  private buildTurnaroundChains(): void {
    const trips = this.schedule.trips;
    const order = trips.map((_, idx) => idx);
    order.sort((a, b) => {
      const da = trips[a].s[0]?.[2] ?? 0;
      const db = trips[b].s[0]?.[2] ?? 0;
      return da - db || a - b;
    });

    const restingPool = new Map<string, { tripId: string; lastArr: number }[]>();
    for (const ti of order) {
      const trip = trips[ti];
      const stops = trip.s;
      if (stops.length < 2) continue;

      const originIdx = stops[0][0];
      const firstDep = stops[0][2];
      const destIdx = stops[stops.length - 1][0];
      const lastArr = stops[stops.length - 1][1];

      const originKey = `${trip.r}|${originIdx}`;
      const candidates = restingPool.get(originKey);
      if (candidates && candidates.length > 0) {
        // Pick earliest-arrived trainset that arrived before this departure within MAX_TURNAROUND_LAYOVER_SEC
        let bestIdx = -1;
        let bestArr = Infinity;
        for (let i = 0; i < candidates.length; i++) {
          const c = candidates[i];
          const gap = firstDep - c.lastArr;
          if (gap >= 0 && gap <= MAX_TURNAROUND_LAYOVER_SEC && c.lastArr < bestArr) {
            bestArr = c.lastArr;
            bestIdx = i;
          }
        }
        if (bestIdx >= 0) {
          const [matched] = candidates.splice(bestIdx, 1);
          this.turnaroundByTripIdx.set(ti, {
            prevTripId: matched.tripId,
            layoverStartSec: matched.lastArr,
          });
        }
      }

      const destKey = `${trip.r}|${destIdx}`;
      let destBucket = restingPool.get(destKey);
      if (!destBucket) {
        destBucket = [];
        restingPool.set(destKey, destBucket);
      }
      destBucket.push({ tripId: trip.id, lastArr });
    }
  }

  private precomputeStationProjections(): void {
    const corridorsByRoute = new Map<RouteId, number[]>();
    for (let ci = 0; ci < this.corridors.length; ci++) {
      const r = this.corridors[ci].routeId;
      if (!corridorsByRoute.has(r)) corridorsByRoute.set(r, []);
      corridorsByRoute.get(r)!.push(ci);
    }

    for (let si = 0; si < this.stations.length; si++) {
      const st = this.stations[si];
      for (const routeId of st.routes) {
        const cIdxs = corridorsByRoute.get(routeId) || [];
        const projs: StationProjection[] = [];
        for (const ci of cIdxs) {
          const c = this.corridors[ci];
          let bestV = 0;
          let bestD2 = Infinity;
          for (let v = 0; v < c.cumM.length; v++) {
            const dx = c.merc[v * 2] - st.mx;
            const dy = c.merc[v * 2 + 1] - st.my;
            const d2 = dx * dx + dy * dy;
            if (d2 < bestD2) {
              bestD2 = d2;
              bestV = v;
            }
          }
          projs.push({ corridorIdx: ci, vertexIdx: bestV, distSq: bestD2, cumM: c.cumM[bestV] });
        }
        projs.sort((a, b) => a.distSq - b.distSq);
        this.stationProj.set(`${routeId}|${si}`, projs);
      }
    }
  }

  private precomputeJunctions(): void {
    const MAX_GAP_SQ = 8e-11;
    for (let a = 0; a < this.corridors.length; a++) {
      const cA = this.corridors[a];
      for (let b = a + 1; b < this.corridors.length; b++) {
        const cB = this.corridors[b];
        if (cA.routeId !== cB.routeId) continue;

        let bestD2 = MAX_GAP_SQ;
        let bestMA = 0;
        let bestMB = 0;
        const stepA = Math.max(1, Math.floor(cA.cumM.length / 220));
        const stepB = Math.max(1, Math.floor(cB.cumM.length / 220));
        let coarseVA = -1;
        let coarseVB = -1;

        for (let va = 0; va < cA.cumM.length; va += stepA) {
          const ax = cA.merc[va * 2];
          const ay = cA.merc[va * 2 + 1];
          for (let vb = 0; vb < cB.cumM.length; vb += stepB) {
            const dx = ax - cB.merc[vb * 2];
            const dy = ay - cB.merc[vb * 2 + 1];
            const d2 = dx * dx + dy * dy;
            if (d2 < bestD2) {
              bestD2 = d2;
              coarseVA = va;
              coarseVB = vb;
            }
          }
        }

        if (coarseVA >= 0) {
          const aLo = Math.max(0, coarseVA - stepA);
          const aHi = Math.min(cA.cumM.length - 1, coarseVA + stepA);
          const bLo = Math.max(0, coarseVB - stepB);
          const bHi = Math.min(cB.cumM.length - 1, coarseVB + stepB);
          for (let va = aLo; va <= aHi; va++) {
            const ax = cA.merc[va * 2];
            const ay = cA.merc[va * 2 + 1];
            for (let vb = bLo; vb <= bHi; vb++) {
              const dx = ax - cB.merc[vb * 2];
              const dy = ay - cB.merc[vb * 2 + 1];
              const d2 = dx * dx + dy * dy;
              if (d2 < bestD2) {
                bestD2 = d2;
                bestMA = cA.cumM[va];
                bestMB = cB.cumM[vb];
              }
            }
          }
          if (bestD2 < MAX_GAP_SQ) {
            this.junctions.set(`${a}|${b}`, { mA: bestMA, mB: bestMB, distSq: bestD2 });
            this.junctions.set(`${b}|${a}`, { mA: bestMB, mB: bestMA, distSq: bestD2 });
          }
        }
      }
    }
  }

  private resolveHop(routeId: RouteId, fromIdx: number, toIdx: number): ResolvedHop | null {
    const key = `${routeId}|${fromIdx}|${toIdx}`;
    if (this.hopCache.has(key)) return this.hopCache.get(key)!;

    const fromProjs = this.stationProj.get(`${routeId}|${fromIdx}`);
    const toProjs = this.stationProj.get(`${routeId}|${toIdx}`);
    if (!fromProjs?.length || !toProjs?.length) {
      this.hopCache.set(key, null);
      return null;
    }

    // Both stations must genuinely lie close to the same corridor (~440m max, 1.2e-10 in Mercator^2)
    // so KPB (256m from corridor-1 start) connects directly to AK without looping around JNG,
    // while cross-junction hops (e.g. MRT ASEAN/Senayan 670-840m from opposite portal) still route through the junction.
    const MAX_STATION_ON_CORRIDOR_SQ = 1.2e-10;
    let best: { corridorIdx: number; fromM: number; toM: number; pathM: number; score: number } | null = null;
    for (const fp of fromProjs) {
      if (fp.distSq > MAX_STATION_ON_CORRIDOR_SQ) continue;
      for (const tp of toProjs) {
        if (fp.corridorIdx !== tp.corridorIdx) continue;
        if (tp.distSq > MAX_STATION_ON_CORRIDOR_SQ) continue;
        const pathM = Math.abs(tp.cumM - fp.cumM);
        const score = fp.distSq + tp.distSq;
        if (!best || pathM < best.pathM - 500 || (Math.abs(pathM - best.pathM) <= 500 && score < best.score)) {
          best = { corridorIdx: fp.corridorIdx, fromM: fp.cumM, toM: tp.cumM, pathM, score };
        }
      }
    }
    if (best) {
      const hop: ResolvedHop = { path: this.corridors[best.corridorIdx], fromM: best.fromM, toM: best.toM };
      this.hopCache.set(key, hop);
      return hop;
    }

    let bestPair: {
      fp: StationProjection;
      tp: StationProjection;
      j: { mA: number; mB: number; distSq: number };
      pathM: number;
      score: number;
    } | null = null;
    for (const fp of fromProjs) {
      if (fp.distSq > 9e-10) continue;
      for (const tp of toProjs) {
        if (tp.distSq > 9e-10 || fp.corridorIdx === tp.corridorIdx) continue;
        const j = this.junctions.get(`${fp.corridorIdx}|${tp.corridorIdx}`);
        if (!j) continue;
        const pathM = Math.abs(fp.cumM - j.mA) + Math.abs(tp.cumM - j.mB);
        const score = fp.distSq + tp.distSq + j.distSq;
        if (!bestPair || pathM < bestPair.pathM - 500 || (Math.abs(pathM - bestPair.pathM) <= 500 && score < bestPair.score)) {
          bestPair = { fp, tp, j, pathM, score };
        }
      }
    }

    if (bestPair) {
      const cA = this.corridors[bestPair.fp.corridorIdx];
      const cB = this.corridors[bestPair.tp.corridorIdx];
      const outMerc: number[] = [];
      const outCum: number[] = [];
      const midM = appendSlice(outMerc, outCum, cA, bestPair.fp.cumM, bestPair.j.mA, 0);
      const endM = appendSlice(outMerc, outCum, cB, bestPair.j.mB, bestPair.tp.cumM, midM);
      if (outCum.length >= 2 && endM > 1) {
        const stitched: PathView = {
          merc: outMerc,
          cumM: outCum,
          singleTrack: cA.singleTrack && cB.singleTrack,
        };
        const hop: ResolvedHop = { path: stitched, fromM: 0, toM: outCum[outCum.length - 1] };
        this.hopCache.set(key, hop);
        return hop;
      }
    }

    this.hopCache.set(key, null);
    return null;
  }

  private getOrBuildTripSpine(trip: CompactTrip): TripSpine {
    const cached = this.tripSpines.get(trip.id);
    if (cached) return cached;

    const stops = trip.s;
    const stopCount = stops.length;
    const rawMerc: number[] = [];
    const rawCum: number[] = [];
    const stopCumM = new Float64Array(stopCount);
    const singleTrackAtStop = new Uint8Array(stopCount);
    let curM = 0;

    for (let i = 0; i < stopCount - 1; i++) {
      const fromIdx = stops[i][0];
      const toIdx = stops[i + 1][0];
      stopCumM[i] = curM;
      const hop = this.resolveHop(trip.r, fromIdx, toIdx);
      if (hop && Math.abs(hop.toM - hop.fromM) > 1) {
        singleTrackAtStop[i] = hop.path.singleTrack ? 1 : 0;
        curM = appendSlice(rawMerc, rawCum, hop.path, hop.fromM, hop.toM, curM);
      } else {
        const a = this.stations[fromIdx];
        const b = this.stations[toIdx];
        const segM = Math.max(10, Math.hypot(b.mx - a.mx, b.my - a.my) / METERS_TO_MERC);
        if (rawCum.length === 0) {
          rawMerc.push(a.mx, a.my);
          rawCum.push(curM);
        }
        curM += segM;
        rawMerc.push(b.mx, b.my);
        rawCum.push(curM);
      }
    }
    stopCumM[stopCount - 1] = curM;
    singleTrackAtStop[stopCount - 1] = singleTrackAtStop[Math.max(0, stopCount - 2)];

    // Add 180m straight terminal heading extensions so trains stopped at origin/dest never clamp or bunch
    const padM = TRAIN_SPINE_HALF_SPAN_M;
    const rawN = rawCum.length;
    let leadDx = 1;
    let leadDy = 0;
    let tailDx = 1;
    let tailDy = 0;
    if (rawN >= 2) {
      const d0x = rawMerc[2] - rawMerc[0];
      const d0y = rawMerc[3] - rawMerc[1];
      const l0 = Math.hypot(d0x, d0y) || 1;
      leadDx = d0x / l0;
      leadDy = d0y / l0;

      const d1x = rawMerc[(rawN - 1) * 2] - rawMerc[(rawN - 2) * 2];
      const d1y = rawMerc[(rawN - 1) * 2 + 1] - rawMerc[(rawN - 2) * 2 + 1];
      const l1 = Math.hypot(d1x, d1y) || 1;
      tailDx = d1x / l1;
      tailDy = d1y / l1;
    }

    const padMercLen = padM * METERS_TO_MERC;
    const n = rawN + 2;
    const merc = new Float64Array(n * 2);
    const cumM = new Float64Array(n);

    // Leading padded vertex
    merc[0] = rawMerc[0] - leadDx * padMercLen;
    merc[1] = rawMerc[1] - leadDy * padMercLen;
    cumM[0] = 0;

    for (let i = 0; i < rawN; i++) {
      merc[(i + 1) * 2] = rawMerc[i * 2];
      merc[(i + 1) * 2 + 1] = rawMerc[i * 2 + 1];
      cumM[i + 1] = rawCum[i] + padM;
    }
    for (let i = 0; i < stopCount; i++) {
      stopCumM[i] += padM;
    }

    // Trailing padded vertex
    merc[(n - 1) * 2] = rawMerc[(rawN - 1) * 2] + tailDx * padMercLen;
    merc[(n - 1) * 2 + 1] = rawMerc[(rawN - 1) * 2 + 1] + tailDy * padMercLen;
    cumM[n - 1] = rawCum[rawN - 1] + padM * 2;

    // Precompute C1-smooth vertex tangents & Mercator segment lengths
    const segUx = new Float64Array(n - 1);
    const segUy = new Float64Array(n - 1);
    const segMercLen = new Float64Array(n - 1);
    for (let i = 0; i < n - 1; i++) {
      const dx = merc[(i + 1) * 2] - merc[i * 2];
      const dy = merc[(i + 1) * 2 + 1] - merc[i * 2 + 1];
      const l = Math.hypot(dx, dy);
      segMercLen[i] = l;
      if (l > 1e-12) {
        segUx[i] = dx / l;
        segUy[i] = dy / l;
      } else if (i > 0) {
        segUx[i] = segUx[i - 1];
        segUy[i] = segUy[i - 1];
      } else {
        segUx[i] = 1;
        segUy[i] = 0;
      }
    }

    const tx = new Float64Array(n);
    const ty = new Float64Array(n);
    tx[0] = segUx[0];
    ty[0] = segUy[0];
    tx[n - 1] = segUx[n - 2];
    ty[n - 1] = segUy[n - 2];
    for (let i = 1; i < n - 1; i++) {
      const sx = segUx[i - 1] + segUx[i];
      const sy = segUy[i - 1] + segUy[i];
      const sl = Math.hypot(sx, sy);
      if (sl > 1e-6) {
        tx[i] = sx / sl;
        ty[i] = sy / sl;
      } else {
        tx[i] = segUx[i];
        ty[i] = segUy[i];
      }
    }

    const spine: TripSpine = { merc, tx, ty, segMercLen, cumM, stopCumM, singleTrackAtStop };
    this.tripSpines.set(trip.id, spine);
    return spine;
  }

  public evaluate(serviceSeconds: number, routeFilter: RouteFilterSpec = 'ALL'): SimulationFrame {
    const sec = ((serviceSeconds % 86400) + 86400) % 86400;
    const routeCounts: Record<RouteId, number> = {
      BOGOR: 0,
      CIKARANG: 0,
      RANGKASBITUNG: 0,
      TANGERANG: 0,
      TANJUNGPRIUK: 0,
      BASOETTA: 0,
      MRT_NS: 0,
      LRT_CB: 0,
      LRT_BK: 0,
      LRT_JKT: 0,
    };
    const activeStationRoutes: Record<string, boolean> = {};
    const trains: ActiveTrainMeta[] = [];
    const poseTmp: number[] = [];
    const spineTmp: number[] = [];

    const trips = this.schedule.trips;
    const sampleStepM = (TRAIN_SPINE_HALF_SPAN_M * 2) / (TRAIN_SPINE_SAMPLES - 1);

    for (let ti = 0; ti < trips.length; ti++) {
      const trip = trips[ti];
      const stops = trip.s;
      const firstDep = stops[0][2];
      const lastArr = stops[stops.length - 1][1];

      const activeWindow = trip.r === 'BASOETTA' ? 30 * 60 : ACTIVE_WINDOW_SECONDS;
      if (sec >= firstDep - activeWindow && sec <= lastArr + 60) {
        for (let i = 0; i < stops.length; i++) {
          const arr = stops[i][1];
          const dep = stops[i][2];
          if (sec >= arr - activeWindow && sec <= dep + 60) {
            const st = this.stations[stops[i][0]];
            if (st) activeStationRoutes[`${st.id}|${trip.r}`] = true;
          }
        }
      }

      const turnaround = this.turnaroundByTripIdx.get(ti);
      const isTurnaroundDwell = Boolean(
        turnaround && sec > turnaround.layoverStartSec && sec < firstDep,
      );
      // Also render trains originating at this station during their 5-minute pre-departure boarding/prep window
      const ORIGIN_PREP_WINDOW_SEC = 5 * 60;
      const isOriginPrepDwell =
        !isTurnaroundDwell && sec >= firstDep - ORIGIN_PREP_WINDOW_SEC && sec < firstDep;
      const isPreDepartDwell = isTurnaroundDwell || isOriginPrepDwell;

      if (!isPreDepartDwell && (sec < firstDep || sec > lastArr)) continue;
      routeCounts[trip.r] += 1;
      if (!matchesRouteFilter(trip.r, routeFilter)) continue;

      const spine = this.getOrBuildTripSpine(trip);
      const carCount =
        trip.r === 'LRT_JKT'
          ? 2
          : trip.r === 'MRT_NS' || trip.r === 'LRT_CB' || trip.r === 'LRT_BK' || trip.r === 'BASOETTA'
            ? 6
            : trip.r === 'TANJUNGPRIUK' || trip.r === 'TANGERANG'
              ? 8
              : 10;
      const routeIdx = ROUTE_INDEX[trip.r];

      let centerM = spine.stopCumM[0];
      let isMoving = 0;
      let fromIdx = stops[0][0];
      let toIdx = stops[Math.min(1, stops.length - 1)][0];
      let nextArrivalSec = stops[0][2];
      let progress = 0;
      let singleTrack = spine.singleTrackAtStop[0] === 1;

      if (!isPreDepartDwell) {
        for (let i = 0; i < stops.length; i++) {
          const [stIdx, arr, dep] = stops[i];
          if (sec >= arr && sec <= dep) {
            fromIdx = stIdx;
            toIdx = stops[Math.min(i + 1, stops.length - 1)][0];
            nextArrivalSec = dep;
            centerM = spine.stopCumM[i];
            isMoving = 0;
            singleTrack = spine.singleTrackAtStop[i] === 1;
            break;
          }
          if (i + 1 < stops.length) {
            const [nextStIdx, nextArr] = stops[i + 1];
            if (sec > dep && sec < nextArr) {
              fromIdx = stIdx;
              toIdx = nextStIdx;
              nextArrivalSec = nextArr;
              progress = smoothKinematics((sec - dep) / Math.max(1, nextArr - dep));
              centerM = spine.stopCumM[i] + (spine.stopCumM[i + 1] - spine.stopCumM[i]) * progress;
              isMoving = 1;
              singleTrack = spine.singleTrackAtStop[i] === 1;
              break;
            }
          }
        }
      }

      // In Mercator (+mx East, +my South), (-dy, dx) points to the right-hand side of travel,
      // automatically placing opposite-direction trains on opposite A/B tracks with zero mid-trip flips!
      const laneSign = singleTrack ? 0 : 1;
      const centerPt = sampleTripSpine(spine, centerM);
      const bearingRad = Math.atan2(centerPt.dy, centerPt.dx);
      const alongTrackM = centerM;

      // Sample 17 continuous C1-Hermite points across [-180m, +180m] centered on the train
      for (let k = 0; k < TRAIN_SPINE_SAMPLES; k++) {
        const sampleM = centerM - TRAIN_SPINE_HALF_SPAN_M + k * sampleStepM;
        const pt = sampleTripSpine(spine, sampleM);
        spineTmp.push(pt.mx, pt.my, pt.dx, pt.dy);
      }

      const fromSt = this.stations[fromIdx];
      const toSt = this.stations[toIdx];

      poseTmp.push(centerPt.mx, centerPt.my, bearingRad, routeIdx, laneSign, alongTrackM, isMoving, carCount);

      trains.push({
        tripId: trip.id,
        trainNumber: trip.num,
        routeId: trip.r,
        headsign: trip.h || toSt.name,
        motionState: isMoving ? 'MOVING' : 'AT_STATION',
        fromStationId: fromSt.id,
        fromStationName: fromSt.name,
        toStationId: toSt.id,
        toStationName: toSt.name,
        nextArrivalSec,
        progress,
        mx: centerPt.mx,
        my: centerPt.my,
        ...(isPreDepartDwell ? { isTurnaroundDwell: true } : {}),
        ...(turnaround ? { previousTripId: turnaround.prevTripId } : {}),
      });
    }

    const poses = new Float64Array(poseTmp);
    const spinePoses = new Float64Array(spineTmp);
    return {
      serviceSeconds: sec,
      count: trains.length,
      poses,
      spinePoses,
      trains,
      routeCounts,
      activeStationRoutes,
    };
  }

  public getStationById(id: string): StationInfo | undefined {
    return this.stationById.get(id);
  }
}

export { ROUTE_ORDER, SPINE_POINT_STRIDE, TRAIN_POSE_STRIDE, TRAIN_SPINE_HALF_SPAN_M, TRAIN_SPINE_SAMPLES };
