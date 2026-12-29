export type Locale = 'id' | 'en';

export type RouteId =
  | 'BOGOR'
  | 'CIKARANG'
  | 'RANGKASBITUNG'
  | 'TANGERANG'
  | 'TANJUNGPRIUK'
  | 'BASOETTA'
  | 'MRT_NS'
  | 'LRT_CB'
  | 'LRT_BK'
  | 'LRT_JKT';

export type TransitMode = 'KRL' | 'MRT' | 'LRT';

export const TRANSIT_MODES: readonly TransitMode[] = ['KRL', 'MRT', 'LRT'] as const;

export function getRouteMode(routeId: RouteId): TransitMode {
  if (routeId === 'MRT_NS') return 'MRT';
  if (routeId === 'LRT_CB' || routeId === 'LRT_BK' || routeId === 'LRT_JKT') return 'LRT';
  return 'KRL';
}

export const DEFAULT_ENABLED_ROUTES: readonly RouteId[] = [
  'BOGOR',
  'CIKARANG',
  'RANGKASBITUNG',
  'TANGERANG',
  'TANJUNGPRIUK',
  'BASOETTA',
  'MRT_NS',
  'LRT_CB',
  'LRT_BK',
  'LRT_JKT',
] as const;

export type RouteFilterSpec = 'ALL' | RouteId | readonly RouteId[];

export function isAllRouteFilter(filter: RouteFilterSpec): boolean {
  if (filter === 'ALL') return true;
  if (Array.isArray(filter)) {
    return filter.length >= ROUTE_ORDER.length;
  }
  return false;
}

export function matchesRouteFilter(routeId: RouteId, filter: RouteFilterSpec): boolean {
  if (typeof filter === 'string') {
    if (filter === 'ALL') return true;
    return routeId === filter;
  }
  return filter.includes(routeId);
}

export function routeFilterKey(filter: RouteFilterSpec): string {
  if (filter === 'ALL') return 'ALL';
  if (typeof filter === 'string') return filter;
  return [...filter].sort().join(',');
}

export const ROUTE_ORDER: readonly RouteId[] = [
  'BOGOR',
  'CIKARANG',
  'RANGKASBITUNG',
  'TANGERANG',
  'TANJUNGPRIUK',
  'BASOETTA',
  'MRT_NS',
  'LRT_CB',
  'LRT_BK',
  'LRT_JKT',
] as const;

export const ROUTE_COLORS: Record<RouteId, string> = {
  BOGOR: '#D7263D',
  CIKARANG: '#1C6FD4',
  RANGKASBITUNG: '#178A4B',
  TANGERANG: '#A85A00',
  TANJUNGPRIUK: '#B02E86',
  BASOETTA: '#3730A3',
  MRT_NS: '#18181B',
  LRT_CB: '#0284C7',
  LRT_BK: '#0D9488',
  LRT_JKT: '#EA580C',
};

export const ROUTE_RGB: Record<RouteId, [number, number, number]> = {
  BOGOR: [0xd7 / 255, 0x26 / 255, 0x3d / 255],
  CIKARANG: [0x1c / 255, 0x6f / 255, 0xd4 / 255],
  RANGKASBITUNG: [0x17 / 255, 0x8a / 255, 0x4b / 255],
  TANGERANG: [0xa8 / 255, 0x5a / 255, 0x00 / 255],
  TANJUNGPRIUK: [0xb0 / 255, 0x2e / 255, 0x86 / 255],
  BASOETTA: [0x37 / 255, 0x30 / 255, 0xa3 / 255],
  MRT_NS: [0x18 / 255, 0x18 / 255, 0x1b / 255],
  LRT_CB: [0x02 / 255, 0x84 / 255, 0xc7 / 255],
  LRT_BK: [0x0d / 255, 0x94 / 255, 0x88 / 255],
  LRT_JKT: [0xea / 255, 0x58 / 255, 0x0c / 255],
};

export interface AssetMeta {
  source: string;
  status: string;
  geometryStatus: string;
  generatedAt: string;
}

export interface DeepLaneRun {
  sign: -1 | 0 | 1;
  candidate?: boolean;
  merc: number[];
  /** Optional flat per-vertex [r,g,b,...] in 0..1 when inter-route merge blending applies */
  colors?: number[];
}

export interface CorridorFeature {
  id: string;
  routeId: RouteId;
  corridorKind: string;
  name: string;
  color: string;
  singleTrack: boolean;
  lengthM: number;
  merc: number[];
  /** Pre-offset, pre-cut, spline-smoothed deep-zoom lane runs from OG buildDeepCorridorPlan */
  deepLaneRuns?: DeepLaneRun[];
  /** Board-cut sub-polylines kept for backwards compatibility */
  deepRuns: number[][];
  cumM: number[];
}

export interface CorridorsAsset {
  meta: AssetMeta;
  routes: Record<RouteId, { id: RouteId; name: string; color: string }>;
  corridors: CorridorFeature[];
}

export interface StationInfo {
  id: string;
  name: string;
  lon: number;
  lat: number;
  mx: number;
  my: number;
  routes: RouteId[];
  calls: number;
  hasBoard: boolean;
}

export interface StationsAsset {
  meta: AssetMeta;
  stations: StationInfo[];
}

export interface BoardSegment {
  kind: 'bank' | 'throat';
  merc: number[];
}

export interface BoardLane {
  id: string;
  slot: number;
  routeId: RouteId;
  color: string;
  label: string;
  direction: string;
  provenance: string;
  candidate: boolean;
  y: number;
  pairDir: 'A' | 'B';
  leftTargetY: number | null;
  rightTargetY: number | null;
  segments: BoardSegment[];
}

export interface BoardConnector {
  routeId: RouteId;
  color: string;
  candidate?: boolean;
  overDeck?: boolean;
  merc: number[];
  colors?: number[];
}

export interface BoardLabelPlacement {
  text: string;
  mode: 'above' | 'right';
  dx: number;
  dy: number;
  padPx: number;
}

export interface StationBoard {
  code: string;
  name: string;
  anchorMx: number;
  anchorMy: number;
  lon: number;
  lat: number;
  thetaDeg: number;
  isKpbCrossing: boolean;
  isTerminalLeft?: boolean;
  labelPlacement: BoardLabelPlacement;
  terminalBar: number[] | null;
  lanes: BoardLane[];
  connectors: BoardConnector[];
}

export interface BoardsAsset {
  meta: AssetMeta;
  kpbCrossing: {
    lon: number;
    lat: number;
    mx: number;
    my: number;
    tangentMerc?: [number, number, number, number];
  };
  boards: StationBoard[];
}

export interface CompactTrip {
  id: string;
  num: string;
  r: RouteId;
  d: number;
  h: string;
  /** [stationIdx, arrivalSec, departureSec] */
  s: [number, number, number][];
}

export interface ScheduleAsset {
  meta: AssetMeta;
  stationIds: string[];
  trips: CompactTrip[];
}

export type TrainMotionState = 'AT_STATION' | 'MOVING';

/**
 * Stride of Float32Array pose buffer per active train:
 * [0] mx (Mercator X)
 * [1] my (Mercator Y)
 * [2] bearingRad (screen-space angle in radians: 0 = east, +PI/2 = south)
 * [3] routeIndex (0..4 matching ROUTE_ORDER)
 * [4] laneSign (-1 | 0 | +1 for directional A/B offset in deep zoom)
 * [5] alongTrackM (cumulative meters for 2x scrolling chevrons; freezes at station)
 * [6] isMoving (1 moving, 0 held at station)
 * [7] carCount (8..12 schematic cars)
 */
export const TRAIN_POSE_STRIDE = 8;

/**
 * Continuous C1-Hermite curved spine per active train (17 samples covering [-180m, +180m]).
 * Each spine sample stores 4 floats: [mx, my, dx, dy] (Mercator pos + smooth unit tangent).
 * Rendered as 1 singular curved capsule outside deep zoom (13.4 <= z < 15.6) and
 * visually sliced into individual cars ONLY in deep zoom (z >= 15.6) along the exact same ribbon.
 */
export const TRAIN_SPINE_SAMPLES = 17;
export const TRAIN_SPINE_HALF_SPAN_M = 180;
export const SPINE_POINT_STRIDE = 4;

export interface ActiveTrainMeta {
  tripId: string;
  trainNumber: string;
  routeId: RouteId;
  headsign: string;
  motionState: TrainMotionState;
  fromStationId: string;
  fromStationName: string;
  toStationId: string;
  toStationName: string;
  nextArrivalSec: number;
  progress: number;
  mx: number;
  my: number;
  /** True while this trainset is dwelling at its terminus between an incoming trip and this outbound departure */
  isTurnaroundDwell?: boolean;
  /** Incoming tripId that just turned around into this outbound trip (enables seamless selection/follow handoff) */
  previousTripId?: string;
}

export interface SimulationFrame {
  serviceSeconds: number;
  count: number;
  poses: Float64Array;
  spinePoses: Float64Array;
  trains: ActiveTrainMeta[];
  routeCounts: Record<RouteId, number>;
  /** Station codes with active trains within 15-min window per route: `${stationId}|${routeId}` -> boolean */
  activeStationRoutes: Record<string, boolean>;
}

export type SelectionTarget =
  | { kind: 'none' }
  | { kind: 'train'; tripId: string }
  | { kind: 'station'; stationId: string }
  | { kind: 'lane'; boardCode: string; laneId: string };
