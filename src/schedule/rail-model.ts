import {
  ROUTE_COLORS,
  type ActiveTrainMeta,
  type RouteId,
  type ScheduleAsset,
  type StationBoard,
  type StationInfo,
  type StationsAsset,
} from '../data/types.js';

export const RAIL_MAX_NODES = 4;
export const RAIL_ORIGIN_PCT = 8;
export const RAIL_TARGET_PCT = 92;
export const RAIL_NODE_GAP_PCT = 28;
export const RAIL_AT_TARGET_ETA_SEC = 30;
/** Seconds before scheduled departure when an originating terminus train is in standby/layover (> 5 min) */
export const RAIL_STANDBY_ETA_SEC = 300;
/** Seconds after departure during which a departing train visibly glides off the right edge before removal */
export const RAIL_DEPART_EXIT_SEC = 28;
/** Compact collision gap (24%) with vertical staggering for narrow ETA/status chips ("11 mnt", "Di stasiun") */
export const RAIL_STAGGER_GAP_PCT = 24;

export interface RailStopNode {
  stationId: string;
  label: string;
  positionPct: number;
  isTarget: boolean;
}

export type RailTrainMotionPhase = 'STOPPED' | 'TRANSITION' | 'MOVING';

export interface RailTrainMarker {
  tripId: string;
  trainNumber: string;
  headsign: string;
  positionPct: number;
  etaSec: number;
  arrivalSec: number;
  atTarget: boolean;
  /** True when the train is still upstream beyond the 4 displayed nodes (rendered as outlined « ETA chip) */
  isOutsideWindow: boolean;
  /** True while the train is actively departing past the target station off the right edge */
  isDeparting: boolean;
  /** 0..1 progress of leaving the station illustration before disappearing */
  departProgress: number;
  /** True when the train originates at this station (0 upstream stops) */
  isOriginating?: boolean;
  /** True when this station is the train's final terminating station */
  isTerminating?: boolean;
  /** True when the train is in a longer scheduled layover/standby waiting to re-operate at a first/last station */
  isStandby?: boolean;
  /** STOPPED = at station, TRANSITION = departing/arriving (blinking chevron), MOVING = cruising (looping chevron) */
  motionPhase: RailTrainMotionPhase;
  /** 0 = normal above rail, 1 = staggered higher so adjacent train badges never collide */
  staggerRow: 0 | 1;
}

export interface NextServiceInfo {
  /** Service time (seconds since 00:00 WIB) when the next trip begins operating */
  serviceResumeSec: number;
  /** Scheduled arrival time (seconds since 00:00 WIB) of that next trip at this target station */
  nextArrivalSec: number;
  /** True when no more trains remain today and the next service is tomorrow morning */
  isTomorrow: boolean;
  trainNumber: string;
}

export interface LaneRailModel {
  nodes: RailStopNode[];
  trains: RailTrainMarker[];
  empty: boolean;
  /** True when target station is the first/origin station (rail flipped: origin on left -> next 3 stations right) */
  isOriginMode?: boolean;
  /** ETA (min) of the 2nd scheduled departure when in origin mode (shown cleanly without stacking pills) */
  nextOriginEtaMin?: number | null;
  nextService?: NextServiceInfo | null;
}

export interface StationLaneIllustration {
  id: string;
  laneId: string | null;
  boardCode: string | null;
  routeId: RouteId;
  color: string;
  title: string;
  directionLabel: string;
  /** Sourced schematic platform/track info if available (null when unavailable — never invented) */
  platformInfo: { id: string; en: string } | null;
  isActive: boolean;
  candidate: boolean;
  rail: LaneRailModel;
}

export function extractSourcedPlatformInfo(
  label: string,
  direction: string,
  provenance: string,
  candidate: boolean,
): { trackNum: number; id: string; en: string; shortId: string; shortEn: string } | null {
  if (candidate || provenance !== 'sourced') return null;
  const m = /^Jalur\s+(\d+)/i.exec(label.trim());
  if (!m) return null;
  const trackNum = Number(m[1]);
  const low = `${label} ${direction}`.toLowerCase();
  const isUpper = low.includes('upper');
  const isGround = low.includes('ground');
  const isArrOnly = low.includes('arrival only');
  const isDepOnly = low.includes('departure only');
  const isFallback = low.includes('arrival platform fallback');
  const isTerminus = low.includes('terminus');

  let detailId = '';
  let detailEn = '';
  if (isUpper) {
    detailId = ' · Atas';
    detailEn = ' · Upper';
  } else if (isGround) {
    detailId = ' · Dasar';
    detailEn = ' · Ground';
  } else if (isArrOnly) {
    detailId = ' · Kedatangan';
    detailEn = ' · Arrival';
  } else if (isDepOnly) {
    detailId = ' · Keberangkatan';
    detailEn = ' · Departure';
  } else if (isFallback) {
    detailId = ' · Cadangan tiba';
    detailEn = ' · Fallback';
  } else if (isTerminus) {
    detailId = ' · Terminus';
    detailEn = ' · Terminus';
  }

  return {
    trackNum,
    id: `Peron ${trackNum}${detailId} · Skematik`,
    en: `Platform ${trackNum}${detailEn} · Schematic`,
    shortId: `Peron ${trackNum}${isUpper ? ' · Atas' : isGround ? ' · Dasar' : ''}`,
    shortEn: `Platform ${trackNum}${isUpper ? ' · Upper' : isGround ? ' · Ground' : ''}`,
  };
}

function shortName(name: string): string {
  const titled = name
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
    .replace(/\b(Hi|Bni|Asean|Mrt)\b/g, (m) => m.toUpperCase());
  return titled.length > 13 ? `${titled.slice(0, 12)}…` : titled;
}

/** Matches the smooth acceleration/deceleration curve used by ScheduleEngine */
function smoothKinematics(rawT: number): number {
  const t = Math.max(0, Math.min(1, rawT));
  const s = t * t * (3 - 2 * t);
  return 0.65 * t + 0.35 * s;
}

interface ApproachCandidate {
  tripId: string;
  trainNumber: string;
  headsign: string;
  dirId: number;
  etaSec: number;
  arrivalSec: number;
  targetPosInTrip: number;
  stops: [number, number, number][];
  atTarget: boolean;
  isDeparting: boolean;
  isTerminating: boolean;
  departProgress: number;
  motionPhase: RailTrainMotionPhase;
  stopFloatPos: number;
}

function collectApproachCandidates(
  schedule: ScheduleAsset,
  targetIdx: number,
  routeId: RouteId,
  sec: number,
  windowSec: number,
  directionFilter?: number | null,
): ApproachCandidate[] {
  const candidates: ApproachCandidate[] = [];

  for (const trip of schedule.trips) {
    if (trip.r !== routeId) continue;
    if (directionFilter !== undefined && directionFilter !== null && trip.d !== directionFilter) continue;

    const stops = trip.s;
    const tPos = stops.findIndex((s) => s[0] === targetIdx);
    if (tPos < 0) continue;

    const arrAtTarget = stops[tPos][1];
    const depAtTarget = stops[tPos][2];
    const isTerminating = tPos === stops.length - 1;
    const maxAfterDep = isTerminating ? 8 : RAIL_DEPART_EXIT_SEC;
    const eta = arrAtTarget - sec;
    // Include trains arriving within windowSec, currently dwelling, or actively departing (glide off right edge then remove)
    if (eta > windowSec || sec > depAtTarget + maxAfterDep) continue;

    let stopFloatPos = 0;
    let atTarget = false;
    let isDeparting = false;
    let departProgress = 0;
    let motionPhase: RailTrainMotionPhase = 'STOPPED';
    if (sec > depAtTarget && !isTerminating) {
      // Actively departing: glide smoothly past the target station until no longer visible
      stopFloatPos = tPos;
      atTarget = true;
      isDeparting = true;
      departProgress = Math.max(0, Math.min(1, (sec - depAtTarget) / RAIL_DEPART_EXIT_SEC));
      motionPhase = 'TRANSITION';
    } else if (sec >= arrAtTarget - RAIL_AT_TARGET_ETA_SEC && sec <= depAtTarget + (isTerminating ? 8 : 0)) {
      stopFloatPos = tPos;
      atTarget = true;
      motionPhase = sec < arrAtTarget ? 'TRANSITION' : 'STOPPED';
    } else if (sec < stops[0][2]) {
      stopFloatPos = 0;
      motionPhase = 'STOPPED';
    } else {
      for (let i = 0; i < tPos; i++) {
        const [, a, d] = stops[i];
        const [, nextA] = stops[i + 1];
        if (sec >= a && sec <= d) {
          stopFloatPos = i;
          motionPhase = 'STOPPED';
          break;
        }
        if (sec > d && sec <= nextA) {
          const rawFrac = (sec - d) / Math.max(1, nextA - d);
          const frac = smoothKinematics(rawFrac);
          stopFloatPos = i + frac;
          // Departing (first 22%) or arriving (last 22%) = 1 chevron; cruising middle = 2 chevrons
          motionPhase = rawFrac < 0.22 || rawFrac > 0.78 ? 'TRANSITION' : 'MOVING';
          break;
        }
      }
    }

    candidates.push({
      tripId: trip.id,
      trainNumber: trip.num,
      headsign: trip.h || schedule.stationIds[stops[stops.length - 1][0]],
      dirId: trip.d,
      etaSec: Math.max(0, Math.round(eta)),
      arrivalSec: arrAtTarget,
      targetPosInTrip: tPos,
      stops,
      atTarget,
      isDeparting,
      isTerminating,
      departProgress,
      motionPhase,
      stopFloatPos,
    });
  }

  candidates.sort((a, b) => a.etaSec - b.etaSec || a.arrivalSec - b.arrivalSec);
  return candidates;
}

function findNextScheduledService(
  schedule: ScheduleAsset,
  stationsById: Map<string, StationInfo>,
  targetIdx: number,
  routeId: RouteId,
  sec: number,
  directionFilter?: number | null,
  laneDirection?: string | null,
): { nextService: NextServiceInfo; stops: [number, number, number][]; targetPos: number } | null {
  type PickedSvc = {
    delta: number;
    info: NextServiceInfo;
    stops: [number, number, number][];
    targetPos: number;
  };
  let bestToday: PickedSvc | null = null;
  let bestTomorrow: PickedSvc | null = null;

  const passes =
    laneDirection || (directionFilter !== undefined && directionFilter !== null) ? [true, false] : [true];
  for (const strictDir of passes) {
    for (const trip of schedule.trips) {
      if (trip.r !== routeId) continue;
      const stops = trip.s;
      const tPos = stops.findIndex((s) => s[0] === targetIdx);
      if (tPos < 0) continue;

      if (strictDir) {
        if (laneDirection) {
          const hs = trip.h || schedule.stationIds[stops[stops.length - 1][0]];
          if (!matchDirectionTokens(laneDirection, hs, stops, tPos, schedule.stationIds, stationsById)) {
            continue;
          }
        } else if (directionFilter !== undefined && directionFilter !== null && trip.d !== directionFilter) {
          continue;
        }
      }

      const firstDep = stops[0][2];
      const arrAtTarget = stops[tPos][1];
      if (arrAtTarget >= sec) {
        const delta = arrAtTarget - sec;
        if (!bestToday || delta < bestToday.delta) {
          bestToday = {
            delta,
            info: {
              serviceResumeSec: firstDep,
              nextArrivalSec: arrAtTarget,
              isTomorrow: false,
              trainNumber: trip.num,
            },
            stops,
            targetPos: tPos,
          };
        }
      }
      if (!bestTomorrow || arrAtTarget < bestTomorrow.delta) {
        bestTomorrow = {
          delta: arrAtTarget,
          info: {
            serviceResumeSec: firstDep,
            nextArrivalSec: arrAtTarget,
            isTomorrow: true,
            trainNumber: trip.num,
          },
          stops,
          targetPos: tPos,
        };
      }
    }
    if (bestToday || bestTomorrow) break;
  }

  const chosen = bestToday ?? bestTomorrow;
  return chosen ? { nextService: chosen.info, stops: chosen.stops, targetPos: chosen.targetPos } : null;
}

function buildRailFromCandidates(
  schedule: ScheduleAsset,
  stations: StationsAsset,
  targetStationId: string,
  candidates: ApproachCandidate[],
  routeId?: RouteId,
  nextServiceFallback?: { nextService: NextServiceInfo; stops: [number, number, number][]; targetPos: number } | null,
): LaneRailModel {
  const targetStation = stations.stations.find((s) => s.id === targetStationId);
  const targetLabel = shortName(targetStation?.name || targetStationId);
  const picked = candidates.slice(0, 2);

  if (picked.length === 0) {
    // Still render up to 4 upstream station nodes from the next scheduled trip so the track diagram stays informative
    if (nextServiceFallback && nextServiceFallback.stops.length > 0) {
      const tPos = nextServiceFallback.targetPos;
      const startIdx = Math.max(0, tPos - (RAIL_MAX_NODES - 1));
      const slice = nextServiceFallback.stops.slice(startIdx, tPos + 1);
      const nodeCount = slice.length;
      const nodes: RailStopNode[] = slice.map((entry, idx) => {
        const stId = schedule.stationIds[entry[0]];
        const st = stations.stations.find((s) => s.id === stId);
        const stepsBeforeTarget = nodeCount - 1 - idx;
        return {
          stationId: stId,
          label: shortName(st?.name || stId),
          positionPct: RAIL_TARGET_PCT - stepsBeforeTarget * RAIL_NODE_GAP_PCT,
          isTarget: idx === nodeCount - 1,
        };
      });
      return {
        nodes,
        trains: [],
        empty: true,
        nextService: nextServiceFallback.nextService,
      };
    }
    return {
      nodes: [{ stationId: targetStationId, label: targetLabel, positionPct: RAIL_TARGET_PCT, isTarget: true }],
      trains: [],
      empty: true,
      nextService: null,
    };
  }

  // Always pick the candidate with the most upstream stops so all 4 station nodes stay visible
  // (even when the nearest train originated at targetStationId!).
  let nodeTemplateStops = picked[0].stops;
  let nodeTemplatePos = picked[0].targetPosInTrip;
  for (const c of candidates) {
    if (c.targetPosInTrip > nodeTemplatePos) {
      nodeTemplateStops = c.stops;
      nodeTemplatePos = c.targetPosInTrip;
      if (nodeTemplatePos >= RAIL_MAX_NODES - 1) break;
    }
  }
  // If all current-window trains originated at targetStation, check schedule.trips on the same route & direction
  if (nodeTemplatePos < RAIL_MAX_NODES - 1 && routeId) {
    const targetIdx = schedule.stationIds.indexOf(targetStationId);
    const dirId = picked[0].dirId;
    if (targetIdx >= 0) {
      for (const trip of schedule.trips) {
        if (trip.r !== routeId || trip.d !== dirId) continue;
        const tPos = trip.s.findIndex((s) => s[0] === targetIdx);
        if (tPos > nodeTemplatePos) {
          nodeTemplateStops = trip.s;
          nodeTemplatePos = tPos;
          if (nodeTemplatePos >= RAIL_MAX_NODES - 1) break;
        }
      }
    }
  }

  const isOriginMode = nodeTemplatePos === 0 && nodeTemplateStops.length >= 2;

  if (isOriginMode) {
    // Reversed Departure Rail: target origin station on LEFT (8%), next up to 3 downstream stations to the right
    const slice = nodeTemplateStops.slice(0, RAIL_MAX_NODES);
    const nodes: RailStopNode[] = slice.map((entry, idx) => {
      const stId = schedule.stationIds[entry[0]];
      const st = stations.stations.find((s) => s.id === stId);
      return {
        stationId: stId,
        label: shortName(st?.name || stId),
        positionPct: RAIL_ORIGIN_PCT + idx * RAIL_NODE_GAP_PCT,
        isTarget: idx === 0,
      };
    });

    const departing = candidates.find((c) => c.isDeparting);
    const upcoming = candidates.filter((c) => !c.isDeparting);
    const nextUp = upcoming[0];
    const secondUp = upcoming[1];
    const trains: RailTrainMarker[] = [];

    if (nextUp) {
      trains.push({
        tripId: nextUp.tripId,
        trainNumber: nextUp.trainNumber,
        headsign: nextUp.headsign,
        positionPct: RAIL_ORIGIN_PCT,
        etaSec: nextUp.etaSec,
        arrivalSec: nextUp.arrivalSec,
        atTarget: nextUp.atTarget,
        isOutsideWindow: false,
        isDeparting: false,
        departProgress: 0,
        isOriginating: true,
        isTerminating: false,
        isStandby: nextUp.etaSec > RAIL_STANDBY_ETA_SEC,
        motionPhase: nextUp.atTarget ? 'TRANSITION' : 'STOPPED',
        staggerRow: 0,
      });
    }
    if (departing) {
      const depPct = Math.round((RAIL_ORIGIN_PCT + departing.departProgress * RAIL_NODE_GAP_PCT) * 10) / 10;
      trains.push({
        tripId: departing.tripId,
        trainNumber: departing.trainNumber,
        headsign: departing.headsign,
        positionPct: depPct,
        etaSec: 0,
        arrivalSec: departing.arrivalSec,
        atTarget: true,
        isOutsideWindow: false,
        isDeparting: true,
        departProgress: departing.departProgress,
        isOriginating: true,
        isTerminating: false,
        isStandby: false,
        motionPhase: 'TRANSITION',
        staggerRow: 0,
      });
    }

    return {
      nodes,
      trains,
      empty: false,
      isOriginMode: true,
      nextOriginEtaMin: secondUp ? Math.max(1, Math.round(secondUp.etaSec / 60)) : null,
    };
  }

  const startIdx = Math.max(0, nodeTemplatePos - (RAIL_MAX_NODES - 1));
  const slice = nodeTemplateStops.slice(startIdx, nodeTemplatePos + 1);
  const nodeCount = slice.length;

  const nodes: RailStopNode[] = slice.map((entry, idx) => {
    const stId = schedule.stationIds[entry[0]];
    const st = stations.stations.find((s) => s.id === stId);
    const stepsBeforeTarget = nodeCount - 1 - idx;
    return {
      stationId: stId,
      label: shortName(st?.name || stId),
      positionPct: RAIL_TARGET_PCT - stepsBeforeTarget * RAIL_NODE_GAP_PCT,
      isTarget: idx === nodeCount - 1,
    };
  });

  const nodeIdxByStation = new Map<string, number>();
  nodes.forEach((n, idx) => nodeIdxByStation.set(n.stationId, idx));
  const minPct = nodes[0].positionPct;

  const trains: RailTrainMarker[] = picked.map((c) => {
    let rawPct: number;
    let isOutsideWindow = false;
    if (c.isDeparting) {
      // Smoothly glide past the target station off the right edge of the rail illustration
      rawPct = RAIL_TARGET_PCT + c.departProgress * 22;
    } else if (c.atTarget) {
      rawPct = RAIL_TARGET_PCT;
    } else {
      // Map the train's exact stop interval directly onto the displayed station nodes
      const segLo = Math.floor(c.stopFloatPos);
      const segFrac = c.stopFloatPos - segLo;
      const loStId = schedule.stationIds[c.stops[Math.min(segLo, c.stops.length - 1)][0]];
      const hiStId = schedule.stationIds[c.stops[Math.min(segLo + 1, c.stops.length - 1)][0]];
      const loNodeIdx = nodeIdxByStation.get(loStId);
      const hiNodeIdx = nodeIdxByStation.get(hiStId);

      if (loNodeIdx !== undefined && hiNodeIdx !== undefined) {
        const loPct = nodes[loNodeIdx].positionPct;
        const hiPct = nodes[hiNodeIdx].positionPct;
        rawPct = loPct + (hiPct - loPct) * segFrac;
      } else {
        const stopsBeforeTarget = Math.max(0, c.targetPosInTrip - c.stopFloatPos);
        rawPct = RAIL_TARGET_PCT - stopsBeforeTarget * RAIL_NODE_GAP_PCT;
        if (stopsBeforeTarget > nodeCount - 1 + 0.02 || rawPct < minPct - 0.5) {
          isOutsideWindow = true;
        }
      }
      rawPct = Math.max(minPct, Math.min(RAIL_TARGET_PCT, rawPct));
    }

    const isOriginating = c.targetPosInTrip === 0;
    const isStandby =
      (c.isTerminating && c.atTarget) ||
      (isOriginating && !c.isDeparting && c.etaSec > RAIL_STANDBY_ETA_SEC);

    return {
      tripId: c.tripId,
      trainNumber: c.trainNumber,
      headsign: c.headsign,
      positionPct: Math.round(rawPct * 10) / 10,
      etaSec: c.etaSec,
      arrivalSec: c.arrivalSec,
      atTarget: c.atTarget,
      isOutsideWindow,
      isDeparting: c.isDeparting,
      departProgress: c.departProgress,
      isOriginating,
      isTerminating: c.isTerminating,
      isStandby,
      motionPhase: c.motionPhase,
      staggerRow: 0,
    };
  });

  // Stagger second marker vertically when close to the first so pills never collide
  if (trains.length === 2 && Math.abs(trains[0].positionPct - trains[1].positionPct) < RAIL_STAGGER_GAP_PCT) {
    trains[1].staggerRow = 1;
  }

  return { nodes, trains, empty: false };
}

/**
 * Build a max-4-node horizontal approach rail diagram ending at `targetStationId`,
 * showing up to 2 nearest approaching/at-station trains from the reference GTFS schedule.
 */
export function buildLaneRailModel(
  schedule: ScheduleAsset,
  stations: StationsAsset,
  targetStationId: string,
  routeId: RouteId,
  serviceSeconds: number,
  windowSec = 30 * 60,
  directionFilter?: number | null,
  laneDirection?: string | null,
): LaneRailModel {
  const sec = ((serviceSeconds % 86400) + 86400) % 86400;
  const targetIdx = schedule.stationIds.indexOf(targetStationId);
  const targetStation = stations.stations.find((s) => s.id === targetStationId);
  const targetLabel = shortName(targetStation?.name || targetStationId);

  if (targetIdx < 0) {
    return {
      nodes: [{ stationId: targetStationId, label: targetLabel, positionPct: RAIL_TARGET_PCT, isTarget: true }],
      trains: [],
      empty: true,
    };
  }

  const stationsById = new Map(stations.stations.map((s) => [s.id, s]));
  const pickForWindow = (wSec: number): ApproachCandidate[] => {
    let found: ApproachCandidate[] = [];
    if (laneDirection) {
      const allRoute = collectApproachCandidates(schedule, targetIdx, routeId, sec, wSec, null);
      found = allRoute.filter((c) =>
        matchDirectionTokens(laneDirection, c.headsign, c.stops, c.targetPosInTrip, schedule.stationIds, stationsById),
      );
    }
    if (found.length === 0) {
      found = collectApproachCandidates(schedule, targetIdx, routeId, sec, wSec, directionFilter);
    }
    if (found.length === 0 && directionFilter !== undefined && directionFilter !== null) {
      found = collectApproachCandidates(schedule, targetIdx, routeId, sec, wSec, null);
    }
    return found;
  };

  let candidates = pickForWindow(windowSec);
  if (candidates.length === 0) {
    // Even if >30m away, show any currently operating train heading to this track
    const remainingToday = pickForWindow(24 * 3600);
    candidates = remainingToday.filter((c) => sec >= c.stops[0][2]);
  }
  const nextSvc =
    candidates.length === 0
      ? findNextScheduledService(schedule, stationsById, targetIdx, routeId, sec, directionFilter, laneDirection)
      : null;
  return buildRailFromCandidates(schedule, stations, targetStationId, candidates, routeId, nextSvc);
}

/**
 * Build separated per-track-lane arrival illustrations (max 4 nodes, up to 2 incoming trains each)
 * for EVERY station — showing every active schematic track lane on big interchange boards
 * (like Manggarai) and every active route+direction track on all regular stations.
 */
function matchDirectionTokens(
  laneDirection: string,
  tripHeadsign: string,
  stops: [number, number, number][],
  targetPos: number,
  stationIds: string[],
  stationsById: Map<string, StationInfo>,
): boolean {
  const dir = laneDirection.toLowerCase();
  if (!dir) return false;
  const hs = tripHeadsign.toLowerCase();
  // Direct headsign match (e.g. "toward Jakarta Kota" vs "JAKARTA KOTA", "toward Bogor" vs "BOGOR")
  const tokens = dir
    .replace(/toward|arah|via|ke|\/|,|→/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3);
  if (tokens.some((tok) => hs.includes(tok))) return true;
  // Also check downstream station names after targetPos
  for (let i = targetPos + 1; i < stops.length; i++) {
    const stId = stationIds[stops[i][0]];
    const stName = (stationsById.get(stId)?.name || stId).toLowerCase();
    if (tokens.some((tok) => stName.includes(tok))) return true;
  }
  return false;
}

export function buildStationLaneRails(
  schedule: ScheduleAsset,
  stations: StationsAsset,
  station: StationInfo,
  board: StationBoard | null,
  activeRoutes: Record<string, boolean>,
  serviceSeconds: number,
  windowSec = 45 * 60,
): StationLaneIllustration[] {
  const sec = ((serviceSeconds % 86400) + 86400) % 86400;
  const targetIdx = schedule.stationIds.indexOf(station.id);
  if (targetIdx < 0) return [];

  const stationsById = new Map(stations.stations.map((s) => [s.id, s]));
  const result: StationLaneIllustration[] = [];

  if (board && board.lanes.length > 0) {
    for (const lane of board.lanes) {
      const pickBoardCandidates = (wSec: number): ApproachCandidate[] => {
        const allRouteCandidates = collectApproachCandidates(schedule, targetIdx, lane.routeId, sec, wSec, null);
        let matched = lane.direction
          ? allRouteCandidates.filter((c) =>
              matchDirectionTokens(lane.direction!, c.headsign, c.stops, c.targetPosInTrip, schedule.stationIds, stationsById),
            )
          : [];
        if (matched.length === 0) {
          const dirFilter = lane.pairDir === 'A' ? 0 : 1;
          matched = allRouteCandidates.filter((c) => c.dirId === dirFilter);
        }
        return matched;
      };

      let candidates = pickBoardCandidates(windowSec);
      if (candidates.length === 0) {
        // Show any currently operating train heading to this lane even if >30–45 min away
        const remainingToday = pickBoardCandidates(24 * 3600);
        candidates = remainingToday.filter((c) => sec >= c.stops[0][2]);
      }
      const activeLimitSec = lane.routeId === 'BASOETTA' ? 30 * 60 : 45 * 60;
      const hasTrainWithinWindow = candidates.some((c) => c.etaSec <= activeLimitSec);
      const isActive = !lane.candidate && hasTrainWithinWindow;
      if (lane.candidate && candidates.length === 0) continue;

      const dirFilter = lane.pairDir === 'A' ? 0 : 1;
      const nextSvc =
        candidates.length === 0
          ? findNextScheduledService(schedule, stationsById, targetIdx, lane.routeId, sec, dirFilter, lane.direction)
          : null;
      const rail = buildRailFromCandidates(schedule, stations, station.id, candidates, lane.routeId, nextSvc);
      const shortLane = lane.label.replace(/\s*\([^)]*\)/, '');
      const dirText =
        lane.direction ||
        (candidates[0]?.headsign ? `→ ${candidates[0].headsign}` : lane.pairDir === 'A' ? 'Arah A' : 'Arah B');
      const parsedPlat = extractSourcedPlatformInfo(lane.label, lane.direction, lane.provenance, Boolean(lane.candidate));

      result.push({
        id: `${board.code}:${lane.id}`,
        laneId: lane.id,
        boardCode: board.code,
        routeId: lane.routeId,
        color: lane.color,
        title: shortLane,
        directionLabel: dirText,
        platformInfo: parsedPlat ? { id: parsedPlat.id, en: parsedPlat.en } : null,
        isActive,
        candidate: Boolean(lane.candidate),
        rail,
      });
    }
    if (result.length > 0) {
      // Merge identical same-direction island-platform pairs (e.g. Manggarai Jalur 9 & Jalur 10 -> "Jalur 9–10")
      // so commuters don't see duplicate cards when PPKA dynamically dispatches between paired tracks.
      const merged: StationLaneIllustration[] = [];
      const groupIndexByKey = new Map<string, number>();

      const normalizeDirKey = (d: string) =>
        d
          .toLowerCase()
          .replace(/^toward\s+|^arah\s+|^→\s*/i, '')
          .replace(/\s*\(pair[^)]*\)/i, '')
          .replace(/\s+/g, ' ')
          .trim();

      const extractNums = (text: string): number[] =>
        (text.match(/\d+/g) || []).map(Number).filter((n) => Number.isFinite(n));

      for (const item of result) {
        const trainSig = item.rail.trains.map((t) => t.tripId).join(',');
        const key = `${item.routeId}|${item.candidate ? 'c' : 's'}|${normalizeDirKey(item.directionLabel)}|${trainSig}`;
        const existingIdx = groupIndexByKey.get(key);
        if (existingIdx === undefined) {
          groupIndexByKey.set(key, merged.length);
          merged.push(item);
        } else {
          const base = merged[existingIdx];
          const nums = [...new Set([...extractNums(base.title), ...extractNums(item.title)])].sort((a, b) => a - b);
          if (nums.length >= 2) {
            const range = `${nums[0]}–${nums[nums.length - 1]}`;
            base.title = `Jalur ${range}`;
            if (base.platformInfo) {
              const idSuffix = base.platformInfo.id.replace(/^Peron\s+[\d–-]+/i, '').trim();
              const enSuffix = base.platformInfo.en.replace(/^Platform\s+[\d–-]+/i, '').trim();
              base.platformInfo = {
                id: `Peron ${range}${idSuffix ? ` ${idSuffix}` : ''} · PPKA dinamis`,
                en: `Platform ${range}${enSuffix ? ` ${enSuffix}` : ''} · Dynamic dispatch`,
              };
            }
          }
          base.isActive = base.isActive || item.isActive;
        }
      }
      return merged;
    }
  }

  // Regular stations (no schematic board): separate by actual upstream approach station (both directions!)
  for (const routeId of station.routes) {
    const color = ROUTE_COLORS[routeId];
    const allCandidates = collectApproachCandidates(schedule, targetIdx, routeId, sec, windowSec, null);

    // Bucket approaching trains by their immediate previous stop before targetIdx (true physical direction)
    const buckets = new Map<string, ApproachCandidate[]>();
    for (const c of allCandidates) {
      const prevStId = c.targetPosInTrip > 0 ? schedule.stationIds[c.stops[c.targetPosInTrip - 1][0]] : 'ORIGIN';
      const nextStId =
        c.targetPosInTrip + 1 < c.stops.length ? schedule.stationIds[c.stops[c.targetPosInTrip + 1][0]] : 'TERM';
      const dirKey = prevStId !== 'ORIGIN' ? `from:${prevStId}` : `to:${nextStId}`;
      if (!buckets.has(dirKey)) buckets.set(dirKey, []);
      buckets.get(dirKey)!.push(c);
    }

    // If a station is on a 2-track line and only 1 direction had trains in the current window,
    // widen to any currently operating train heading to this station so both tracks are shown.
    if (buckets.size < 2) {
      const wider = collectApproachCandidates(schedule, targetIdx, routeId, sec, 24 * 3600, null).filter(
        (c) => c.etaSec <= 120 * 60 || sec >= c.stops[0][2],
      );
      for (const c of wider) {
        const prevStId = c.targetPosInTrip > 0 ? schedule.stationIds[c.stops[c.targetPosInTrip - 1][0]] : 'ORIGIN';
        const nextStId =
          c.targetPosInTrip + 1 < c.stops.length ? schedule.stationIds[c.stops[c.targetPosInTrip + 1][0]] : 'TERM';
        const dirKey = prevStId !== 'ORIGIN' ? `from:${prevStId}` : `to:${nextStId}`;
        if (!buckets.has(dirKey)) buckets.set(dirKey, [c]);
      }
    }

    if (buckets.size === 0) {
      const nextSvc = findNextScheduledService(schedule, stationsById, targetIdx, routeId, sec, null, null);
      const rail = buildRailFromCandidates(schedule, stations, station.id, [], routeId, nextSvc);
      result.push({
        id: `${station.id}:${routeId}:lane1`,
        laneId: null,
        boardCode: null,
        routeId,
        color,
        title: 'Jalur 1',
        directionLabel: routeId === 'BASOETTA' ? 'KA Bandara' : routeId,
        platformInfo: null,
        isActive: false,
        candidate: false,
        rail,
      });
      continue;
    }

    const activeLimitSec = routeId === 'BASOETTA' ? 30 * 60 : 45 * 60;
    let laneNum = 1;
    for (const [, dirCandidates] of buckets) {
      dirCandidates.sort((a, b) => a.etaSec - b.etaSec || a.arrivalSec - b.arrivalSec);
      const rail = buildRailFromCandidates(schedule, stations, station.id, dirCandidates, routeId);
      const headsign = dirCandidates[0]?.headsign || '';
      const shortHs = headsign
        ? headsign
            .toLowerCase()
            .replace(/\b\w/g, (ch) => ch.toUpperCase())
            .replace(/\b(Hi|Bni|Asean|Mrt)\b/g, (m) => m.toUpperCase())
        : `Arah ${laneNum}`;

      result.push({
        id: `${station.id}:${routeId}:lane${laneNum}`,
        laneId: null,
        boardCode: null,
        routeId,
        color,
        title: `Jalur ${laneNum}`,
        directionLabel: `→ ${shortHs}`,
        platformInfo: null,
        isActive: dirCandidates.some((c) => c.etaSec <= activeLimitSec),
        candidate: false,
        rail,
      });
      laneNum++;
    }
  }

  return result;
}

export interface RouteVerticalTrain {
  tripId: string;
  trainNumber: string;
  routeId: RouteId;
  headsign: string;
  nextStationId: string;
  nextStationName: string;
  etaToNextSec: number;
  atStation: boolean;
  motionPhase: RailTrainMotionPhase;
  /** 'DOWN' = moving down the vertical list (index increasing), 'UP' = moving up (index decreasing) */
  verticalDir: 'DOWN' | 'UP';
  /** 0..1 progress from upper station to lower station along this segment */
  segmentFrac: number;
}

export interface RouteVerticalStation {
  stationId: string;
  station: StationInfo;
  label: string;
  isTerminus: boolean;
  /** Trains currently stopped/dwelling at this station */
  atStationTrains: RouteVerticalTrain[];
  /** Trains currently moving in the segment immediately below this station (between station[i] and station[i+1]) */
  betweenNextTrains: RouteVerticalTrain[];
}

export interface RouteVerticalModel {
  routeId: RouteId;
  color: string;
  startLabel: string;
  endLabel: string;
  totalActiveTrains: number;
  stations: RouteVerticalStation[];
}

function titleCaseStation(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
    .replace(/\b(Hi|Bni|Asean|Mrt)\b/g, (m) => m.toUpperCase());
}

/**
 * Build a complete vertical route-track model containing ALL ordered stations along `routeId`
 * and ALL currently active trains placed accurately at their station or between consecutive stations,
 * with exact ETA to their next station and motion phase (|, ›, »).
 */
export function buildRouteVerticalModel(
  schedule: ScheduleAsset,
  stationsAsset: StationsAsset,
  routeId: RouteId,
  activeTrains: ActiveTrainMeta[],
  serviceSeconds: number,
): RouteVerticalModel {
  const sec = ((serviceSeconds % 86400) + 86400) % 86400;
  const stationById = new Map(stationsAsset.stations.map((s) => [s.id, s]));
  const routeTrips = schedule.trips.filter((t) => t.r === routeId);

  // Pick the longest canonical trip on this route as the ordered vertical spine
  let longest = routeTrips[0];
  for (const t of routeTrips) {
    if (t.s.length > (longest?.s.length ?? 0)) longest = t;
  }

  let orderedIds: string[] = longest ? longest.s.map((entry) => schedule.stationIds[entry[0]]) : [];
  // Orient Tangerang & Tanjung Priok intuitively from central hub outward (DU -> TNG, JAKK -> TPK)
  if (routeId === 'TANGERANG' && orderedIds[0] === 'TNG') orderedIds = [...orderedIds].reverse();
  if (routeId === 'TANJUNGPRIUK' && orderedIds[0] === 'TPK') orderedIds = [...orderedIds].reverse();
  const mainEndId = orderedIds[orderedIds.length - 1] || '';

  // Append any branch/loop stations on this route not in the primary longest trip (e.g. Nambo branch or Pasar Senen loop)
  const seen = new Set(orderedIds);
  for (const t of routeTrips) {
    for (const entry of t.s) {
      const id = schedule.stationIds[entry[0]];
      if (id && !seen.has(id) && stationById.has(id)) {
        seen.add(id);
        orderedIds.push(id);
      }
    }
  }

  const indexById = new Map<string, number>();
  orderedIds.forEach((id, idx) => indexById.set(id, idx));

  const verticalStations: RouteVerticalStation[] = [];
  for (let idx = 0; idx < orderedIds.length; idx++) {
    const id = orderedIds[idx];
    const st = stationById.get(id);
    if (!st) continue;
    verticalStations.push({
      stationId: id,
      station: st,
      label: titleCaseStation(st.name),
      isTerminus: idx === 0 || idx === orderedIds.length - 1,
      atStationTrains: [],
      betweenNextTrains: [],
    });
  }

  const tripById = new Map(routeTrips.map((t) => [t.id, t]));
  const routeActive = activeTrains.filter((tr) => tr.routeId === routeId);

  for (const tr of routeActive) {
    const fromIdx = indexById.get(tr.fromStationId);
    const toIdx = indexById.get(tr.toStationId);
    if (fromIdx === undefined && toIdx === undefined) continue;

    const trip = tripById.get(tr.tripId);
    let motionPhase: RailTrainMotionPhase = tr.motionState === 'AT_STATION' ? 'STOPPED' : 'MOVING';
    let segFrac = 0.5;
    if (trip && tr.motionState !== 'AT_STATION') {
      const fStIdx = schedule.stationIds.indexOf(tr.fromStationId);
      const pos = trip.s.findIndex((s) => s[0] === fStIdx);
      if (pos >= 0 && pos + 1 < trip.s.length) {
        const dep = trip.s[pos][2];
        const nextArr = trip.s[pos + 1][1];
        const raw = Math.max(0, Math.min(1, (sec - dep) / Math.max(1, nextArr - dep)));
        segFrac = raw;
        motionPhase = raw < 0.22 || raw > 0.78 ? 'TRANSITION' : 'MOVING';
      }
    }

    const etaToNextSec = Math.max(0, Math.round(tr.nextArrivalSec - sec));
    const verticalDir: 'DOWN' | 'UP' =
      fromIdx !== undefined && toIdx !== undefined && toIdx < fromIdx ? 'UP' : 'DOWN';

    const marker: RouteVerticalTrain = {
      tripId: tr.tripId,
      trainNumber: tr.trainNumber,
      routeId,
      headsign: tr.headsign,
      nextStationId: tr.toStationId,
      nextStationName: titleCaseStation(tr.toStationName),
      etaToNextSec,
      atStation: tr.motionState === 'AT_STATION',
      motionPhase,
      verticalDir,
      segmentFrac: verticalDir === 'DOWN' ? segFrac : 1 - segFrac,
    };

    if (tr.motionState === 'AT_STATION' && fromIdx !== undefined && verticalStations[fromIdx]) {
      verticalStations[fromIdx].atStationTrains.push(marker);
    } else if (fromIdx !== undefined && toIdx !== undefined) {
      const upperIdx = Math.min(fromIdx, toIdx);
      if (verticalStations[upperIdx]) {
        verticalStations[upperIdx].betweenNextTrains.push(marker);
      }
    } else if (fromIdx !== undefined && verticalStations[fromIdx]) {
      verticalStations[fromIdx].atStationTrains.push(marker);
    }
  }

  for (const vs of verticalStations) {
    vs.betweenNextTrains.sort((a, b) => a.segmentFrac - b.segmentFrac);
  }

  const mainEndName = stationById.get(mainEndId)?.name;
  return {
    routeId,
    color: ROUTE_COLORS[routeId],
    startLabel: verticalStations[0]?.label || '',
    endLabel: mainEndName ? titleCaseStation(mainEndName) : verticalStations[verticalStations.length - 1]?.label || '',
    totalActiveTrains: routeActive.length,
    stations: verticalStations,
  };
}
