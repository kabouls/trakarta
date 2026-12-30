import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ROUTE_ORDER,
  SPINE_POINT_STRIDE,
  TRAIN_POSE_STRIDE,
  TRAIN_SPINE_SAMPLES,
  type BoardsAsset,
  type CorridorsAsset,
  type ScheduleAsset,
  type StationsAsset,
} from '../src/data/types.js';
import { ScheduleEngine } from '../src/schedule/engine.js';
import {
  DEFAULT_AUTO_RULES,
  estimateJourneyFareRp,
  planJourneyVariants,
  resolveActiveVariantForPreset,
  type SavedJourneyPreset,
} from '../src/schedule/journey-planner.js';
import { buildLaneRailModel, buildStationLaneRails, RAIL_MAX_NODES, RAIL_TARGET_PCT } from '../src/schedule/rail-model.js';
import {
  getRouteModePref,
  getStationDepartures,
  getTrainTimeline,
  getWibNow,
  planScheduledJourneys,
} from '../src/schedule/transit-queries.js';
import { DeepTrackGraph } from '../src/map/deep-track-graph.js';
import { buildTripTrailMerc } from '../src/schedule/trip-trail.js';

const DATA_DIR = path.resolve(process.cwd(), 'public', 'data');

const corridors = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'corridors.json'), 'utf8')) as CorridorsAsset;
const stations = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'stations.json'), 'utf8')) as StationsAsset;
const boards = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'boards.json'), 'utf8')) as BoardsAsset;
const schedule = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'schedule.json'), 'utf8')) as ScheduleAsset;

describe('Trakarta v2 static data & PWA assets', () => {
  it('contains all 5 Jabodetabek KRL routes with provenance metadata and merge gradients', () => {
    expect(corridors.meta.status).toBe('SCHEDULE_SIMULATION');
    expect(corridors.meta.geometryStatus).toBe('CANDIDATE_SCHEMATIC_NOT_OFFICIAL');
    const routeIds = new Set(corridors.corridors.map((c) => c.routeId));
    for (const r of ROUTE_ORDER) {
      expect(routeIds.has(r)).toBe(true);
    }
    expect(corridors.corridors.some((c) => c.corridorKind === 'nambo' && c.singleTrack)).toBe(true);

    const gradientRuns = corridors.corridors
      .flatMap((c) => c.deepLaneRuns || [])
      .filter((r) => Array.isArray(r.colors) && r.colors.length > 0);
    expect(gradientRuns.length).toBeGreaterThanOrEqual(10);
    for (const gr of gradientRuns) {
      expect(gr.colors!.length).toBe((gr.merc.length / 2) * 3);
    }
  });

  it('contains 95 KRL (incl. Basoetta) + 13 MRT + 29 LRT stations, and 7 schematic boards with non-overlapping labelPlacement', () => {
    const krlStations = stations.stations.filter(
      (s) => !s.routes.some((r) => r === 'MRT_NS' || r === 'LRT_CB' || r === 'LRT_BK' || r === 'LRT_JKT'),
    );
    const mrtStations = stations.stations.filter((s) => s.routes.includes('MRT_NS'));
    const lrtStations = stations.stations.filter((s) =>
      s.routes.some((r) => r === 'LRT_CB' || r === 'LRT_BK' || r === 'LRT_JKT'),
    );
    expect(krlStations.length).toBe(95);
    expect(mrtStations.length).toBe(13);
    expect(lrtStations.length).toBe(29);
    expect(stations.stations.length).toBe(137);
    expect(boards.boards.length).toBe(7);
    const codes = boards.boards.map((b) => b.code).sort();
    expect(codes).toEqual(['CTA', 'DU', 'JAKK', 'JNG', 'KPB', 'MRI', 'THB']);
    expect(boards.kpbCrossing.lon).toBeCloseTo(106.829058, 5);
    expect(boards.kpbCrossing.lat).toBeCloseTo(-6.13277, 5);

    for (const b of boards.boards) {
      expect(b.labelPlacement.text.length).toBeGreaterThan(2);
      expect(['above', 'right']).toContain(b.labelPlacement.mode);
      for (const l of b.lanes) {
        expect(Number.isFinite(l.y)).toBe(true);
        expect(['A', 'B']).toContain(l.pairDir);
      }
    }
  });

  it('includes valid PWA manifest, icon, and offline service worker in public/', () => {
    const manifest = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'public', 'manifest.webmanifest'), 'utf8'));
    expect(manifest.short_name).toBe('Trakarta');
    expect(manifest.display).toBe('standalone');
    expect(fs.existsSync(path.resolve(process.cwd(), 'public', 'icon.svg'))).toBe(true);
    expect(fs.existsSync(path.resolve(process.cwd(), 'public', 'sw.js'))).toBe(true);
  });

  it('contains > 1,000 indexed weekday GTFS reference trips', () => {
    expect(schedule.trips.length).toBeGreaterThan(1000);
  });
});

describe('Trakarta v2 ScheduleEngine & curved per-car simulation', () => {
  const engine = new ScheduleEngine(corridors, stations, schedule);

  it('simulates all 5 KRL corridors simultaneously at 17:30 WIB peak with valid Float32Array poses', () => {
    const frame = engine.evaluate(17 * 3600 + 30 * 60, 'ALL');
    expect(frame.count).toBeGreaterThan(60);
    expect(frame.poses.length).toBe(frame.count * TRAIN_POSE_STRIDE);

    for (const r of ROUTE_ORDER) {
      expect(frame.routeCounts[r]).toBeGreaterThan(0);
    }
    for (let i = 0; i < frame.poses.length; i++) {
      expect(Number.isFinite(frame.poses[i])).toBe(true);
    }
    expect(frame.activeStationRoutes['MRI|BOGOR']).toBe(true);
  });

  it('filters cleanly by route while keeping total routeCounts accurate', () => {
    const allFrame = engine.evaluate(17 * 3600 + 30 * 60, 'ALL');
    const tjpFrame = engine.evaluate(17 * 3600 + 30 * 60, 'TANJUNGPRIUK');
    expect(tjpFrame.count).toBe(allFrame.routeCounts.TANJUNGPRIUK);
    expect(tjpFrame.trains.every((tr) => tr.routeId === 'TANJUNGPRIUK')).toBe(true);
  });

  it('builds a max-4-node lane rail model with approaching trains and non-overlapping stagger', () => {
    const rail = buildLaneRailModel(schedule, stations, 'MRI', 'BOGOR', 17 * 3600 + 30 * 60);
    expect(rail.empty).toBe(false);
    expect(rail.nodes.length).toBeGreaterThanOrEqual(2);
    expect(rail.nodes.length).toBeLessThanOrEqual(RAIL_MAX_NODES);
    expect(rail.nodes[rail.nodes.length - 1].isTarget).toBe(true);
    expect(rail.nodes[rail.nodes.length - 1].positionPct).toBe(RAIL_TARGET_PCT);
    expect(rail.trains.length).toBeGreaterThan(0);
    expect(rail.trains.length).toBeLessThanOrEqual(2);

    const arrived = buildLaneRailModel(schedule, stations, 'MRI', 'BOGOR', 20 * 3600 + 58 * 60);
    expect(arrived.trains.some((tr) => tr.atTarget && tr.positionPct === RAIL_TARGET_PCT)).toBe(true);
  });

  it('provides exact OG deepLaneRuns, 42 non-KPB connectors + KPB merge, KPB tangent, and JAKK candidate pair', () => {
    const mri = boards.boards.find((b) => b.code === 'MRI');
    const jakk = boards.boards.find((b) => b.code === 'JAKK');
    const kpb = boards.boards.find((b) => b.code === 'KPB');
    const totalConnectors = boards.boards.reduce((sum, b) => sum + b.connectors.length, 0);
    const totalDeepLaneRuns = corridors.corridors.reduce((sum, c) => sum + (c.deepLaneRuns?.length ?? 0), 0);

    const mriKrlLanes = mri?.lanes.filter((l) => l.routeId !== 'BASOETTA') ?? [];
    const mriBstLanes = mri?.lanes.filter((l) => l.routeId === 'BASOETTA') ?? [];
    expect(mriKrlLanes.length).toBe(8);
    expect(mriBstLanes.length).toBe(2);
    expect(mri?.lanes.length).toBe(10);
    expect(mri?.connectors.length).toBeGreaterThanOrEqual(8);
    expect(jakk?.lanes.some((l) => l.id.startsWith('JAKK-FOREIGN-CKR'))).toBe(true);
    expect(kpb?.lanes.length).toBe(0);
    expect(totalConnectors).toBeGreaterThanOrEqual(42);
    expect(totalDeepLaneRuns).toBeGreaterThan(20);
    expect(boards.kpbCrossing.tangentMerc?.length).toBe(4);
  });

  it('samples smooth 17-point C1-Hermite spines per train and builds sliced trip trails', () => {
    const frame = engine.evaluate(17 * 3600 + 30 * 60, 'ALL');
    const trainFloats = TRAIN_SPINE_SAMPLES * SPINE_POINT_STRIDE;
    expect(frame.spinePoses.length).toBe(frame.count * trainFloats);
    for (let i = 0; i < frame.spinePoses.length; i++) {
      expect(Number.isFinite(frame.spinePoses[i])).toBe(true);
    }

    // Verify smooth monotonic curve continuity across all 17 spine samples (zero collapses, real curvature)
    let sawCurvedTrain = false;
    for (let i = 0; i < frame.count; i++) {
      const base = i * trainFloats;
      const dx0 = frame.spinePoses[base + 2];
      const dy0 = frame.spinePoses[base + 3];
      for (let k = 1; k < TRAIN_SPINE_SAMPLES; k++) {
        const bPrev = base + (k - 1) * SPINE_POINT_STRIDE;
        const bCur = base + k * SPINE_POINT_STRIDE;
        const stepDist = Math.hypot(
          frame.spinePoses[bCur] - frame.spinePoses[bPrev],
          frame.spinePoses[bCur + 1] - frame.spinePoses[bPrev + 1],
        );
        expect(stepDist).toBeGreaterThan(1e-8);
        const dx = frame.spinePoses[bCur + 2];
        const dy = frame.spinePoses[bCur + 3];
        if (Math.hypot(dx - dx0, dy - dy0) > 0.04) {
          sawCurvedTrain = true;
        }
      }
    }
    expect(sawCurvedTrain).toBe(true);

    const sampleTrip = frame.trains[0];
    const trail = buildTripTrailMerc(sampleTrip.tripId, schedule, stations, corridors);
    expect(trail).not.toBeNull();
    expect(trail!.length).toBeGreaterThanOrEqual(4);
  });
});

describe('Trakarta v2 Transit Queries (Departures, Timelines, 0/1-Transfer Journey Planner, WIB Clock)', () => {
  it('returns sorted upcoming departures at Manggarai', () => {
    const deps = getStationDepartures(schedule, stations, 'MRI', 17 * 3600 + 30 * 60, 8);
    expect(deps.length).toBe(8);
    for (let i = 1; i < deps.length; i++) {
      expect(deps[i].departureSec).toBeGreaterThanOrEqual(deps[i - 1].departureSec);
    }
  });

  it('builds stop-by-stop PASSED / CURRENT / UPCOMING timeline for an active trip', () => {
    const deps = getStationDepartures(schedule, stations, 'MRI', 17 * 3600 + 30 * 60, 1);
    const tl = getTrainTimeline(schedule, stations, deps[0].tripId, 17 * 3600 + 30 * 60);
    expect(tl.length).toBeGreaterThan(3);
    expect(tl.some((s) => s.status === 'CURRENT')).toBe(true);
  });

  it('finds direct (0-transfer) and 1-transfer scheduled journeys accurately', () => {
    const direct = planScheduledJourneys(schedule, stations, 'BOO', 'JAKK', 7 * 3600, 4);
    expect(direct.length).toBeGreaterThan(0);
    expect(direct[0].kind).toBe('DIRECT');
    expect(direct[0].legs.length).toBe(1);

    const transfer = planScheduledJourneys(schedule, stations, 'BOO', 'THB', 7 * 3600, 5);
    expect(transfer.length).toBeGreaterThan(0);
    expect(transfer.some((o) => o.kind === 'TRANSFER' && o.legs.length === 2 && o.transferStationId === 'MRI')).toBe(
      true,
    );
  });

  it('computes Asia/Jakarta WIB clock & weekend detection accurately', () => {
    // 2026-12-27T05:00:00Z is Sunday 12:00:00 WIB
    const sun = getWibNow(Date.UTC(2026, 11, 27, 5, 0, 0));
    expect(sun.isWeekend).toBe(true);
    expect(sun.serviceSeconds).toBe(12 * 3600);
    expect(sun.dateLabel).toBe('2026-12-27');
  });

  it('DeepTrackGraph walks rendered deep tracks with exact 1:1 arc-length continuity across MRI throat', () => {
    const graph = new DeepTrackGraph(corridors, boards);
    const simEngine = new ScheduleEngine(corridors, stations, schedule);
    const frame = simEngine.evaluate(21 * 3600 + 45 * 60 + 5, 'ALL');
    const bogorTrains = frame.trains.filter((t) => t.routeId === 'BOGOR');
    expect(bogorTrains.length).toBeGreaterThan(0);

    const worldPx1735 = 512 * Math.pow(2, 17.35);
    const outX = new Float64Array(25);
    const outY = new Float64Array(25);
    let snappedCount = 0;

    for (let i = 0; i < frame.count; i++) {
      const base = i * 8;
      const mx = frame.poses[base];
      const my = frame.poses[base + 1];
      const bearing = frame.poses[base + 2];
      const routeId = frame.trains[i].routeId;
      const laneSign = frame.poses[base + 4];
      const anchor = graph.snapCenter(mx, my, Math.cos(bearing), Math.sin(bearing), routeId, laneSign);
      if (!anchor) continue;
      snappedCount++;

      const targetSpanMerc = 300 / worldPx1735;
      graph.sampleRibbon(anchor, targetSpanMerc, 25, i, laneSign, outX, outY, 0, 0);

      // Every step along the 25-point ribbon must equal targetSpanMerc / 24 (zero accordion/jumps)
      const expectedStepPx = 300 / 24;
      for (let k = 1; k < 25; k++) {
        const stepPx = Math.hypot(outX[k] - outX[k - 1], outY[k] - outY[k - 1]) * worldPx1735;
        expect(stepPx).toBeGreaterThan(expectedStepPx * 0.85);
        expect(stepPx).toBeLessThan(expectedStepPx * 1.15);
      }
    }
    expect(snappedCount).toBeGreaterThan(Math.floor(frame.count * 0.8));
  });

  it('produces sub-pixel Float64 continuous motion (no 5px Float32 stepping) and separated per-lane station rails', () => {
    const simEngine = new ScheduleEngine(corridors, stations, schedule);
    const f0 = simEngine.evaluate(17 * 3600 + 30 * 60 + 5.0, 'ALL');
    const f1 = simEngine.evaluate(17 * 3600 + 30 * 60 + 5.05, 'ALL'); // 50ms later
    expect(f0.poses).toBeInstanceOf(Float64Array);
    expect(f0.spinePoses).toBeInstanceOf(Float64Array);

    const worldPx1735 = 512 * Math.pow(2, 17.35);
    let movedSubPixel = 0;
    for (let i = 0; i < Math.min(f0.count, f1.count); i++) {
      if (f0.trains[i].tripId !== f1.trains[i].tripId || f0.trains[i].motionState !== 'MOVING') continue;
      const dxPx = (f1.poses[i * 8] - f0.poses[i * 8]) * worldPx1735;
      const dyPx = (f1.poses[i * 8 + 1] - f0.poses[i * 8 + 1]) * worldPx1735;
      const stepPx = Math.hypot(dxPx, dyPx);
      if (stepPx > 0.01 && stepPx < 2.5) movedSubPixel++;
    }
    expect(movedSubPixel).toBeGreaterThan(10);

    // Big interchange station (Manggarai) shows separated active tracks with max 4 nodes & <=2 trains
    const mri = stations.stations.find((s) => s.id === 'MRI')!;
    const mriBoard = boards.boards.find((b) => b.code === 'MRI')!;
    const mriRails = buildStationLaneRails(schedule, stations, mri, mriBoard, f0.activeStationRoutes, 17 * 3600 + 30 * 60);
    expect(mriRails.length).toBeGreaterThanOrEqual(4);
    for (const item of mriRails) {
      expect(item.rail.nodes.length).toBeLessThanOrEqual(4);
      expect(item.rail.nodes[item.rail.nodes.length - 1].stationId).toBe('MRI');
      expect(item.rail.trains.length).toBeLessThanOrEqual(2);
    }

    // Regular 2-track station (Sudirman) shows BOTH separated directions with distinct upstream approaches
    const sud = stations.stations.find((s) => s.id === 'SUD')!;
    const sudRails = buildStationLaneRails(schedule, stations, sud, null, f0.activeStationRoutes, 17 * 3600 + 30 * 60);
    expect(sudRails.length).toBeGreaterThanOrEqual(2);
    expect(sudRails[0].rail.nodes.length).toBeLessThanOrEqual(4);
    expect(sudRails[1].rail.nodes.length).toBeLessThanOrEqual(4);
    expect(sudRails[0].rail.trains.length).toBeLessThanOrEqual(2);
    expect(sudRails[1].rail.trains.length).toBeLessThanOrEqual(2);
    expect(sudRails[0].directionLabel).not.toBe(sudRails[1].directionLabel);
  });

  it('keeps KRL and MRT trains visibly stopping at terminus during turnaround and smoothly resumes on next trip', () => {
    const simEngine = new ScheduleEngine(corridors, stations, schedule);
    // Mid-morning peak (08:30 WIB): verify both KRL and MRT have active turnaround dwell trains
    const peakFrame = simEngine.evaluate(8 * 3600 + 30 * 60, 'ALL');
    const krlDwell = peakFrame.trains.find((tr) => tr.routeId !== 'MRT_NS' && tr.isTurnaroundDwell && tr.previousTripId);
    const mrtDwell = peakFrame.trains.find((tr) => tr.routeId === 'MRT_NS' && tr.isTurnaroundDwell && tr.previousTripId);
    expect(krlDwell).toBeDefined();
    expect(mrtDwell).toBeDefined();

    // Verify zero-gap continuity for MRT turnaround: prev trip ends -> dwell at terminus -> departs smoothly
    const prevTrip = schedule.trips.find((t) => t.id === mrtDwell!.previousTripId)!;
    const nextTrip = schedule.trips.find((t) => t.id === mrtDwell!.tripId)!;
    const arrSec = prevTrip.s[prevTrip.s.length - 1][1];
    const depSec = nextTrip.s[0][2];

    const fArrive = simEngine.evaluate(arrSec, 'MRT_NS');
    expect(fArrive.trains.some((tr) => tr.tripId === prevTrip.id)).toBe(true);

    const fLayover = simEngine.evaluate(arrSec + 1, 'MRT_NS');
    const dwelling = fLayover.trains.find((tr) => tr.tripId === nextTrip.id);
    expect(dwelling).toBeDefined();
    expect(dwelling!.motionState).toBe('AT_STATION');
    expect(dwelling!.isTurnaroundDwell).toBe(true);
    expect(dwelling!.previousTripId).toBe(prevTrip.id);

    const fDepart = simEngine.evaluate(depSec + 5, 'MRT_NS');
    const departed = fDepart.trains.find((tr) => tr.tripId === nextTrip.id);
    expect(departed).toBeDefined();
    expect(departed!.motionState).toBe('MOVING');
    expect(departed!.isTurnaroundDwell).toBeUndefined();
  });

  it('routes KA 6080 (KPB -> AK) directly without looping around Jatinegara and keeps all moving trains under realistic speed', () => {
    const simEngine = new ScheduleEngine(corridors, stations, schedule);
    const metersPerMerc = 40075016.686 * Math.cos((-6.2 * Math.PI) / 180);

    // KA 6080 leaves KPB at 21:25 and arrives AK at 21:32; check speed at 21:28:30 -> 21:28:35
    const t0 = 21 * 3600 + 28 * 60 + 30;
    const fA = simEngine.evaluate(t0, 'ALL');
    const fB = simEngine.evaluate(t0 + 5, 'ALL');
    const trA = fA.trains.find((tr) => tr.trainNumber === '6080');
    const trB = fB.trains.find((tr) => tr.trainNumber === '6080');
    expect(trA).toBeDefined();
    expect(trB).toBeDefined();
    const k6080SpeedKmh = (Math.hypot(trB!.mx - trA!.mx, trB!.my - trA!.my) * metersPerMerc / 5) * 3.6;
    expect(k6080SpeedKmh).toBeLessThan(90);
    expect(k6080SpeedKmh).toBeGreaterThan(10);

    // Audit ALL active moving trains across peak/evening timestamps for runaway loop-detour speeds (>135 km/h)
    for (const checkSec of [8 * 3600 + 30 * 60, 17 * 3600 + 30 * 60, 21 * 3600 + 30 * 60]) {
      const s0 = simEngine.evaluate(checkSec, 'ALL');
      const s1 = simEngine.evaluate(checkSec + 2, 'ALL');
      const byId = new Map(s1.trains.map((tr) => [tr.tripId, tr]));
      for (const tr of s0.trains) {
        if (tr.motionState !== 'MOVING') continue;
        const next = byId.get(tr.tripId);
        if (!next || next.motionState !== 'MOVING') continue;
        const speedKmh = (Math.hypot(next.mx - tr.mx, next.my - tr.my) * metersPerMerc / 2) * 3.6;
        expect(speedKmh, `KA ${tr.trainNumber} (${tr.routeId} ${tr.fromStationId}->${tr.toStationId})`).toBeLessThan(135);
      }
    }
  });

  it('plans multi-mode journeys across KRL, MRT, LRT & Basoetta with mapped pedestrian transfers and mode preferences', () => {
    const morningSec = 8 * 3600 + 15 * 60; // 08:15 WIB

    // 1. KRL Bogor -> LRT Cibubur via Skybridge Cikoko-Cawang
    const booToLrt = planScheduledJourneys(schedule, stations, 'BOO', 'LRT_HJM', morningSec, { limit: 3 });
    expect(booToLrt.length).toBeGreaterThan(0);
    const bestLrt = booToLrt[0];
    expect(bestLrt.kind).toBe('TRANSFER');
    expect(bestLrt.legs.some((l) => l.routeId === 'BOGOR')).toBe(true);
    expect(bestLrt.legs.some((l) => l.routeId === 'LRT_CB')).toBe(true);
    expect(bestLrt.transfers?.some((t) => t.pedestrianTransferId === 'walk-cikoko-cawang')).toBe(true);

    // 2. MRT Lebak Bulus -> Bandara Soekarno-Hatta (Basoetta) via BNI City-MRT walkway
    const mrtToBst = planScheduledJourneys(schedule, stations, 'MRT_LBB', 'BST', morningSec, { limit: 3 });
    expect(mrtToBst.length).toBeGreaterThan(0);
    expect(mrtToBst[0].legs.some((l) => l.routeId === 'MRT_NS')).toBe(true);
    expect(mrtToBst[0].legs.some((l) => l.routeId === 'BASOETTA')).toBe(true);
    expect(mrtToBst[0].transfers?.some((t) => t.walkMin > 0)).toBe(true);

    // 3. 2-transfer multi-mode trip: Bogor (KRL) -> Bundaran HI (MRT) via Manggarai + Dukuh Atas
    const booToMrt = planScheduledJourneys(schedule, stations, 'BOO', 'MRT_BHI', morningSec, { limit: 3 });
    expect(booToMrt.length).toBeGreaterThan(0);
    expect(booToMrt[0].legs.length).toBeGreaterThanOrEqual(2);
    expect(booToMrt[0].legs[booToMrt[0].legs.length - 1].routeId).toBe('MRT_NS');

    // 4. Strict mode preference: MRI -> DU with KRL only excludes Basoetta; Basoetta only returns Basoetta
    const krlOnly = planScheduledJourneys(schedule, stations, 'MRI', 'DU', morningSec, {
      preferredModes: ['KRL'],
      limit: 5,
    });
    expect(krlOnly.length).toBeGreaterThan(0);
    for (const opt of krlOnly) {
      expect(opt.usedFallbackModes).toBeUndefined();
      expect(opt.legs.every((l) => getRouteModePref(l.routeId) === 'KRL')).toBe(true);
    }

    const basoettaOnly = planScheduledJourneys(schedule, stations, 'MRI', 'DU', morningSec, {
      preferredModes: ['BASOETTA'],
      limit: 5,
    });
    expect(basoettaOnly.length).toBeGreaterThan(0);
    for (const opt of basoettaOnly) {
      expect(opt.usedFallbackModes).toBeUndefined();
      expect(opt.legs.every((l) => l.routeId === 'BASOETTA')).toBe(true);
    }

    // 5. Soft fallback: BOO -> MRT_BHI with KRL-only preference still succeeds using KRL as much as possible + flags MRT fallback
    const krlPrefToMrt = planScheduledJourneys(schedule, stations, 'BOO', 'MRT_BHI', morningSec, {
      preferredModes: ['KRL'],
      priority: 'fewest_transfers',
      limit: 3,
    });
    expect(krlPrefToMrt.length).toBeGreaterThan(0);
    expect(krlPrefToMrt[0].usedFallbackModes).toEqual(['MRT']);
    expect(krlPrefToMrt[0].legs.filter((l) => getRouteModePref(l.routeId) === 'MRT').length).toBe(1);
  });

  it('computes Fastest / Cheapest / Comfiest journey variants with reference Rp fares and auto-rules', () => {
    const morningSec = 8 * 3600 + 15 * 60;
    const variants = planJourneyVariants(schedule, stations, 'MRI', 'DU', morningSec, ['KRL', 'BASOETTA']);
    expect(variants.length).toBeGreaterThanOrEqual(1);
    for (const v of variants) {
      expect(v.estimatedFareRp).toBeGreaterThanOrEqual(3000);
    }

    // Cheapest KRL fare is Rp 3.000-6.000 while Basoetta is >= Rp 30.000
    const krlOpts = planScheduledJourneys(schedule, stations, 'MRI', 'DU', morningSec, {
      preferredModes: ['KRL'],
      limit: 1,
    });
    const bstOpts = planScheduledJourneys(schedule, stations, 'MRI', 'DU', morningSec, {
      preferredModes: ['BASOETTA'],
      limit: 1,
    });
    expect(estimateJourneyFareRp(krlOpts[0].legs, stations)).toBeLessThanOrEqual(6000);
    expect(estimateJourneyFareRp(bstOpts[0].legs, stations)).toBeGreaterThanOrEqual(30000);

    // Optional Day/Time Auto Rules resolve weekday morning / evening / weekend properly
    const preset: SavedJourneyPreset = {
      id: 'p1',
      name: 'Kantor',
      icon: 'work',
      originId: 'BOO',
      destId: 'MRT_BHI',
      preferredModes: ['KRL', 'MRT'],
      defaultVariant: 'fastest',
      autoRulesEnabled: true,
      autoRules: { ...DEFAULT_AUTO_RULES },
      createdAtMs: 0,
    };
    expect(
      resolveActiveVariantForPreset(preset, {
        serviceSeconds: 8 * 3600,
        dayOfWeek: 1,
        isWeekend: false,
        dateLabel: '2026-12-28',
      }).variant,
    ).toBe('fastest');
    expect(
      resolveActiveVariantForPreset(preset, {
        serviceSeconds: 17 * 3600 + 30 * 60,
        dayOfWeek: 1,
        isWeekend: false,
        dateLabel: '2026-12-28',
      }).variant,
    ).toBe('comfiest');
    expect(
      resolveActiveVariantForPreset(preset, {
        serviceSeconds: 10 * 3600,
        dayOfWeek: 6,
        isWeekend: true,
        dateLabel: '2026-12-26',
      }).variant,
    ).toBe('cheapest');
  });
});
