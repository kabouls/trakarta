import { PEDESTRIAN_TRANSFERS } from '../data/pedestrian-transfers.js';
import type { RouteId, ScheduleAsset, StationBoard, StationInfo, StationsAsset } from '../data/types.js';

export type DepartureStatus = 'MOVING' | 'STOPPED' | 'ARRIVING' | 'DEPARTING';
export type JourneyModePref = 'KRL' | 'BASOETTA' | 'MRT' | 'LRT';
export type JourneyPriority = 'fastest' | 'fewest_transfers';

export const ALL_JOURNEY_MODE_PREFS: readonly JourneyModePref[] = ['KRL', 'BASOETTA', 'MRT', 'LRT'] as const;
/** Default travel planner modes: exclude premium Airport Rail (Basoetta) unless user explicitly enables it or targets BST */
export const DEFAULT_JOURNEY_MODE_PREFS: readonly JourneyModePref[] = ['KRL', 'MRT', 'LRT'] as const;

export function getRouteModePref(routeId: RouteId): JourneyModePref {
  if (routeId === 'BASOETTA') return 'BASOETTA';
  if (routeId === 'MRT_NS') return 'MRT';
  if (routeId === 'LRT_CB' || routeId === 'LRT_BK' || routeId === 'LRT_JKT') return 'LRT';
  return 'KRL';
}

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

export interface JourneyTransferInfo {
  fromStationId: string;
  fromStationName: string;
  toStationId: string;
  toStationName: string;
  waitMin: number;
  walkMin: number;
  pedestrianTransferId?: string;
  pedestrianNameId?: string;
  pedestrianNameEn?: string;
}

export interface JourneyOption {
  kind: 'DIRECT' | 'TRANSFER';
  totalDurationMin: number;
  departSec: number;
  arriveSec: number;
  transferStationId?: string;
  transferStationName?: string;
  waitMin?: number;
  /** Detailed per-transfer info (length = legs.length - 1), including mapped pedestrian walkways */
  transfers?: JourneyTransferInfo[];
  /** Non-preferred modes included only when strict preferred-mode routing could not reach origin/destination */
  usedFallbackModes?: JourneyModePref[];
  legs: JourneyLeg[];
}

export interface JourneyPlanOptions {
  limit?: number;
  /** Preferred transit modes; defaults to all 4 (KRL, BASOETTA, MRT, LRT) */
  preferredModes?: readonly JourneyModePref[];
  /** 'fastest' (earliest arrival) or 'fewest_transfers' */
  priority?: JourneyPriority;
  /** Max rail transfers allowed (default 2 -> up to 3 rail legs) */
  maxTransfers?: number;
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

interface FootpathLink {
  toIdx: number;
  toId: string;
  walkMin: number;
  pedestrianTransferId?: string;
  pedestrianNameId?: string;
  pedestrianNameEn?: string;
}

function buildFootpathMap(schedule: ScheduleAsset): Map<number, FootpathLink[]> {
  const map = new Map<number, FootpathLink[]>();
  const addLink = (fromId: string, toId: string, link: Omit<FootpathLink, 'toIdx' | 'toId'>) => {
    const fi = schedule.stationIds.indexOf(fromId);
    const ti = schedule.stationIds.indexOf(toId);
    if (fi < 0 || ti < 0 || fi === ti) return;
    if (!map.has(fi)) map.set(fi, []);
    const list = map.get(fi)!;
    if (!list.some((x) => x.toIdx === ti)) {
      list.push({ toIdx: ti, toId, ...link });
    }
  };

  for (const p of PEDESTRIAN_TRANSFERS) {
    const meta = {
      walkMin: p.walkMin,
      pedestrianTransferId: p.id,
      pedestrianNameId: p.nameId,
      pedestrianNameEn: p.nameEn,
    };
    addLink(p.fromStationId, p.toStationId, meta);
    addLink(p.toStationId, p.fromStationId, meta);
  }

  // Dukuh Atas hub direct cross-links (MRT Dukuh Atas <-> LRT Dukuh Atas & BNI City <-> LRT Dukuh Atas via JPM)
  const jpm = PEDESTRIAN_TRANSFERS.find((p) => p.id === 'walk-jpm-dukuh-atas');
  const dkaMeta = {
    walkMin: 9,
    pedestrianTransferId: jpm?.id,
    pedestrianNameId: jpm ? `Terowongan Kendal + ${jpm.nameId}` : 'Koridor Dukuh Atas',
    pedestrianNameEn: jpm ? `Kendal Tunnel + ${jpm.nameEn}` : 'Dukuh Atas Hub Walkway',
  };
  addLink('MRT_DKA', 'LRT_DKA', dkaMeta);
  addLink('LRT_DKA', 'MRT_DKA', dkaMeta);
  addLink('SUDB', 'LRT_DKA', { ...dkaMeta, walkMin: 8 });
  addLink('LRT_DKA', 'SUDB', { ...dkaMeta, walkMin: 8 });

  return map;
}

export function planScheduledJourneys(
  schedule: ScheduleAsset,
  stations: StationsAsset,
  originId: string,
  destId: string,
  serviceSeconds: number,
  limitOrOptions: number | JourneyPlanOptions = 5,
): JourneyOption[] {
  if (!originId || !destId || originId === destId) return [];
  const opts: JourneyPlanOptions =
    typeof limitOrOptions === 'number' ? { limit: limitOrOptions } : limitOrOptions;
  const limit = opts.limit ?? 5;
  const priority: JourneyPriority = opts.priority ?? 'fastest';
  const maxTransfers = Math.max(0, Math.min(3, opts.maxTransfers ?? 2));
  const preferredModes =
    opts.preferredModes && opts.preferredModes.length > 0 ? opts.preferredModes : ALL_JOURNEY_MODE_PREFS;
  const preferredSet = new Set<JourneyModePref>(preferredModes);

  const sec = ((serviceSeconds % 86400) + 86400) % 86400;
  const origIdx = schedule.stationIds.indexOf(originId);
  const destIdx = schedule.stationIds.indexOf(destId);
  if (origIdx < 0 || destIdx < 0) return [];

  const stationById = new Map(stations.stations.map((s) => [s.id, s]));
  const nameOf = (id: string) => stationById.get(id)?.name || id;
  const footpathsByIdx = buildFootpathMap(schedule);

  // Stations where a rail-to-rail transfer makes sense: any hub, multi-route station, or pedestrian-linked station
  const transferEligibleIdx = new Set<number>();
  for (const id of INTERCHANGE_HUBS) {
    const idx = schedule.stationIds.indexOf(id);
    if (idx >= 0) transferEligibleIdx.add(idx);
  }
  for (const st of stations.stations) {
    if (st.routes.length >= 2) {
      const idx = schedule.stationIds.indexOf(st.id);
      if (idx >= 0) transferEligibleIdx.add(idx);
    }
  }
  for (const idx of footpathsByIdx.keys()) transferEligibleIdx.add(idx);

  interface PartialState {
    stationIdx: number;
    arriveSec: number;
    minBoardSec: number;
    departSec: number;
    nonPrefLegs: number;
    legs: JourneyLeg[];
    transfers: JourneyTransferInfo[];
    pendingWalk?: FootpathLink;
    pendingFromId?: string;
    pendingArrSec?: number;
  }

  const SAME_STATION_TRANSFER_SEC = 180; // 3 min minimum platform change
  const WALK_BUFFER_SEC = 120; // 2 min gate/platform buffer on top of walkMin
  const MAX_TRANSFER_WAIT_SEC = 45 * 60;
  const MAX_BASOETTA_WAIT_SEC = 90 * 60; // Airport rail runs on 30-60 min headways
  const MAX_FIRST_DEPART_SEC = sec + 3 * 3600;
  const MAX_TRIP_END_SEC = sec + 5 * 3600;

  const runSearch = (allowedSet: Set<JourneyModePref>): JourneyOption[] => {
    const candidateTrips = schedule.trips.filter((trip) => {
      if (!allowedSet.has(getRouteModePref(trip.r))) return false;
      const firstDep = trip.s[0][2];
      const lastArr = trip.s[trip.s.length - 1][1];
      return lastArr >= sec - 60 && firstDep <= MAX_TRIP_END_SEC;
    });

    const completed: JourneyOption[] = [];
    // Round 0 frontier: origin station (can board immediately)
    let frontier = new Map<number, PartialState[]>();
    frontier.set(origIdx, [
      {
        stationIdx: origIdx,
        arriveSec: sec - 60,
        minBoardSec: sec - 60,
        departSec: sec,
        nonPrefLegs: 0,
        legs: [],
        transfers: [],
      },
    ]);

    const pushFrontier = (map: Map<number, PartialState[]>, stIdx: number, state: PartialState) => {
      let bucket = map.get(stIdx);
      if (!bucket) {
        map.set(stIdx, [state]);
        return;
      }
      // Dominated check: if an existing state arrives earlier/same with <= nonPrefLegs and <= legs, skip
      for (const ex of bucket) {
        if (
          ex.arriveSec <= state.arriveSec &&
          ex.nonPrefLegs <= state.nonPrefLegs &&
          ex.legs.length <= state.legs.length
        ) {
          return;
        }
      }
      bucket = bucket.filter(
        (ex) =>
          !(
            state.arriveSec <= ex.arriveSec &&
            state.nonPrefLegs <= ex.nonPrefLegs &&
            state.legs.length <= ex.legs.length
          ),
      );
      bucket.push(state);
      bucket.sort((a, b) => a.nonPrefLegs - b.nonPrefLegs || a.arriveSec - b.arriveSec);
      if (bucket.length > 3) bucket.length = 3;
      map.set(stIdx, bucket);
    };

    for (let round = 0; round <= maxTransfers; round++) {
      if (frontier.size === 0) break;
      const nextFrontier = new Map<number, PartialState[]>();

      for (const trip of candidateTrips) {
        const stops = trip.s;
        const modePref = getRouteModePref(trip.r);
        const isNonPref = preferredSet.has(modePref) ? 0 : 1;

        let bestBoardState: PartialState | null = null;
        let bestBoardStopIdx = -1;
        let bestBoardDep = 0;

        for (let i = 0; i < stops.length; i++) {
          const stIdx = stops[i][0];
          const arr = stops[i][1];
          const dep = stops[i][2];

          // 1. If already riding this trip from an earlier stop, alight at destination or transfer hubs
          if (bestBoardState && i > bestBoardStopIdx && arr > bestBoardDep) {
            const toId = schedule.stationIds[stIdx];
            const fromId = schedule.stationIds[stops[bestBoardStopIdx][0]];
            const newLeg: JourneyLeg = {
              tripId: trip.id,
              trainNumber: trip.num,
              routeId: trip.r,
              headsign: trip.h || nameOf(toId),
              fromId,
              fromName: nameOf(fromId),
              toId,
              toName: nameOf(toId),
              departSec: bestBoardDep,
              arriveSec: arr,
            };

            const nextLegs = [...bestBoardState.legs, newLeg];
            const nextTransfers = [...bestBoardState.transfers];
            if (bestBoardState.legs.length > 0) {
              const prevLeg = bestBoardState.legs[bestBoardState.legs.length - 1];
              const pw = bestBoardState.pendingWalk;
              const walkMin = pw ? pw.walkMin : 0;
              const waitMin = Math.max(1, Math.round((bestBoardDep - prevLeg.arriveSec) / 60));
              nextTransfers.push({
                fromStationId: prevLeg.toId,
                fromStationName: prevLeg.toName,
                toStationId: fromId,
                toStationName: nameOf(fromId),
                waitMin,
                walkMin,
                ...(pw?.pedestrianTransferId
                  ? {
                      pedestrianTransferId: pw.pedestrianTransferId,
                      pedestrianNameId: pw.pedestrianNameId,
                      pedestrianNameEn: pw.pedestrianNameEn,
                    }
                  : {}),
              });
            }

            const firstDep = nextLegs[0].departSec;
            const nextNonPref = bestBoardState.nonPrefLegs + isNonPref;

            if (stIdx === destIdx) {
              const firstTransfer = nextTransfers[0];
              const fallbackSet = new Set<JourneyModePref>();
              for (const l of nextLegs) {
                const mp = getRouteModePref(l.routeId);
                if (!preferredSet.has(mp)) fallbackSet.add(mp);
              }
              completed.push({
                kind: nextLegs.length === 1 ? 'DIRECT' : 'TRANSFER',
                totalDurationMin: Math.max(1, Math.round((arr - firstDep) / 60)),
                departSec: firstDep,
                arriveSec: arr,
                ...(firstTransfer
                  ? {
                      transferStationId: firstTransfer.fromStationId,
                      transferStationName: firstTransfer.fromStationName,
                      waitMin: firstTransfer.waitMin,
                    }
                  : {}),
                ...(nextTransfers.length > 0 ? { transfers: nextTransfers } : {}),
                ...(fallbackSet.size > 0 ? { usedFallbackModes: [...fallbackSet] } : {}),
                legs: nextLegs,
              });
            } else if (round < maxTransfers && transferEligibleIdx.has(stIdx)) {
              // Avoid revisiting a station already visited in this journey
              const visited = nextLegs.some((l) => l.fromId === toId);
              if (!visited) {
                // Same-station transfer
                pushFrontier(nextFrontier, stIdx, {
                  stationIdx: stIdx,
                  arriveSec: arr,
                  minBoardSec: arr + SAME_STATION_TRANSFER_SEC,
                  departSec: firstDep,
                  nonPrefLegs: nextNonPref,
                  legs: nextLegs,
                  transfers: nextTransfers,
                });

                // Pedestrian walkway transfers to linked nearby stations (KRL <-> MRT <-> LRT)
                const walks = footpathsByIdx.get(stIdx);
                if (walks) {
                  for (const w of walks) {
                    if (w.toIdx === origIdx) continue;
                    if (nextLegs.some((l) => l.fromId === w.toId || l.toId === w.toId)) continue;
                    const walkSec = w.walkMin * 60 + WALK_BUFFER_SEC;
                    pushFrontier(nextFrontier, w.toIdx, {
                      stationIdx: w.toIdx,
                      arriveSec: arr + w.walkMin * 60,
                      minBoardSec: arr + walkSec,
                      departSec: firstDep,
                      nonPrefLegs: nextNonPref,
                      legs: nextLegs,
                      transfers: nextTransfers,
                      pendingWalk: w,
                      pendingFromId: toId,
                      pendingArrSec: arr,
                    });
                  }
                }
              }
            }
          }

          // 2. Check if we can board this trip cleanly at stop i from the current round's frontier
          const statesAtStop = frontier.get(stIdx);
          if (statesAtStop && i < stops.length - 1) {
            for (const st of statesAtStop) {
              if (round === 0) {
                if (dep < sec - 60 || dep > MAX_FIRST_DEPART_SEC) continue;
              } else {
                const maxWait = modePref === 'BASOETTA' ? MAX_BASOETTA_WAIT_SEC : MAX_TRANSFER_WAIT_SEC;
                if (dep < st.minBoardSec || dep > st.minBoardSec + maxWait) continue;
                const prevLeg = st.legs[st.legs.length - 1];
                if (prevLeg.tripId === trip.id) continue;
              }
              if (
                !bestBoardState ||
                st.nonPrefLegs < bestBoardState.nonPrefLegs ||
                (st.nonPrefLegs === bestBoardState.nonPrefLegs && st.departSec > bestBoardState.departSec)
              ) {
                bestBoardState = st;
                bestBoardStopIdx = i;
                bestBoardDep = dep;
              }
            }
          }
        }
      }

      frontier = nextFrontier;
    }

    return completed;
  };

  // Pass 1: Strict preferred modes only
  let rawResults = runSearch(preferredSet);

  // Pass 2: Soft fallback if strict preferred modes couldn't connect origin -> destination
  if (rawResults.length === 0 && preferredSet.size < ALL_JOURNEY_MODE_PREFS.length) {
    rawResults = runSearch(new Set<JourneyModePref>(ALL_JOURNEY_MODE_PREFS));
  }

  // Deduplicate by exact trip chain
  const seen = new Set<string>();
  const unique = rawResults.filter((opt) => {
    const key = opt.legs.map((l) => `${l.tripId}:${l.fromId}->${l.toId}`).join('|');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  // Sort: fewest non-preferred fallback legs first, then by user priority (fastest vs fewest_transfers)
  unique.sort((a, b) => {
    const aNonPref = a.legs.filter((l) => !preferredSet.has(getRouteModePref(l.routeId))).length;
    const bNonPref = b.legs.filter((l) => !preferredSet.has(getRouteModePref(l.routeId))).length;
    if (aNonPref !== bNonPref) return aNonPref - bNonPref;

    if (priority === 'fewest_transfers') {
      if (a.legs.length !== b.legs.length) return a.legs.length - b.legs.length;
      return a.arriveSec - b.arriveSec || a.totalDurationMin - b.totalDurationMin;
    }

    // Fastest: prefer direct/fewer transfers slightly when arrival is within 2 min
    if (Math.abs(a.arriveSec - b.arriveSec) <= 120 && a.legs.length !== b.legs.length) {
      return a.legs.length - b.legs.length;
    }
    return a.arriveSec - b.arriveSec || a.totalDurationMin - b.totalDurationMin;
  });

  return unique.slice(0, limit);
}
