import type { RouteId, ScheduleAsset, StationBoard, StationInfo, StationsAsset } from '../data/types.js';

export type DepartureStatus = 'MOVING' | 'STOPPED' | 'ARRIVING' | 'DEPARTING';

export interface StationDeparture {
  tripId: string;
  trainNumber: string;
  routeId: RouteId;
  headsign: string;
  departureSec: number;
  etaMin: number;
  atStation: boolean;
  /** Current schedule-interpolated motion status of this train */
  status: DepartureStatus;
  /** Upstream station name when arriving/stopped/departing at a station before the selected station */
  statusStationName?: string | null;
  /** Sourced schematic platform label when board lane metadata is available (never invented) */
  platformId?: string | null;
  platformEn?: string | null;
}

export interface TrainTimelineStop {
  stationId: string;
  stationName: string;
  arrivalSec: number;
  departureSec: number;
  status: 'PASSED' | 'CURRENT' | 'UPCOMING';
}

export interface JourneyLeg {
  tripId: string;
  trainNumber: string;
  routeId: RouteId;
  headsign: string;
  fromId: string;
  fromName: string;
  toId: string;
  toName: string;
  departSec: number;
  arriveSec: number;
}

export interface JourneyOption {
  kind: 'DIRECT' | 'TRANSFER';
  totalDurationMin: number;
  departSec: number;
  arriveSec: number;
  transferStationId?: string;
  transferStationName?: string;
  waitMin?: number;
  legs: JourneyLeg[];
}

export interface WibClockInfo {
  serviceSeconds: number;
  dayOfWeek: number; // 0 = Sun, 6 = Sat
  isWeekend: boolean;
  dateLabel: string;
}

const INTERCHANGE_HUBS = ['MRI', 'THB', 'DU', 'KPB', 'JNG', 'CTA', 'JAKK'] as const;

export function getWibNow(nowMs = Date.now()): WibClockInfo {
  const wibMs = nowMs + 7 * 3600 * 1000;
  const d = new Date(wibMs);
  const serviceSeconds =
    d.getUTCHours() * 3600 +
    d.getUTCMinutes() * 60 +
    d.getUTCSeconds() +
    d.getUTCMilliseconds() / 1000;
  const dayOfWeek = d.getUTCDay();
  const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return {
    serviceSeconds,
    dayOfWeek,
    isWeekend,
    dateLabel: `${yyyy}-${mm}-${dd}`,
  };
}

/**
 * Identify routes at a station that are sparse/uncertain in the retained GTFS snapshot
 * (e.g. <= 5 depot/positioning calls per day like Tangerang/Rangkasbitung at Manggarai,
 * or candidate-only board lanes) so the UI renders them with dashed uncertain strokes.
 */
export function getUncertainStationRoutes(
  schedule: ScheduleAsset,
  station: StationInfo,
  board: StationBoard | null,
): Set<RouteId> {
  const uncertain = new Set<RouteId>();
  const targetIdx = schedule.stationIds.indexOf(station.id);
  const counts = new Map<RouteId, number>();

  if (targetIdx >= 0) {
    for (const trip of schedule.trips) {
      if (trip.s.some((s) => s[0] === targetIdx)) {
        counts.set(trip.r, (counts.get(trip.r) || 0) + 1);
      }
    }
  }

  for (const r of station.routes) {
    const tripCalls = counts.get(r) || 0;
    if (tripCalls <= 5) {
      uncertain.add(r);
      continue;
    }
    if (board && board.lanes.length > 0) {
      const routeLanes = board.lanes.filter((l) => l.routeId === r);
      if (routeLanes.length > 0 && routeLanes.every((l) => l.candidate)) {
        uncertain.add(r);
      }
    }
  }
  return uncertain;
}

function matchDeparturePlatform(
  board: StationBoard | null | undefined,
  routeId: RouteId,
  headsign: string,
  stops: [number, number, number][],
  pos: number,
  stationIds: string[],
  stationById: Map<string, StationInfo>,
): { id: string; en: string } | null {
  if (!board || board.lanes.length === 0) return null;
  const sourced = board.lanes.filter(
    (l) => l.routeId === routeId && !l.candidate && l.provenance === 'sourced' && !/arrival only/i.test(l.label),
  );
  if (sourced.length === 0) return null;

  const hsLow = headsign.toLowerCase();
  const nearDownstream: string[] = [];
  const midDownstream: string[] = [];
  for (let i = pos + 1; i < Math.min(stops.length, pos + 7); i++) {
    const stId = stationIds[stops[i][0]];
    const nm = (stationById.get(stId)?.name || stId).toLowerCase();
    if (i <= pos + 3) nearDownstream.push(nm);
    midDownstream.push(nm);
  }
  const nearUpstream: string[] = [];
  for (let i = Math.max(0, pos - 4); i < pos; i++) {
    const stId = stationIds[stops[i][0]];
    nearUpstream.push((stationById.get(stId)?.name || stId).toLowerCase());
  }

  const laneTokens = (lane: StationBoard['lanes'][number]) =>
    (lane.direction || '')
      .toLowerCase()
      .replace(/toward|arah|via|ke|\/|,|→|side|pair|westbound|eastbound|clockwise|counterclockwise|\(|\)|\d+-\d+/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3);

  // Filter by "via Pasar Senen" vs "via Manggarai" corridor tag when present on board lane labels (e.g. JNG)
  let pool = sourced;
  const hasViaSplit = sourced.some((l) => /via\s+pasar\s+senen/i.test(l.label)) && sourced.some((l) => /via\s+manggarai/i.test(l.label));
  if (hasViaSplit) {
    const goesPse = [...nearUpstream, ...midDownstream].some((n) => n.includes('pasar senen') || n.includes('pondok jati'));
    const goesMri = [...nearUpstream, ...midDownstream].some((n) => n.includes('manggarai') || n.includes('matraman'));
    if (goesPse && !goesMri) pool = sourced.filter((l) => /via\s+pasar\s+senen/i.test(l.label));
    else if (goesMri && !goesPse) pool = sourced.filter((l) => /via\s+manggarai/i.test(l.label));
  }

  // 1. Prefer immediate next 3 stops (exact physical departure direction, prevents loop ambiguity)
  let matched = pool.filter((lane) => {
    const toks = laneTokens(lane);
    return toks.length > 0 && toks.some((tok) => nearDownstream.some((dn) => dn.includes(tok)));
  });
  // 2. Fallback to next 6 stops
  if (matched.length === 0) {
    matched = pool.filter((lane) => {
      const toks = laneTokens(lane);
      return toks.length > 0 && toks.some((tok) => midDownstream.some((dn) => dn.includes(tok)));
    });
  }
  // 3. Fallback to headsign
  if (matched.length === 0) {
    matched = pool.filter((lane) => {
      const toks = laneTokens(lane);
      return toks.length > 0 && toks.some((tok) => hsLow.includes(tok));
    });
  }
  // 4. Single-direction terminus (e.g. JAKK Bogor 8-11 or DU Tangerang 5)
  if (matched.length === 0) {
    const dirs = new Set(pool.map((l) => l.direction));
    if (pool.length === 1 || dirs.size === 1) matched = pool;
  }

  if (matched.length === 0) return null;

  const nums: number[] = [];
  let hasUpper = false;
  let hasGround = false;
  for (const l of matched) {
    const m = /^Jalur\s+(\d+)/i.exec(l.label.trim());
    if (m) nums.push(Number(m[1]));
    if (/upper/i.test(l.label)) hasUpper = true;
    if (/ground/i.test(l.label)) hasGround = true;
  }
  if (nums.length === 0) return null;
  const uniq = [...new Set(nums)].sort((a, b) => a - b);
  const rangeStr =
    uniq.length === 1
      ? `${uniq[0]}`
      : uniq[uniq.length - 1] - uniq[0] === uniq.length - 1
        ? `${uniq[0]}–${uniq[uniq.length - 1]}`
        : uniq.join('/');

  const lvlId = hasUpper && !hasGround ? ' · Atas' : hasGround && !hasUpper ? ' · Dasar' : '';
  const lvlEn = hasUpper && !hasGround ? ' · Upper' : hasGround && !hasUpper ? ' · Ground' : '';
  return {
    id: `Peron ${rangeStr}${lvlId}`,
    en: `Platform ${rangeStr}${lvlEn}`,
  };
}

function formatStationTitle(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
    .replace(/\b(Hi|Bni|Asean|Mrt)\b/g, (m) => m.toUpperCase());
}

function computeTrainStatusAtStation(
  stops: [number, number, number][],
  pos: number,
  sec: number,
  stationIds: string[],
  stationById: Map<string, StationInfo>,
): { status: DepartureStatus; statusStationName: string | null } {
  const arr = stops[pos][1];
  const dep = stops[pos][2];
  const nameAt = (idx: number): string => {
    const id = stationIds[stops[idx][0]];
    return formatStationTitle(stationById.get(id)?.name || id);
  };

  if (sec > dep && sec <= dep + 30) {
    return { status: 'DEPARTING', statusStationName: null };
  }
  if (sec >= arr && sec <= dep) {
    return { status: 'STOPPED', statusStationName: null };
  }
  if (sec >= arr - 45 && sec < arr) {
    return { status: 'ARRIVING', statusStationName: null };
  }
  if (sec < stops[0][2]) {
    return { status: 'STOPPED', statusStationName: pos > 0 ? nameAt(0) : null };
  }

  for (let i = 0; i < pos; i++) {
    const [, a, d] = stops[i];
    const [, nextA] = stops[i + 1];
    if (sec >= a && sec <= d) {
      return { status: 'STOPPED', statusStationName: nameAt(i) };
    }
    if (sec > d && sec < nextA) {
      const frac = (sec - d) / Math.max(1, nextA - d);
      if (frac < 0.2) {
        return { status: 'DEPARTING', statusStationName: nameAt(i) };
      }
      if (frac > 0.8) {
        return { status: 'ARRIVING', statusStationName: i + 1 < pos ? nameAt(i + 1) : null };
      }
      return { status: 'MOVING', statusStationName: null };
    }
  }
  return { status: 'MOVING', statusStationName: null };
}

export function buildDeparturesForTrips(
  schedule: ScheduleAsset,
  stations: StationsAsset,
  stationId: string,
  tripIds: string[],
  serviceSeconds: number,
  lanePlatform?: { shortId: string; shortEn: string } | null,
): StationDeparture[] {
  const sec = ((serviceSeconds % 86400) + 86400) % 86400;
  const targetIdx = schedule.stationIds.indexOf(stationId);
  if (targetIdx < 0 || tripIds.length === 0) return [];
  const stationById = new Map(stations.stations.map((s) => [s.id, s]));

  const out: StationDeparture[] = [];
  for (const tid of tripIds.slice(0, 2)) {
    const trip = schedule.trips.find((t) => t.id === tid);
    if (!trip) continue;
    const stops = trip.s;
    const pos = stops.findIndex((s) => s[0] === targetIdx);
    if (pos < 0) continue;
    const arr = stops[pos][1];
    const dep = stops[pos][2];
    const headsign = trip.h || schedule.stationIds[stops[stops.length - 1][0]];
    const { status, statusStationName } = computeTrainStatusAtStation(
      stops,
      pos,
      sec,
      schedule.stationIds,
      stationById,
    );
    out.push({
      tripId: trip.id,
      trainNumber: trip.num,
      routeId: trip.r,
      headsign,
      departureSec: dep,
      etaMin: Math.max(0, Math.round((arr - sec) / 60)),
      atStation: sec >= arr - 30 && sec <= dep + 30,
      status,
      statusStationName,
      platformId: lanePlatform?.shortId ?? null,
      platformEn: lanePlatform?.shortEn ?? null,
    });
  }
  return out;
}

export function getStationDepartures(
  schedule: ScheduleAsset,
  stations: StationsAsset,
  stationId: string,
  serviceSeconds: number,
  limit = 8,
  board: StationBoard | null = null,
): StationDeparture[] {
  const sec = ((serviceSeconds % 86400) + 86400) % 86400;
  const targetIdx = schedule.stationIds.indexOf(stationId);
  if (targetIdx < 0) return [];
  const stationById = new Map(stations.stations.map((s) => [s.id, s]));

  const out: StationDeparture[] = [];
  for (const trip of schedule.trips) {
    const stops = trip.s;
    const pos = stops.findIndex((s) => s[0] === targetIdx);
    if (pos < 0 || pos === stops.length - 1) continue; // skip terminating arrivals
    const arr = stops[pos][1];
    const dep = stops[pos][2];
    if (dep < sec - 30 || dep > sec + 7200) continue;

    const { status, statusStationName } = computeTrainStatusAtStation(
      stops,
      pos,
      sec,
      schedule.stationIds,
      stationById,
    );

    const headsign = trip.h || schedule.stationIds[stops[stops.length - 1][0]];
    const plat = matchDeparturePlatform(board, trip.r, headsign, stops, pos, schedule.stationIds, stationById);
    out.push({
      tripId: trip.id,
      trainNumber: trip.num,
      routeId: trip.r,
      headsign,
      departureSec: dep,
      etaMin: Math.max(0, Math.round((dep - sec) / 60)),
      atStation: sec >= arr - 30 && sec <= dep + 30,
      status,
      statusStationName,
      platformId: plat?.id ?? null,
      platformEn: plat?.en ?? null,
    });
  }

  out.sort((a, b) => a.departureSec - b.departureSec);
  return out.slice(0, limit);
}

export function getTrainTimeline(
  schedule: ScheduleAsset,
  stations: StationsAsset,
  tripId: string,
  serviceSeconds: number,
): TrainTimelineStop[] {
  const sec = ((serviceSeconds % 86400) + 86400) % 86400;
  const trip = schedule.trips.find((t) => t.id === tripId);
  if (!trip) return [];
  const stationById = new Map(stations.stations.map((s) => [s.id, s]));

  let currentIdx = -1;
  for (let i = 0; i < trip.s.length; i++) {
    const [, arr, dep] = trip.s[i];
    if (sec >= arr && sec <= dep) {
      currentIdx = i;
      break;
    }
    if (i + 1 < trip.s.length && sec > dep && sec < trip.s[i + 1][1]) {
      currentIdx = i;
      break;
    }
  }
  if (currentIdx < 0 && sec < trip.s[0][1]) currentIdx = 0;
  if (currentIdx < 0) currentIdx = trip.s.length - 1;

  return trip.s.map(([stIdx, arr, dep], i) => {
    const stId = schedule.stationIds[stIdx];
    const stName = stationById.get(stId)?.name || stId;
    const status: 'PASSED' | 'CURRENT' | 'UPCOMING' =
      i < currentIdx ? 'PASSED' : i === currentIdx ? 'CURRENT' : 'UPCOMING';
    return {
      stationId: stId,
      stationName: stName,
      arrivalSec: arr,
      departureSec: dep,
      status,
    };
  });
}

export function planScheduledJourneys(
  schedule: ScheduleAsset,
  stations: StationsAsset,
  originId: string,
  destId: string,
  serviceSeconds: number,
  limit = 5,
): JourneyOption[] {
  if (!originId || !destId || originId === destId) return [];
  const sec = ((serviceSeconds % 86400) + 86400) % 86400;
  const origIdx = schedule.stationIds.indexOf(originId);
  const destIdx = schedule.stationIds.indexOf(destId);
  if (origIdx < 0 || destIdx < 0) return [];

  const stationById = new Map(stations.stations.map((s) => [s.id, s]));
  const nameOf = (id: string) => stationById.get(id)?.name || id;
  const results: JourneyOption[] = [];
  const maxDepart = sec + 3 * 3600;

  // 1. Direct (0-transfer)
  for (const trip of schedule.trips) {
    const s = trip.s;
    let iO = -1;
    let iD = -1;
    for (let i = 0; i < s.length; i++) {
      if (s[i][0] === origIdx) iO = i;
      else if (iO >= 0 && s[i][0] === destIdx) {
        iD = i;
        break;
      }
    }
    if (iO < 0 || iD < 0) continue;
    const dep = s[iO][2];
    const arr = s[iD][1];
    if (dep < sec - 60 || dep > maxDepart || arr <= dep) continue;
    results.push({
      kind: 'DIRECT',
      totalDurationMin: Math.max(1, Math.round((arr - dep) / 60)),
      departSec: dep,
      arriveSec: arr,
      legs: [
        {
          tripId: trip.id,
          trainNumber: trip.num,
          routeId: trip.r,
          headsign: trip.h || nameOf(destId),
          fromId: originId,
          fromName: nameOf(originId),
          toId: destId,
          toName: nameOf(destId),
          departSec: dep,
          arriveSec: arr,
        },
      ],
    });
  }

  // 2. 1-Transfer via major KRL interchanges (3 min min transfer, 35 min max wait)
  const hubIndices = INTERCHANGE_HUBS.map((id) => ({ id, idx: schedule.stationIds.indexOf(id) })).filter(
    (h) => h.idx >= 0 && h.idx !== origIdx && h.idx !== destIdx,
  );

  // Pre-collect earliest reasonable leg 1 arrivals per hub and leg 2 departures per hub
  const minTransfer = 180;
  const maxTransfer = 35 * 60;
  for (const hub of hubIndices) {
    const leg1s: { trip: (typeof schedule.trips)[number]; dep: number; arr: number }[] = [];
    const leg2s: { trip: (typeof schedule.trips)[number]; dep: number; arr: number }[] = [];
    for (const trip of schedule.trips) {
      const s = trip.s;
      let iO = -1;
      let iH = -1;
      let iD = -1;
      for (let i = 0; i < s.length; i++) {
        const st = s[i][0];
        if (st === origIdx && iO < 0) iO = i;
        if (st === hub.idx && iH < 0) iH = i;
        if (st === destIdx && iD < 0) iD = i;
      }
      if (iO >= 0 && iH > iO) {
        const dep = s[iO][2];
        const arr = s[iH][1];
        if (dep >= sec - 60 && dep <= sec + 5400 && arr > dep) {
          leg1s.push({ trip, dep, arr });
        }
      }
      if (iH >= 0 && iD > iH) {
        const dep = s[iH][2];
        const arr = s[iD][1];
        if (dep >= sec && dep <= sec + 4 * 3600 && arr > dep) {
          leg2s.push({ trip, dep, arr });
        }
      }
    }
    if (!leg1s.length || !leg2s.length) continue;
    leg1s.sort((a, b) => a.arr - b.arr);
    leg2s.sort((a, b) => a.dep - b.dep);

    for (const l1 of leg1s.slice(0, 6)) {
      const match = leg2s.find(
        (l2) => l2.trip.id !== l1.trip.id && l2.dep >= l1.arr + minTransfer && l2.dep <= l1.arr + maxTransfer,
      );
      if (!match) continue;
      results.push({
        kind: 'TRANSFER',
        totalDurationMin: Math.max(1, Math.round((match.arr - l1.dep) / 60)),
        departSec: l1.dep,
        arriveSec: match.arr,
        transferStationId: hub.id,
        transferStationName: nameOf(hub.id),
        waitMin: Math.max(1, Math.round((match.dep - l1.arr) / 60)),
        legs: [
          {
            tripId: l1.trip.id,
            trainNumber: l1.trip.num,
            routeId: l1.trip.r,
            headsign: l1.trip.h || nameOf(hub.id),
            fromId: originId,
            fromName: nameOf(originId),
            toId: hub.id,
            toName: nameOf(hub.id),
            departSec: l1.dep,
            arriveSec: l1.arr,
          },
          {
            tripId: match.trip.id,
            trainNumber: match.trip.num,
            routeId: match.trip.r,
            headsign: match.trip.h || nameOf(destId),
            fromId: hub.id,
            fromName: nameOf(hub.id),
            toId: destId,
            toName: nameOf(destId),
            departSec: match.dep,
            arriveSec: match.arr,
          },
        ],
      });
    }
  }

  // Deduplicate by (leg1 trip, leg2 trip) and sort by earliest arrival then shortest duration
  const seen = new Set<string>();
  const unique = results.filter((opt) => {
    const key = opt.legs.map((l) => l.tripId).join('>');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  // Prefer direct slightly over transfers if arriving within 2 min
  unique.sort((a, b) => {
    if (Math.abs(a.arriveSec - b.arriveSec) <= 120 && a.kind !== b.kind) {
      return a.kind === 'DIRECT' ? -1 : 1;
    }
    return a.arriveSec - b.arriveSec || a.totalDurationMin - b.totalDurationMin;
  });
  return unique.slice(0, limit);
}
