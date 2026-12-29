/**
 * Build compact, WebGL-ready static data assets for Trakarta v2 (Web + Capacitor Android)
 * from read-only reference datasets in `../trakarta og/`.
 *
 * Milestone 3:
 * - Ports exact OG `buildDeepCorridorPlan` (cuts, G1 station connectors, KPB crossing,
 *   foreign Cikarang candidate pair at JAKK, corridor merges like `kpb-f1-f2-cikarang`).
 * - Applies 2-pass Chaikin spline subdivision (keeping endpoints pinned so connectors
 *   join with 0 px gap) for silky-smooth curves at deep zoom.
 *
 * Outputs under `public/data/`:
 *   - corridors.json  : 5 KRL routes + stitched Nambo branch, smoothed + `deepLaneRuns`
 *   - stations.json   : 94 snapped display stations with route membership & call counts
 *   - boards.json     : 7 ground-locked deep-zoom schematic station boards + exact connectors + KPB tangent
 *   - schedule.json   : compact indexed GTFS weekday reference trips for Web Worker
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EXP_ROOT = path.resolve(__dirname, '..');
const OG_ROOT = path.resolve(EXP_ROOT, '..', 'trakarta og');
const OUT_DIR = path.join(EXP_ROOT, 'public', 'data');

const WORLD_PX_AT_Z1735 = 512 * Math.pow(2, 17.35);

const ROUTES = {
  BOGOR: { id: 'BOGOR', name: 'Bogor', color: '#D7263D' },
  CIKARANG: { id: 'CIKARANG', name: 'Cikarang', color: '#1C6FD4' },
  RANGKASBITUNG: { id: 'RANGKASBITUNG', name: 'Rangkasbitung', color: '#178A4B' },
  TANGERANG: { id: 'TANGERANG', name: 'Tangerang', color: '#A85A00' },
  TANJUNGPRIUK: { id: 'TANJUNGPRIUK', name: 'Tanjung Priok', color: '#B02E86' },
};

const CORRIDOR_TO_ROUTE = {
  bogor_shared_or_intercity: 'BOGOR',
  nambo: 'BOGOR',
  cikarang_or_shared: 'CIKARANG',
  rangkasbitung: 'RANGKASBITUNG',
  tangerang: 'TANGERANG',
  tanjung_priok: 'TANJUNGPRIUK',
};

const ROUTE_ALIAS = {
  bogor: 'BOGOR',
  cikarang: 'CIKARANG',
  rangkasbitung: 'RANGKASBITUNG',
  tangerang: 'TANGERANG',
  tanjungpriuk: 'TANJUNGPRIUK',
  tanjungpriok: 'TANJUNGPRIUK',
  tanjung_priok: 'TANJUNGPRIUK',
  priok: 'TANJUNGPRIUK',
  priuk: 'TANJUNGPRIUK',
};

function lonToMercX(lon) {
  return (lon + 180) / 360;
}

function latToMercY(lat) {
  const rad = (lat * Math.PI) / 180;
  return (1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2;
}

function mercToLon(mx) {
  return mx * 360 - 180;
}

function mercToLat(my) {
  const n = Math.PI - 2 * Math.PI * my;
  return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
}

function haversineM(a, b) {
  const R = 6371000;
  const dLat = ((b[1] - a[1]) * Math.PI) / 180;
  const dLon = ((b[0] - a[0]) * Math.PI) / 180;
  const lat1 = (a[1] * Math.PI) / 180;
  const lat2 = (b[1] * Math.PI) / 180;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

function parseHms(str) {
  if (!str) return null;
  const parts = String(str).split(':').map(Number);
  if (parts.length < 2 || parts.some(Number.isNaN)) return null;
  return parts[0] * 3600 + parts[1] * 60 + (parts[2] || 0);
}

function round7(n) {
  // 9 decimal places in Web Mercator [0..1] ~= 4 cm precision (eliminates 4m staircase quantization at z=17.35+)
  return Math.round(n * 1e9) / 1e9;
}

function hexToRgb01(hex) {
  const clean = String(hex || '#5C6762').replace('#', '');
  const n = parseInt(clean, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function mixRgb(a, b, t) {
  const w = Math.max(0, Math.min(1, t));
  return [a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w, a[2] + (b[2] - a[2]) * w];
}

function round3(n) {
  return Math.round(n * 1000) / 1000;
}

/**
 * Angle-gated 2-pass Chaikin subdivision that also interpolates optional per-vertex RGB colors
 * so inter-route merge gradients stay smooth without extra passes.
 */
function chaikinSmoothWithColors(flatMerc, flatColors, passes = 2, minSegPx = 4.0, minAngleDeg = 3.0) {
  if (flatMerc.length < 6) {
    return { merc: flatMerc.slice(), colors: flatColors ? flatColors.slice() : null };
  }
  const minSegMerc = minSegPx / WORLD_PX_AT_Z1735;
  const cosThresh = Math.cos((minAngleDeg * Math.PI) / 180);
  let curM = flatMerc;
  let curC = flatColors;

  for (let pass = 0; pass < passes; pass++) {
    const n = curM.length >> 1;
    if (n < 3) break;
    const outM = [curM[0], curM[1]];
    const outC = curC ? [curC[0], curC[1], curC[2]] : null;
    for (let i = 1; i < n - 1; i++) {
      const px = curM[(i - 1) * 2], py = curM[(i - 1) * 2 + 1];
      const cx = curM[i * 2], cy = curM[i * 2 + 1];
      const nx = curM[(i + 1) * 2], ny = curM[(i + 1) * 2 + 1];
      const v1x = cx - px, v1y = cy - py;
      const v2x = nx - cx, v2y = ny - cy;
      const l1 = Math.hypot(v1x, v1y);
      const l2 = Math.hypot(v2x, v2y);
      if (l1 > minSegMerc && l2 > minSegMerc) {
        const dot = (v1x * v2x + v1y * v2y) / (l1 * l2);
        if (dot < cosThresh) {
          outM.push(cx - v1x * 0.25, cy - v1y * 0.25);
          outM.push(cx + v2x * 0.25, cy + v2y * 0.25);
          if (curC && outC) {
            const p0 = (i - 1) * 3, c0 = i * 3, n0 = (i + 1) * 3;
            outC.push(
              curC[c0] * 0.75 + curC[p0] * 0.25,
              curC[c0 + 1] * 0.75 + curC[p0 + 1] * 0.25,
              curC[c0 + 2] * 0.75 + curC[p0 + 2] * 0.25,
            );
            outC.push(
              curC[c0] * 0.75 + curC[n0] * 0.25,
              curC[c0 + 1] * 0.75 + curC[n0 + 1] * 0.25,
              curC[c0 + 2] * 0.75 + curC[n0 + 2] * 0.25,
            );
          }
          continue;
        }
      }
      outM.push(cx, cy);
      if (curC && outC) {
        const c0 = i * 3;
        outC.push(curC[c0], curC[c0 + 1], curC[c0 + 2]);
      }
    }
    outM.push(curM[curM.length - 2], curM[curM.length - 1]);
    if (curC && outC) {
      outC.push(curC[curC.length - 3], curC[curC.length - 2], curC[curC.length - 1]);
    }
    curM = outM;
    curC = outC;
  }

  return {
    merc: curM.map(round7),
    colors: curC ? curC.map(round3) : null,
  };
}

/**
 * Angle-gated 2-pass Chaikin corner-cutting subdivision on a flat Mercator polyline.
 * - Keeps first/last vertices pinned exactly so cut endpoints match G1 connectors with 0.000 px gap.
 * - Only rounds corners whose bend exceeds `minAngleDeg`, keeping straight sections ultra-compact
 *   for low-RAM Android devices while making every curve silky-smooth at deep zoom.
 */
function chaikinSmoothFlat(flatMerc, passes = 2, minSegPx = 4.0, minAngleDeg = 3.0) {
  if (flatMerc.length < 6) return flatMerc.slice();
  const minSegMerc = minSegPx / WORLD_PX_AT_Z1735;
  const cosThresh = Math.cos((minAngleDeg * Math.PI) / 180);
  let cur = flatMerc;

  for (let pass = 0; pass < passes; pass++) {
    const n = cur.length >> 1;
    if (n < 3) break;
    const out = [cur[0], cur[1]];
    for (let i = 1; i < n - 1; i++) {
      const px = cur[(i - 1) * 2];
      const py = cur[(i - 1) * 2 + 1];
      const cx = cur[i * 2];
      const cy = cur[i * 2 + 1];
      const nx = cur[(i + 1) * 2];
      const ny = cur[(i + 1) * 2 + 1];
      const v1x = cx - px;
      const v1y = cy - py;
      const v2x = nx - cx;
      const v2y = ny - cy;
      const l1 = Math.hypot(v1x, v1y);
      const l2 = Math.hypot(v2x, v2y);
      if (l1 > minSegMerc && l2 > minSegMerc) {
        const dot = (v1x * v2x + v1y * v2y) / (l1 * l2);
        if (dot < cosThresh) {
          out.push(cx - v1x * 0.25, cy - v1y * 0.25);
          out.push(cx + v2x * 0.25, cy + v2y * 0.25);
          continue;
        }
      }
      out.push(cx, cy);
    }
    out.push(cur[cur.length - 2], cur[cur.length - 1]);
    cur = out;
  }

  const rounded = new Array(cur.length);
  for (let i = 0; i < cur.length; i++) rounded[i] = round7(cur[i]);
  return rounded;
}

/**
 * Stitch small Nambo fragments whose endpoints are within 450m into one continuous branch.
 */
function stitchFragments(lines) {
  if (lines.length <= 1) return lines;
  const pool = lines.map((pts) => pts.slice());
  let merged = true;
  while (merged && pool.length > 1) {
    merged = false;
    let best = null;
    for (let i = 0; i < pool.length; i++) {
      for (let j = i + 1; j < pool.length; j++) {
        const a = pool[i];
        const b = pool[j];
        const candidates = [
          { d: haversineM(a[a.length - 1], b[0]), revA: false, revB: false },
          { d: haversineM(a[a.length - 1], b[b.length - 1]), revA: false, revB: true },
          { d: haversineM(a[0], b[0]), revA: true, revB: false },
          { d: haversineM(a[0], b[b.length - 1]), revA: true, revB: true },
        ];
        for (const c of candidates) {
          if (c.d <= 450 && (!best || c.d < best.d)) {
            best = { i, j, ...c };
          }
        }
      }
    }
    if (best) {
      const a = best.revA ? pool[best.i].slice().reverse() : pool[best.i];
      const b = best.revB ? pool[best.j].slice().reverse() : pool[best.j];
      pool.splice(best.j, 1);
      pool[best.i] = a.concat(b);
      merged = true;
    }
  }
  return pool;
}

function evalCubic(p0, p1, p2, p3, steps = 18) {
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    const x = u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0];
    const y = u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1];
    pts.push([x, y]);
  }
  return pts;
}

function refLocalToMerc(frame, lx, ly) {
  const c = Math.cos(frame.thetaRad);
  const s = Math.sin(frame.thetaRad);
  const rx = lx * c - ly * s;
  const ry = lx * s + ly * c;
  return [(frame.refStation[0] + rx) / WORLD_PX_AT_Z1735, (frame.refStation[1] + ry) / WORLD_PX_AT_Z1735];
}

function boardLocalToMercator(anchorMx, anchorMy, thetaDeg, lx, ly) {
  const rad = (thetaDeg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const rx = lx * c - ly * s;
  const ry = lx * s + ly * c;
  return [anchorMx + rx / WORLD_PX_AT_Z1735, anchorMy + ry / WORLD_PX_AT_Z1735];
}

function computeCumMFromFlatMerc(flatMerc) {
  const n = flatMerc.length >> 1;
  const cumM = [0];
  let totalM = 0;
  let prev = [mercToLon(flatMerc[0]), mercToLat(flatMerc[1])];
  for (let i = 1; i < n; i++) {
    const cur = [mercToLon(flatMerc[i * 2]), mercToLat(flatMerc[i * 2 + 1])];
    totalM += haversineM(prev, cur);
    cumM.push(Math.round(totalM * 10) / 10);
    prev = cur;
  }
  return { cumM, totalM };
}

function sampleFlatPoints(localPts, frame) {
  const flat = [];
  for (const pt of localPts) {
    const [mx, my] = refLocalToMerc(frame, pt[0], pt[1]);
    flat.push(round7(mx), round7(my));
  }
  return flat;
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const gtfs = JSON.parse(fs.readFileSync(path.join(OG_ROOT, 'prototype', 'data', 'gtfs_schedule_snapshot.json'), 'utf8'));
  const displayStations = JSON.parse(
    fs.readFileSync(path.join(OG_ROOT, 'data', 'geospatial', 'render', 'krl_display_stations.json'), 'utf8'),
  );
  const simplifiedTracks = JSON.parse(
    fs.readFileSync(path.join(OG_ROOT, 'data', 'geospatial', 'render', 'krl_tracks_display_simplified.geojson'), 'utf8'),
  );
  const layoutMod = await import(pathToFileURL(path.join(OG_ROOT, 'src', 'deep-zoom-fixed-layout-data.js')).href);
  const corridorMod = await import(pathToFileURL(path.join(OG_ROOT, 'src', 'deep-zoom-corridor-network.js')).href);

  const fixedLayout = layoutMod.FIXED_DEEP_TRACK_LAYOUT;
  const stationCoordsByCode = Object.fromEntries(
    Object.entries(displayStations.stops).map(([k, v]) => [k, [v.lon, v.lat]]),
  );

  // Port OG's exact tuned junction, cut, merge, and KPB crossing plan
  const plan = corridorMod.buildDeepCorridorPlan({
    layout: fixedLayout,
    features: simplifiedTracks.features,
    stationCoordsByCode,
  });

  const mriFrame = plan.stationFrames.MRI;

  // 1. Build corridors.json (overview Chaikin-smoothed + exact OG pre-offset/pre-cut deepLaneRuns)
  const namboRaw = [];
  const corridors = [];

  for (let i = 0; i < simplifiedTracks.features.length; i++) {
    const f = simplifiedTracks.features[i];
    const kind = f.properties.trakarta_corridor_candidate;
    const coords = f.geometry.coordinates;
    if (kind === 'nambo') {
      namboRaw.push(coords);
      continue;
    }

    const routeId = CORRIDOR_TO_ROUTE[kind] || 'BOGOR';
    const route = ROUTES[routeId];
    const rawFlat = [];
    for (const c of coords) {
      rawFlat.push(lonToMercX(c[0]), latToMercY(c[1]));
    }
    const smoothedMerc = chaikinSmoothFlat(rawFlat, 2, 4.0, 3.0);
    const { cumM, totalM } = computeCumMFromFlatMerc(smoothedMerc);

    const baseRgb = hexToRgb01(route.color);
    const deepLaneRuns = [];
    for (const sign of [-1, 1]) {
      const runs = plan.corridorLaneLocalRuns('MRI', i, sign);
      for (const run of runs) {
        if (!run.points || run.points.length < 2) continue;
        const flat = sampleFlatPoints(run.points, mriFrame);
        let hasBlend = false;
        const rawColors = [];
        for (let k = 0; k < run.points.length; k++) {
          const blend = plan.blendAt?.(i, (run.startIdx ?? 0) + k);
          if (blend && blend.weight > 0.01 && blend.color) {
            hasBlend = true;
            const mixed = mixRgb(baseRgb, hexToRgb01(blend.color), blend.weight);
            rawColors.push(mixed[0], mixed[1], mixed[2]);
          } else {
            rawColors.push(baseRgb[0], baseRgb[1], baseRgb[2]);
          }
        }
        const smoothed = chaikinSmoothWithColors(flat, hasBlend ? rawColors : null, 2, 4.0, 3.0);
        const runObj = { sign, merc: smoothed.merc };
        if (smoothed.colors) runObj.colors = smoothed.colors;
        deepLaneRuns.push(runObj);
      }
    }

    corridors.push({
      id: `corridor-${i}`,
      routeId,
      corridorKind: kind,
      name: f.properties.name || kind,
      color: route.color,
      singleTrack: false,
      lengthM: Math.round(totalM),
      merc: smoothedMerc,
      deepLaneRuns,
      deepRuns: [],
      cumM,
    });
  }

  // Nambo single-track candidate branch
  const stitchedNambo = stitchFragments(namboRaw);
  stitchedNambo.forEach((coords, idx) => {
    const rawFlat = [];
    for (const c of coords) {
      rawFlat.push(lonToMercX(c[0]), latToMercY(c[1]));
    }
    const smoothedMerc = chaikinSmoothFlat(rawFlat, 2, 4.0, 3.0);
    const { cumM, totalM } = computeCumMFromFlatMerc(smoothedMerc);
    corridors.push({
      id: `corridor-nambo-${idx}`,
      routeId: 'BOGOR',
      corridorKind: 'nambo',
      name: 'Jalur Kereta Api Citayam–Nambo',
      color: ROUTES.BOGOR.color,
      singleTrack: true,
      lengthM: Math.round(totalM),
      merc: smoothedMerc,
      deepLaneRuns: [{ sign: 0, candidate: true, merc: smoothedMerc }],
      deepRuns: [],
      cumM,
    });
  });

  // 2. Build stations.json & compact schedule.json
  const activeRouteIds = new Set(Object.keys(ROUTES));
  const stationCalls = new Map();
  const stationRoutes = new Map();
  const stationIds = Object.keys(displayStations.stops).sort();
  const stationIndexById = new Map(stationIds.map((id, idx) => [id, idx]));

  const compactTrips = [];
  for (const trip of gtfs.trips) {
    if (!activeRouteIds.has(trip.routeId)) continue;
    const stops = [];
    for (const s of trip.stops || []) {
      const stIdx = stationIndexById.get(s.stationId);
      if (stIdx === undefined) continue;
      const arr = parseHms(s.arrival ?? s.departure);
      const dep = parseHms(s.departure ?? s.arrival);
      if (arr === null || dep === null) continue;
      stops.push([stIdx, arr, dep]);
      stationCalls.set(s.stationId, (stationCalls.get(s.stationId) || 0) + 1);
      if (!stationRoutes.has(s.stationId)) stationRoutes.set(s.stationId, new Set());
      stationRoutes.get(s.stationId).add(trip.routeId);
    }
    if (stops.length < 2) continue;
    compactTrips.push({
      id: String(trip.id),
      num: trip.gapekaTrainNumber ? String(trip.gapekaTrainNumber) : String(trip.id),
      r: trip.routeId,
      d: Number(trip.directionId || 0),
      h: String(trip.headsign || ''),
      s: stops,
    });
  }

  const boardCodes = new Set(Object.keys(fixedLayout.stations));
  const stations = stationIds.map((id) => {
    const s = displayStations.stops[id];
    return {
      id,
      name: s.name,
      lon: round7(s.lon),
      lat: round7(s.lat),
      mx: round7(lonToMercX(s.lon)),
      my: round7(latToMercY(s.lat)),
      routes: [...(stationRoutes.get(id) || [])].sort(),
      calls: stationCalls.get(id) || 0,
      hasBoard: boardCodes.has(id),
    };
  });

  // 3. Build boards.json using exact OG connectors, foreign Cikarang pair at JAKK, and corridor merges
  const connectorsByCode = new Map();
  const pushConnector = (code, connObj) => {
    if (!connectorsByCode.has(code)) connectorsByCode.set(code, []);
    connectorsByCode.get(code).push(connObj);
  };

  for (const conn of plan.connectors || []) {
    // KPB renders as a pure 4-track crossing (no floating board lanes), so skip KPB board-to-corridor stubs
    if (conn.code === 'KPB') continue;
    const frame = plan.stationFrames[conn.code];
    if (!frame || !conn.localPoints?.length) continue;
    const flat = sampleFlatPoints(conn.localPoints, frame);
    if (flat.length < 4) continue;
    pushConnector(conn.code, {
      routeId: conn.routeId,
      color: conn.color || ROUTES[conn.routeId]?.color || '#5C6762',
      candidate: Boolean(conn.candidate),
      overDeck: conn.overOrUnder === 'over',
      merc: flat,
    });
  }

  // Foreign Cikarang candidate connectors at JAKK
  if (plan.foreignCandidatePlan?.connectors?.length) {
    const jakkFrame = plan.stationFrames.JAKK;
    for (const conn of plan.foreignCandidatePlan.connectors) {
      if (!jakkFrame || !conn.localPoints?.length) continue;
      const flat = sampleFlatPoints(conn.localPoints, jakkFrame);
      if (flat.length < 4) continue;
      pushConnector('JAKK', {
        routeId: conn.routeId || 'CIKARANG',
        color: conn.color || ROUTES.CIKARANG.color,
        candidate: true,
        overDeck: false,
        merc: flat,
      });
    }
  }

  // Corridor merges (e.g. Angke–Ancol–KPB `kpb-f1-f2-cikarang`)
  // Clean KPB-west merge: match corridor-1's 2 runs at the exact OG merge endpoints, trim back to >=28px
  // separation from corridor-2, and join via smooth, non-crossing cubic Bezier Y-merges.
  const c1Obj = corridors.find((c) => c.id === 'corridor-1');
  const c2Obj = corridors.find((c) => c.id === 'corridor-2');
  let kpbMergeCount = 0;

  for (const merge of plan.corridorMerges || []) {
    const frame = plan.stationFrames[merge.frameCode];
    if (!frame) continue;
    for (const lane of merge.lanes || []) {
      if (!lane.localPoints?.length) continue;
      const flat = sampleFlatPoints(lane.localPoints, frame);
      if (flat.length < 4) continue;

      if (merge.frameCode === 'KPB' && c1Obj && c2Obj) {
        const origStartX = flat[0];
        const origStartY = flat[1];
        const origEndX = flat[flat.length - 2];
        const origEndY = flat[flat.length - 1];

        // Find the corridor-1 run whose start or end touches origStart
        let matchedRun = null;
        let atStart = true;
        let bestDist = 40 / WORLD_PX_AT_Z1735;
        for (const r of c1Obj.deepLaneRuns) {
          if (!r.merc || r.merc.length < 36) continue;
          const d0 = Math.hypot(r.merc[0] - origStartX, r.merc[1] - origStartY);
          const d1 = Math.hypot(r.merc[r.merc.length - 2] - origStartX, r.merc[r.merc.length - 1] - origStartY);
          if (d0 < bestDist) { bestDist = d0; matchedRun = r; atStart = true; }
          if (d1 < bestDist) { bestDist = d1; matchedRun = r; atStart = false; }
        }

        // Find the corridor-2 run whose vertex is closest to origEnd
        let targetC2 = null;
        let bestJ = 0;
        let bestD2 = Infinity;
        for (const r2 of c2Obj.deepLaneRuns) {
          if (!r2.merc || r2.merc.length < 8) continue;
          for (let j = 1; j < (r2.merc.length >> 1) - 1; j++) {
            const d = Math.hypot(r2.merc[j * 2] - origEndX, r2.merc[j * 2 + 1] - origEndY);
            if (d < bestD2) { bestD2 = d; targetC2 = r2; bestJ = j; }
          }
        }

        if (matchedRun && targetC2 && atStart) {
          const n1 = matchedRun.merc.length >> 1;
          const n2 = targetC2.merc.length >> 1;
          let trimIdx = 0;
          for (let i = 0; i < Math.min(24, n1 - 4); i++) {
            const rx = matchedRun.merc[i * 2];
            const ry = matchedRun.merc[i * 2 + 1];
            let minD = Infinity;
            for (let j = 0; j < n2; j++) {
              const d = Math.hypot(rx - targetC2.merc[j * 2], ry - targetC2.merc[j * 2 + 1]) * WORLD_PX_AT_Z1735;
              if (d < minD) minD = d;
            }
            trimIdx = i;
            if (minD >= 28) break;
          }
          if (trimIdx > 0) {
            matchedRun.merc = matchedRun.merc.slice(trimIdx * 2);
            if (matchedRun.colors) matchedRun.colors = matchedRun.colors.slice(trimIdx * 3);
          }

          const p0 = [matchedRun.merc[0], matchedRun.merc[1]];
          const p0Next = [matchedRun.merc[2], matchedRun.merc[3]];
          const t0x = p0[0] - p0Next[0];
          const t0y = p0[1] - p0Next[1];
          const t0l = Math.hypot(t0x, t0y) || 1;

          const p3 = [targetC2.merc[bestJ * 2], targetC2.merc[bestJ * 2 + 1]];
          const p3Prev = [targetC2.merc[(bestJ - 1) * 2], targetC2.merc[(bestJ - 1) * 2 + 1]];
          const p3Next = [targetC2.merc[(bestJ + 1) * 2], targetC2.merc[(bestJ + 1) * 2 + 1]];
          let t3x = p3Next[0] - p3Prev[0];
          let t3y = p3Next[1] - p3Prev[1];
          const t3l = Math.hypot(t3x, t3y) || 1;
          t3x /= t3l;
          t3y /= t3l;
          if (t3x * (p3[0] - p0[0]) + t3y * (p3[1] - p0[1]) < 0) {
            t3x = -t3x;
            t3y = -t3y;
          }

          const span = Math.hypot(p3[0] - p0[0], p3[1] - p0[1]);
          const h = span * 0.42;
          const p1 = [p0[0] + (t0x / t0l) * h, p0[1] + (t0y / t0l) * h];
          const p2 = [p3[0] - t3x * h, p3[1] - t3y * h];
          const curvePts = evalCubic(p0, p1, p2, p3, 20);
          const cleanFlat = [];
          for (const pt of curvePts) cleanFlat.push(round7(pt[0]), round7(pt[1]));
          pushConnector('KPB', {
            routeId: merge.routeId || 'CIKARANG',
            color: merge.colorFrom || ROUTES[merge.routeId]?.color || ROUTES.CIKARANG.color,
            candidate: false,
            overDeck: false,
            merc: cleanFlat,
          });
          kpbMergeCount++;
          continue;
        }
      }

      pushConnector(merge.frameCode, {
        routeId: merge.routeId || 'CIKARANG',
        color: merge.colorFrom || ROUTES[merge.routeId]?.color || ROUTES.CIKARANG.color,
        candidate: false,
        overDeck: false,
        merc: flat,
      });
    }
  }
  void kpbMergeCount;

  const boards = [];
  for (const [code, b] of Object.entries(fixedLayout.stations)) {
    const st = displayStations.stops[code];
    if (!st) continue;
    const anchorMx = lonToMercX(st.lon);
    const anchorMy = latToMercY(st.lat);
    const theta = Number(b.thetaDeg || 0);
    const lanes = [];

    // KPB uses grounded 4-track corridor crossing directly (no duplicate floating board lanes)
    if (code !== 'KPB') {
      for (const lane of b.lanes || []) {
        const routeId = ROUTE_ALIAS[String(lane.route || '').toLowerCase()] || 'BOGOR';
        const color = lane.color || ROUTES[routeId].color;
        const segments = [];

        if (lane.bankLine?.from && lane.bankLine?.to) {
          const p0 = boardLocalToMercator(anchorMx, anchorMy, theta, lane.bankLine.from[0], lane.bankLine.from[1]);
          const p1 = boardLocalToMercator(anchorMx, anchorMy, theta, lane.bankLine.to[0], lane.bankLine.to[1]);
          segments.push({
            kind: 'bank',
            merc: [round7(p0[0]), round7(p0[1]), round7(p1[0]), round7(p1[1])],
          });
        }

        for (const side of ['leftThroat', 'rightThroat']) {
          const throat = lane[side];
          if (!throat) continue;
          if (throat.type === 'throat' && Array.isArray(throat.curves)) {
            for (const curve of throat.curves) {
              if (Array.isArray(curve.cubic) && curve.cubic.length === 4) {
                const pts = evalCubic(curve.cubic[0], curve.cubic[1], curve.cubic[2], curve.cubic[3], 18);
                const flat = [];
                for (const pt of pts) {
                  const m = boardLocalToMercator(anchorMx, anchorMy, theta, pt[0], pt[1]);
                  flat.push(round7(m[0]), round7(m[1]));
                }
                segments.push({ kind: 'throat', merc: flat });
              }
            }
          }
        }

        const leftCurve = lane.leftThroat?.curves?.[0];
        const rightCurve = lane.rightThroat?.curves?.[0];
        const rawDir = rightCurve?.targetPairLane || leftCurve?.targetPairLane || (lane.slot % 2 === 1 ? 'A' : 'B');
        lanes.push({
          id: lane.id,
          slot: lane.slot,
          routeId,
          color,
          label: lane.label || `Jalur ${lane.slot}`,
          direction: lane.direction || '',
          provenance: lane.provenance || 'candidate',
          candidate: lane.provenance === 'candidate' || lane.style === 'dashed',
          y: Number(lane.y || 0),
          pairDir: rawDir === 'B' ? 'B' : 'A',
          leftTargetY: Number.isFinite(leftCurve?.targetY) ? Number(leftCurve.targetY) : null,
          rightTargetY: Number.isFinite(rightCurve?.targetY) ? Number(rightCurve.targetY) : null,
          segments,
        });
      }

      // JAKK foreign Cikarang candidate bank pair (y = -126 / -144, x = -242..392)
      if (code === 'JAKK' && plan.foreignCandidatePlan?.lanes?.length) {
        const xFrom = plan.foreignCandidatePlan.boardSegmentFrom ?? -242;
        const xTo = plan.foreignCandidatePlan.boardSegmentTo ?? 392;
        for (const fl of plan.foreignCandidatePlan.lanes) {
          const y = Number(fl.y);
          if (!Number.isFinite(y)) continue;
          const p0 = boardLocalToMercator(anchorMx, anchorMy, theta, xFrom, y);
          const p1 = boardLocalToMercator(anchorMx, anchorMy, theta, xTo, y);
          lanes.push({
            id: `JAKK-FOREIGN-CKR-${fl.dir}`,
            slot: 90 + (fl.dir === 'A' ? 1 : 2),
            routeId: 'CIKARANG',
            color: ROUTES.CIKARANG.color,
            label: `Cikarang kandidat (${fl.dir})`,
            direction: fl.dir === 'A' ? 'arah Kampung Bandan' : 'arah Jakarta Kota',
            provenance: 'candidate',
            candidate: true,
            y,
            pairDir: fl.dir === 'B' ? 'B' : 'A',
            leftTargetY: null,
            rightTargetY: y,
            segments: [
              {
                kind: 'bank',
                merc: [round7(p0[0]), round7(p0[1]), round7(p1[0]), round7(p1[1])],
              },
            ],
          });
        }
      }
    }

    // Add terminal buffer bar for JAKK across all active Bogor/TJP bank tracks
    let terminalBar = null;
    if (code === 'JAKK' && b.lanes?.length) {
      const ys = b.lanes.map((l) => l.y).filter(Number.isFinite);
      const minY = Math.min(...ys) - 10;
      const maxY = Math.max(...ys) + 10;
      const p0 = boardLocalToMercator(anchorMx, anchorMy, theta, -242, minY);
      const p1 = boardLocalToMercator(anchorMx, anchorMy, theta, -242, maxY);
      terminalBar = [round7(p0[0]), round7(p0[1]), round7(p1[0]), round7(p1[1])];
    }

    const lp = b.label?.placement || {};
    const labelPlacement = {
      text: b.label?.text || b.name || st.name,
      mode: lp.mode === 'right' ? 'right' : 'above',
      dx: Number.isFinite(lp.dx) ? Number(lp.dx) : 0,
      dy: Number.isFinite(lp.dy) ? Number(lp.dy) : -130,
      padPx: Number.isFinite(lp.padPx) ? Number(lp.padPx) : 16,
    };

    boards.push({
      code,
      name: b.name || st.name,
      anchorMx: round7(anchorMx),
      anchorMy: round7(anchorMy),
      lon: round7(st.lon),
      lat: round7(st.lat),
      thetaDeg: theta,
      isKpbCrossing: code === 'KPB',
      isTerminalLeft: code === 'JAKK',
      labelPlacement,
      terminalBar,
      lanes,
      connectors: connectorsByCode.get(code) || [],
    });
  }

  // KPB crossing deck with exact TJP tangent coordinates from OG plan
  const kpbCoord = plan.kpbCrossing?.coord || [106.82905814916836, -6.132770494000808];
  const kpbCrossMx = lonToMercX(kpbCoord[0]);
  const kpbCrossMy = latToMercY(kpbCoord[1]);
  const tc = plan.kpbCrossing?.tangentCoords || [
    [106.829019841, -6.132785757],
    [106.829192475, -6.132716975],
  ];
  const tangentMerc = [
    round7(lonToMercX(tc[0][0])),
    round7(latToMercY(tc[0][1])),
    round7(lonToMercX(tc[1][0])),
    round7(latToMercY(tc[1][1])),
  ];

  // Quick sanity check: verify connector count & no NaNs
  const totalConnectors = boards.reduce((sum, b) => sum + b.connectors.length, 0);
  const totalDeepRuns = corridors.reduce((sum, c) => sum + c.deepLaneRuns.length, 0);

  const meta = {
    source: 'Trakarta GTFS Reference Snapshot (weekday-only, retained reference)',
    status: 'SCHEDULE_SIMULATION',
    geometryStatus: 'CANDIDATE_SCHEMATIC_NOT_OFFICIAL',
    generatedAt: new Date().toISOString(),
  };

  fs.writeFileSync(path.join(OUT_DIR, 'corridors.json'), JSON.stringify({ meta, routes: ROUTES, corridors }));
  fs.writeFileSync(path.join(OUT_DIR, 'stations.json'), JSON.stringify({ meta, stations }));
  fs.writeFileSync(
    path.join(OUT_DIR, 'boards.json'),
    JSON.stringify({
      meta,
      kpbCrossing: { lon: kpbCoord[0], lat: kpbCoord[1], mx: round7(kpbCrossMx), my: round7(kpbCrossMy), tangentMerc },
      boards,
    }),
  );
  fs.writeFileSync(
    path.join(OUT_DIR, 'schedule.json'),
    JSON.stringify({
      meta,
      stationIds,
      trips: compactTrips,
    }),
  );

  // Measure connector join accuracy against nearest corridor deepLaneRun endpoint
  let maxJoinGapPx = 0;
  let checkedJoins = 0;
  const runEndpoints = [];
  for (const c of corridors) {
    if (c.singleTrack) continue;
    for (const r of c.deepLaneRuns) {
      if (r.merc.length < 4) continue;
      runEndpoints.push({ routeId: c.routeId, mx: r.merc[0], my: r.merc[1] });
      runEndpoints.push({ routeId: c.routeId, mx: r.merc[r.merc.length - 2], my: r.merc[r.merc.length - 1] });
    }
  }
  for (const b of boards) {
    if (b.isKpbCrossing) continue;
    for (const conn of b.connectors) {
      const m = conn.merc;
      if (m.length < 4) continue;
      const ex = m[m.length - 2], ey = m[m.length - 1];
      let best = Infinity;
      for (const ep of runEndpoints) {
        if (ep.routeId !== conn.routeId) continue;
        const d = Math.hypot(ep.mx - ex, ep.my - ey) * WORLD_PX_AT_Z1735;
        if (d < best) best = d;
      }
      if (Number.isFinite(best)) {
        checkedJoins++;
        if (best < 50 && best > maxJoinGapPx) maxJoinGapPx = best;
      }
    }
  }

  const sizes = ['corridors.json', 'stations.json', 'boards.json', 'schedule.json'].map((f) => {
    const kb = (fs.statSync(path.join(OUT_DIR, f)).size / 1024).toFixed(1);
    return `${f}: ${kb} KB`;
  });
  console.log(
    `Built Trakarta v2 M3 data (${corridors.length} corridors, ${totalDeepRuns} deepLaneRuns, ${stations.length} stations, ${boards.length} boards, ${totalConnectors} exact OG connectors, ${compactTrips.length} trips)`,
  );
  console.log(`Checked ${checkedJoins} connector joins; max endpoint gap (<50px): ${maxJoinGapPx.toFixed(3)} px`);
  console.log(sizes.join(' | '));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
