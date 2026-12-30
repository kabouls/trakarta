import 'maplibre-gl/dist/maplibre-gl.css';
import './style.css';

import { loadAllData } from './data/assets.js';
import { getPedestrianTransferById } from './data/pedestrian-transfers.js';
import {
  fetchAlerts,
  fetchCrowdSummary,
  loadCachedAlerts,
  loadCachedCrowd,
  submitCrowdReport,
  type CrowdSnapshot,
  type ServiceAlert,
} from './data/live-feed.js';
import {
  DEFAULT_ENABLED_ROUTES,
  getRouteMode,
  matchesRouteFilter,
  ROUTE_ORDER,
  type Locale,
  type RouteFilterSpec,
  type RouteId,
  type SimulationFrame,
  type StationInfo,
  type TransitMode,
} from './data/types.js';
import { DEFAULT_LOCALE } from './lib/i18n.js';
import { createTrakartaMap } from './map/map.js';
import { TrainLabelsOverlay } from './map/train-labels.js';
import {
  clearJourneyHistory,
  computeGeoBearingDeg,
  deleteJourneyHistoryEntry,
  deleteSavedPreset,
  getRouteIdsFromOption,
  loadJourneyHistory,
  loadSavedPresets,
  planJourneyVariants,
  recordJourneyHistory,
  resolveActiveVariantForPreset,
  saveActiveGuidedSession,
  setPresetDefaultVariant,
  triggerHaptic,
  upsertSavedPreset,
  type ActiveGuidedSession,
  type JourneyHistoryEntry,
  type SavedJourneyPreset,
} from './schedule/journey-planner.js';
import {
  buildLaneRailModel,
  buildRouteVerticalModel,
  buildStationLaneRails,
  extractSourcedPlatformInfo,
} from './schedule/rail-model.js';
import {
  buildDeparturesForTrips,
  getStationDepartures,
  getTrainTimeline,
  getUncertainStationRoutes,
  getWibNow,
  planScheduledJourneys,
} from './schedule/transit-queries.js';
import { buildJourneyPreviewTrailMerc, buildTripTrailMerc } from './schedule/trip-trail.js';
import {
  buildGuidedSteps,
  GuidedJourneyOverlay,
  JourneyUiController,
  type GuidedOnBoardTrackModel,
} from './ui/journey-ui.js';
import { TrakartaShell } from './ui/shell.js';
import { WeekendModal, WelcomeModal } from './ui/welcome-modal.js';
import SimWorker from './worker/simulation.worker.ts?worker';

function lonToMercX(lon: number): number {
  return (lon + 180) / 360;
}

function latToMercY(lat: number): number {
  const rad = (lat * Math.PI) / 180;
  return (1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2;
}

function mercToLon(mx: number): number {
  return mx * 360 - 180;
}

function mercToLat(my: number): number {
  const n = Math.PI - 2 * Math.PI * my;
  return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
}

const SAVED_ROUTES_KEY = 'trakarta-v2-enabled-routes-v2';

function loadSavedEnabledRoutes(): RouteId[] {
  try {
    const raw = localStorage.getItem(SAVED_ROUTES_KEY);
    if (!raw) return [...DEFAULT_ENABLED_ROUTES];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...DEFAULT_ENABLED_ROUTES];
    const valid = parsed.filter((r): r is RouteId => ROUTE_ORDER.includes(r as RouteId));
    return [...new Set(valid)];
  } catch {
    return [...DEFAULT_ENABLED_ROUTES];
  }
}

function saveEnabledRoutes(routes: readonly RouteId[]): void {
  try {
    localStorage.setItem(SAVED_ROUTES_KEY, JSON.stringify(routes));
  } catch {
    // Ignore private-mode / storage quota errors
  }
}

async function bootstrap(): Promise<void> {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const data = await loadAllData('./data');
  const wibInfo = getWibNow();

  let locale: Locale = (localStorage.getItem('trakarta-v2-locale') as Locale) ?? DEFAULT_LOCALE;
  if (locale !== 'id' && locale !== 'en') locale = DEFAULT_LOCALE;
  document.documentElement.lang = locale;

  let enabledRoutes: RouteId[] = loadSavedEnabledRoutes();
  let focusedRouteId: RouteId | null = null;
  const getActiveRouteFilter = (): RouteFilterSpec => focusedRouteId ?? enabledRoutes;
  // Default to real current WIB clock; simulation controls unlock via the toggle
  let simMode = false;
  let serviceSeconds = wibInfo.serviceSeconds;
  let speed = 1;
  let isPlaying = !reducedMotion;
  let latestFrame: SimulationFrame | null = null;
  let workerReady = false;
  let workerBusy = false;

  // Interactive selection & train-follow state
  let selectedTrainTripId: string | null = null;
  let followTripId: string | null = null;
  let selectedStationId: string | null = null;
  let selectedBoardCode: string | null = null;
  let selectedLaneId: string | null = null;
  let selectedRouteDetailsId: RouteId | null = null;
  let selectedWalkId: string | null = null;
  let selectedWalkReversed = false;
  let routeDetailsNeedsFreshFrame = false;
  let pendingTick = false;
  let lastCalloutRefreshSec = -999;

  const worker = new SimWorker();
  let mapHandle: Awaited<ReturnType<typeof createTrakartaMap>> | null = null;
  let trainLabels: TrainLabelsOverlay | null = null;

  const clearAllSelection = () => {
    const wasRouteDetails = selectedRouteDetailsId !== null;
    selectedTrainTripId = null;
    followTripId = null;
    selectedStationId = null;
    mapHandle?.setSelectedStation(null);
    selectedBoardCode = null;
    selectedLaneId = null;
    selectedRouteDetailsId = null;
    selectedWalkId = null;
    selectedWalkReversed = false;
    routeDetailsNeedsFreshFrame = false;
    shell.hideCallout();
    mapHandle?.setFollowLock(false);
    mapHandle?.setSelectedStation(null);
    mapHandle?.setSelectedPedestrianTransfer(null, null, locale);
    mapHandle?.railLayer.setSelectedLane(null, null);
    mapHandle?.railLayer.setFocusedTrain(null, null);
    mapHandle?.railLayer.setSelectedTripTrail(null);
    trainLabels?.setFocusState(null, false, null);
    trainLabels?.setJourneyFocus(false, null, null);
    if (wasRouteDetails && focusedRouteId !== null) {
      focusedRouteId = null;
      const effective = getActiveRouteFilter();
      shell.setRouteFilter('ALL');
      mapHandle?.setRouteFilter(effective);
      requestTick();
    }
  };

  const openPedestrianTransfer = (transferId: string, reversed = false, flyTo = true) => {
    const path = getPedestrianTransferById(transferId);
    if (!path || !mapHandle) return;
    selectedTrainTripId = null;
    followTripId = null;
    selectedStationId = null;
    selectedBoardCode = null;
    selectedLaneId = null;
    selectedRouteDetailsId = null;
    selectedWalkId = transferId;
    selectedWalkReversed = reversed;
    mapHandle.setFollowLock(false);
    mapHandle.setSelectedStation(null);
    mapHandle.railLayer.setSelectedLane(null, null);
    mapHandle.railLayer.setFocusedTrain(null, null);
    mapHandle.railLayer.setSelectedTripTrail(null);
    trainLabels?.setFocusState(null, false, null);
    mapHandle.setSelectedPedestrianTransfer(transferId, null, locale);

    shell.showPedestrianTransferCallout(path, selectedWalkReversed, () => {
      openPedestrianTransfer(transferId, !selectedWalkReversed, false);
    });

    if (flyTo && path.coords.length > 0) {
      let sumLon = 0;
      let sumLat = 0;
      for (const [lon, lat] of path.coords) {
        sumLon += lon;
        sumLat += lat;
      }
      const midLon = sumLon / path.coords.length;
      const midLat = sumLat / path.coords.length;
      const curZoom = mapHandle.map.getZoom();
      mapHandle.flyToStation(midLon, midLat, Math.max(curZoom, 15.8), true);
    }
  };

  const openRouteDetails = (targetRoute: RouteId) => {
    selectedTrainTripId = null;
    followTripId = null;
    selectedStationId = null;
    mapHandle?.setSelectedStation(null);
    selectedBoardCode = null;
    selectedLaneId = null;
    selectedRouteDetailsId = targetRoute;
    lastCalloutRefreshSec = serviceSeconds;
    mapHandle?.setFollowLock(false);
    mapHandle?.setSelectedStation(null);
    mapHandle?.railLayer.setSelectedLane(null, null);
    mapHandle?.railLayer.setFocusedTrain(null, null);
    mapHandle?.railLayer.setSelectedTripTrail(null);
    trainLabels?.setFocusState(null, false, null);
    trainLabels?.setJourneyFocus(false, null, null);
    const model = buildRouteVerticalModel(
      data.schedule,
      data.stations,
      targetRoute,
      latestFrame?.trains || [],
      serviceSeconds,
    );
    shell.showRouteCallout(model);
    trainLabels?.refreshCalloutBox();
  };

  const openTrainById = (tripId: string, flyTo = true, autoLockFollow = true) => {
    const trip = data.schedule.trips.find((t) => t.id === tripId);
    if (!trip || !mapHandle) return;
    selectedStationId = null;
    mapHandle?.setSelectedStation(null);
    selectedBoardCode = null;
    selectedLaneId = null;
    selectedRouteDetailsId = null;
    selectedTrainTripId = tripId;
    if (autoLockFollow) followTripId = tripId;
    mapHandle.setFollowLock(Boolean(followTripId));
    mapHandle.railLayer.setSelectedLane(null, null);
    mapHandle.railLayer.setFocusedTrain(tripId, trip.r);
    trainLabels?.setFocusState(null, true, null);
    trainLabels?.setJourneyFocus(false, null, tripId);
    const trail = buildTripTrailMerc(tripId, data.schedule, data.stations, data.corridors);
    mapHandle.railLayer.setSelectedTripTrail(trail);

    const active = latestFrame?.trains.find((t) => t.tripId === tripId);
    const timeline = getTrainTimeline(data.schedule, data.stations, tripId, serviceSeconds);
    if (active) {
      shell.showTrainCallout(active, timeline, followTripId === tripId);
      if (flyTo) {
        const head = mapHandle.railLayer.getTrainHeadMerc(tripId);
        const targetLon = mercToLon(head?.mx ?? active.mx);
        const targetLat = mercToLat(head?.my ?? active.my);
        const curZoom = mapHandle.map.getZoom();
        // Keep the user's current zoom level when selecting a train (especially on mobile)
        const targetZoom = window.innerWidth <= 768 ? curZoom : Math.max(curZoom, 12.2);
        mapHandle.flyToStation(targetLon, targetLat, targetZoom, true);
      }
    } else {
      const firstStId = data.schedule.stationIds[trip.s[0][0]];
      const lastStId = data.schedule.stationIds[trip.s[trip.s.length - 1][0]];
      const firstSt = data.stations.stations.find((s) => s.id === firstStId);
      const lastSt = data.stations.stations.find((s) => s.id === lastStId);
      shell.showTrainCallout(
        {
          tripId: trip.id,
          trainNumber: trip.num,
          routeId: trip.r,
          headsign: trip.h || lastSt?.name || lastStId,
          motionState: 'AT_STATION',
          fromStationId: firstStId,
          fromStationName: firstSt?.name || firstStId,
          toStationId: lastStId,
          toStationName: lastSt?.name || lastStId,
          nextArrivalSec: trip.s[0][2],
          progress: 0,
          mx: firstSt?.mx ?? 0,
          my: firstSt?.my ?? 0,
        },
        timeline,
        false,
      );
      if (flyTo && firstSt) mapHandle.flyToStation(firstSt.lon, firstSt.lat, 15.8, true);
    }
  };

  const openStationById = (stationId: string, fly = true, zoomOverride?: number) => {
    const st = data.stations.stations.find((s) => s.id === stationId);
    if (!st || !mapHandle) return;
    selectedTrainTripId = null;
    followTripId = null;
    mapHandle.setFollowLock(false);
    selectedStationId = st.id;
    mapHandle.setSelectedStation(st.id);
    selectedBoardCode = null;
    selectedLaneId = null;
    selectedRouteDetailsId = null;
    lastCalloutRefreshSec = serviceSeconds;
    mapHandle.railLayer.setSelectedLane(null, null);
    mapHandle.railLayer.setFocusedTrain(null, null);
    mapHandle.railLayer.setSelectedTripTrail(null);
    selectedWalkId = null;
    mapHandle.setSelectedPedestrianTransfer(null, st.id, locale);
    trainLabels?.setFocusState(null, false, st.id);

    const board = data.boards.boards.find((b) => b.code === st.id) || null;
    const deps = getStationDepartures(data.schedule, data.stations, st.id, serviceSeconds, 8, board);
    const activeRoutes = latestFrame?.activeStationRoutes || {};
    const uncertainRoutes = getUncertainStationRoutes(data.schedule, st, board);
    const laneRails = buildStationLaneRails(
      data.schedule,
      data.stations,
      st,
      board,
      activeRoutes,
      serviceSeconds,
    );
    shell.showStationCallout(st, deps, board, activeRoutes, laneRails, uncertainRoutes);
    trainLabels?.refreshCalloutBox();
    if (fly) {
      // Consistent comfortable zoom for ALL station selections (not too zoomed in; preserves deeper zoom if already close)
      const targetZoom = zoomOverride ?? Math.max(mapHandle.map.getZoom(), 14.8);
      mapHandle.flyToStation(st.lon, st.lat, targetZoom, true);
    }
  };

  const openBoardLane = (boardCode: string, laneId: string, fly = true) => {
    const board = data.boards.boards.find((b) => b.code === boardCode);
    const lane = board?.lanes.find((l) => l.id === laneId);
    if (!board || !lane || !mapHandle) return;
    selectedTrainTripId = null;
    followTripId = null;
    mapHandle.setFollowLock(false);
    selectedStationId = null;
    mapHandle.setSelectedStation(board.code);
    selectedBoardCode = board.code;
    selectedLaneId = lane.id;
    selectedRouteDetailsId = null;
    lastCalloutRefreshSec = serviceSeconds;
    mapHandle.railLayer.setFocusedTrain(null, null);
    mapHandle.railLayer.setSelectedTripTrail(null);
    mapHandle.railLayer.setSelectedLane(board.code, lane.id);
    trainLabels?.setFocusState(lane.id, false, board.code);
    const active = Boolean(latestFrame?.activeStationRoutes[`${board.code}|${lane.routeId}`]);
    const dirFilter = lane.pairDir === 'A' ? 0 : 1;
    const rail = buildLaneRailModel(
      data.schedule,
      data.stations,
      board.code,
      lane.routeId,
      serviceSeconds,
      30 * 60,
      dirFilter,
      lane.direction,
    );
    const lanePlat = extractSourcedPlatformInfo(lane.label, lane.direction, lane.provenance, Boolean(lane.candidate));
    const laneDeps = buildDeparturesForTrips(
      data.schedule,
      data.stations,
      board.code,
      rail.trains.map((tr) => tr.tripId),
      serviceSeconds,
      lanePlat ? { shortId: lanePlat.shortId, shortEn: lanePlat.shortEn } : null,
    );
    shell.showLaneCallout(board, lane, active, rail, laneDeps);
    if (fly) {
      let minLon = Infinity;
      let maxLon = -Infinity;
      let minLat = Infinity;
      let maxLat = -Infinity;
      for (const seg of lane.segments) {
        const m = seg.merc;
        for (let i = 0; i < m.length; i += 2) {
          const lon = mercToLon(m[i]);
          const lat = mercToLat(m[i + 1]);
          if (lon < minLon) minLon = lon;
          if (lon > maxLon) maxLon = lon;
          if (lat < minLat) minLat = lat;
          if (lat > maxLat) maxLat = lat;
        }
      }
      const hasBounds = Number.isFinite(minLon) && Number.isFinite(maxLon);
      const midLon = hasBounds ? (minLon + maxLon) * 0.5 : board.lon;
      const midLat = hasBounds ? (minLat + maxLat) * 0.5 : board.lat;
      const isMobile = window.innerWidth <= 768;

      if (isMobile && hasBounds) {
        // Fit the entire selectable track length cleanly inside the available mobile viewport
        // (slightly zoomed out so both ends of the track are visible, staying in deep zoom).
        const padLon = Math.max(0.00045, (maxLon - minLon) * 0.18);
        const padLat = Math.max(0.00045, (maxLat - minLat) * 0.18);
        mapHandle.map.fitBounds(
          [
            [minLon - padLon, minLat - padLat],
            [maxLon + padLon, maxLat + padLat],
          ],
          {
            padding: {
              top: 112,
              bottom: Math.min(Math.round(window.innerHeight * 0.48), 360) + 28,
              left: 28,
              right: 28,
            },
            maxZoom: 16.35,
            duration: reducedMotion ? 0 : 550,
            essential: true,
          },
        );
      } else {
        // Desktop: preserve current zoom if already in deep zoom (just center on the track);
        // if opened from zoomed-out view, bring gently into deep zoom (16.3) without over-zooming.
        const curZoom = mapHandle.map.getZoom();
        const targetZoom = curZoom >= 15.8 ? curZoom : 16.3;
        mapHandle.flyToStation(midLon, midLat, targetZoom, true);
      }
    }
  };

  const fitRouteInViewport = (targetRoute: RouteFilterSpec, hasCallout: boolean) => {
    if (!mapHandle) return;
    let minLon = Infinity;
    let maxLon = -Infinity;
    let minLat = Infinity;
    let maxLat = -Infinity;
    for (const c of data.corridors.corridors) {
      if (!matchesRouteFilter(c.routeId, targetRoute)) continue;
      const m = c.merc;
      for (let i = 0; i < m.length; i += 4) {
        const lon = mercToLon(m[i]);
        const lat = mercToLat(m[i + 1]);
        if (lon < minLon) minLon = lon;
        if (lon > maxLon) maxLon = lon;
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
      }
    }
    if (Number.isFinite(minLon) && Number.isFinite(maxLon)) {
      mapHandle.fitBoundsInViewport(
        [
          [minLon, minLat],
          [maxLon, maxLat],
        ],
        hasCallout,
      );
    }
  };

  const applyEnabledRoutes = (next: RouteId[], fitViewport = false) => {
    enabledRoutes = [...new Set(next)];
    focusedRouteId = null;
    if (selectedRouteDetailsId) {
      selectedRouteDetailsId = null;
      routeDetailsNeedsFreshFrame = false;
      shell.hideCallout();
    }
    if (followTripId) {
      followTripId = null;
      mapHandle?.setFollowLock(false);
    }
    saveEnabledRoutes(enabledRoutes);
    const effective = getActiveRouteFilter();
    shell.setEnabledRoutes(enabledRoutes);
    shell.setRouteFilter('ALL');
    mapHandle?.setRouteFilter(effective);
    if (fitViewport && enabledRoutes.length > 0) {
      fitRouteInViewport(effective, Boolean(selectedStationId || selectedTrainTripId || selectedLaneId || selectedWalkId));
    }
    requestTick();
  };

  const toggleRouteEnabled = (routeId: RouteId) => {
    const next = enabledRoutes.includes(routeId)
      ? enabledRoutes.filter((r) => r !== routeId)
      : [...enabledRoutes, routeId];
    applyEnabledRoutes(next, false);
  };

  const setModeAllRoutes = (mode: TransitMode, enabled: boolean) => {
    const modeRoutes = ROUTE_ORDER.filter((r) => getRouteMode(r) === mode);
    const others = enabledRoutes.filter((r) => getRouteMode(r) !== mode);
    const next = enabled ? [...others, ...modeRoutes] : others;
    applyEnabledRoutes(next, false);
  };

  const resetAllFilters = () => {
    applyEnabledRoutes([...DEFAULT_ENABLED_ROUTES], true);
  };

  const selectRouteFilter = (next: RouteId | 'ALL') => {
    focusedRouteId = next === 'ALL' ? null : next;
    if (followTripId) {
      followTripId = null;
      mapHandle?.setFollowLock(false);
    }
    const effective = getActiveRouteFilter();
    shell.setRouteFilter(next);
    mapHandle?.setRouteFilter(effective);
    if (next === 'ALL') {
      if (selectedRouteDetailsId) {
        selectedRouteDetailsId = null;
        routeDetailsNeedsFreshFrame = false;
        shell.hideCallout();
      }
      fitRouteInViewport(effective, Boolean(selectedStationId || selectedTrainTripId || selectedLaneId || selectedWalkId));
    } else {
      routeDetailsNeedsFreshFrame = true;
      openRouteDetails(next);
      fitRouteInViewport(next, true);
    }
    requestTick();
  };

  let latestAlerts: ServiceAlert[] = loadCachedAlerts();
  let latestCrowd: CrowdSnapshot = loadCachedCrowd();

  const refreshOpenSelection = () => {
    if (selectedTrainTripId) openTrainById(selectedTrainTripId, false, false);
    else if (selectedStationId) openStationById(selectedStationId, false);
    else if (selectedBoardCode && selectedLaneId) openBoardLane(selectedBoardCode, selectedLaneId);
    else if (selectedRouteDetailsId) openRouteDetails(selectedRouteDetailsId);
  };

  const syncLiveFeed = async () => {
    try {
      const [alerts, crowd] = await Promise.all([
        fetchAlerts().catch(() => latestAlerts),
        fetchCrowdSummary().catch(() => latestCrowd),
      ]);
      latestAlerts = alerts;
      latestCrowd = crowd;
      shell.setAlerts(alerts);
      shell.setCrowdSnapshot(crowd);
      mapHandle?.setStationOverlays(alerts, crowd);
      refreshOpenSelection();
    } catch {
      // Offline-safe: retain cached state
    }
  };

  const weekendModal = new WeekendModal(locale);
  let weekendChecked = false;
  const maybeShowWeekendWarning = () => {
    if (weekendChecked) return;
    weekendChecked = true;
    weekendModal.openIfWeekend(wibInfo.isWeekend);
  };
  const welcomeModal = new WelcomeModal(
    locale,
    () => {
      maybeShowWeekendWarning();
    },
    {
      getEnabledRoutes: () => enabledRoutes,
      onApplyEnabledRoutes: (nextRoutes) => {
        enabledRoutes = [...nextRoutes];
        saveEnabledRoutes(enabledRoutes);
        shell.setEnabledRoutes(enabledRoutes);
        if (focusedRouteId === null) {
          mapHandle?.setRouteFilter(getActiveRouteFilter());
        }
        requestTick();
      },
    },
  );

  const shell = new TrakartaShell({
    locale,
    stations: data.stations.stations,
    dataCounts: {
      corridors: data.corridors.corridors.length,
      stations: data.stations.stations.length,
      boards: data.boards.boards.length,
      trips: data.schedule.trips.length,
    },
    isWeekend: wibInfo.isWeekend,
    callbacks: {
      onLocaleChange(next) {
        locale = next;
        localStorage.setItem('trakarta-v2-locale', next);
        shell.setLocale(next);
        welcomeModal.setLocale(next);
        weekendModal.setLocale(next);
        if (mapHandle) shell.updateDisclaimers(mapHandle.isKpbInView());
        if (latestFrame) shell.updateFrame(latestFrame);
        if (selectedTrainTripId) openTrainById(selectedTrainTripId, false);
        else if (selectedStationId) openStationById(selectedStationId, false);
        else if (selectedBoardCode && selectedLaneId) openBoardLane(selectedBoardCode, selectedLaneId);
        else if (selectedRouteDetailsId) openRouteDetails(selectedRouteDetailsId);
      },
      onToggleRouteEnabled(routeId) {
        toggleRouteEnabled(routeId);
      },
      onSetModeAllRoutes(mode, enabled) {
        setModeAllRoutes(mode, enabled);
      },
      onResetFilters() {
        resetAllFilters();
      },
      onRouteFilterChange(next) {
        selectRouteFilter(next);
      },
      onToggleSimMode(enabled) {
        simMode = enabled;
        if (!simMode) {
          speed = 1;
          isPlaying = !reducedMotion;
          serviceSeconds = getWibNow().serviceSeconds;
        }
        shell.setSimMode(simMode);
        shell.setPlaying(isPlaying);
        requestTick();
        shell.refreshJourneyResults();
      },
      onPlayPause() {
        isPlaying = !isPlaying;
        shell.setPlaying(isPlaying);
      },
      onSyncNow() {
        serviceSeconds = getWibNow().serviceSeconds;
        requestTick();
        shell.refreshJourneyResults();
      },
      onSpeedChange(nextSpeed) {
        speed = nextSpeed;
      },
      onScrub(nextSec) {
        serviceSeconds = nextSec;
        requestTick();
        shell.refreshJourneyResults();
      },
      onSelectStation(st, fromSearch) {
        // From search: center cleanly in available viewport at a comfortable mid-close zoom (not too zoomed in!)
        openStationById(st.id, true, fromSearch ? 14.8 : undefined);
      },
      onSelectTrain(tr) {
        openTrainById(tr.tripId, true);
      },
      onSelectDepartureTrip(tripId) {
        openTrainById(tripId, true);
      },
      onCycleLane(boardCode, delta) {
        const board = data.boards.boards.find((b) => b.code === boardCode);
        if (!board || !board.lanes.length) return;
        const idx = board.lanes.findIndex((l) => l.id === selectedLaneId);
        const nextIdx = idx < 0 ? 0 : (idx + delta + board.lanes.length) % board.lanes.length;
        openBoardLane(board.code, board.lanes[nextIdx].id);
      },
      onSelectBoardLaneById(boardCode, laneId) {
        openBoardLane(boardCode, laneId);
      },
      onToggleFollow(tripId) {
        followTripId = followTripId === tripId ? null : tripId;
        openTrainById(tripId, followTripId === tripId, false);
      },
      onPlanJourney(originId, destId) {
        return planScheduledJourneys(data.schedule, data.stations, originId, destId, serviceSeconds, 5);
      },
      onShowJourneyLeg(tripId, fromId) {
        const st = data.stations.stations.find((s) => s.id === fromId);
        openTrainById(tripId, false);
        if (st) mapHandle?.flyToStation(st.lon, st.lat, 13.8);
      },
      onSelectPedestrianTransfer(transferId) {
        const path = getPedestrianTransferById(transferId);
        const startReversed = Boolean(path && selectedStationId && path.toStationId === selectedStationId);
        openPedestrianTransfer(transferId, startReversed, true);
      },
      onClearSelection: clearAllSelection,
      onOpenWelcome() {
        welcomeModal.open(true);
      },
      onOpenQris() {
        welcomeModal.openQris();
      },
      onCrowdUpdated(snapshot) {
        latestCrowd = snapshot;
        mapHandle?.setStationOverlays(latestAlerts, latestCrowd);
        refreshOpenSelection();
      },
      onQuickTravelFromStation(stationId, role) {
        triggerHaptic('tap');
        clearAllSelection();
        if (role === 'origin') {
          journeyUi.openInstantView(stationId, '');
        } else {
          journeyUi.openInstantView('', stationId);
        }
        shell.openJourneyTab();
      },
      getSavedPresets: () => savedPresets,
      onSelectSavedPreset(preset) {
        triggerHaptic('tap');
        clearAllSelection();
        journeyUi.openCustomizePreset(preset, false);
        shell.openJourneyTab();
      },
    },
  });

  const stationById = new Map(data.stations.stations.map((s) => [s.id, s]));
  let savedPresets: SavedJourneyPreset[] = loadSavedPresets();
  let journeyHistory: JourneyHistoryEntry[] = loadJourneyHistory();
  let activeGuided: ActiveGuidedSession | null = null;
  let guidedPeekTripId: string | null = null;
  let guidedUserRoamed = false;
  let guidedProgrammaticMoveUntilMs = 0;
  const guidedConfirmedSteps = new Set<string>();
  let lastGuidedApproachVibeTrip = '';
  let lastGuidedCameraStepKey = '';
  let lastGuidedTrailTripId = '';
  let lastGuidedSelectedStationId: string | null = null;
  let lastGuidedRouteFilterKey = '';
  const guidedOverlay = new GuidedJourneyOverlay();

  const exitGuidedJourney = () => {
    activeGuided = null;
    guidedPeekTripId = null;
    guidedUserRoamed = false;
    guidedConfirmedSteps.clear();
    lastGuidedCameraStepKey = '';
    lastGuidedTrailTripId = '';
    lastGuidedSelectedStationId = null;
    lastGuidedRouteFilterKey = '';
    saveActiveGuidedSession(null);
    guidedOverlay.hide();
    followTripId = null;
    mapHandle?.setFollowLock(false);
    mapHandle?.setSelectedStation(null);
    mapHandle?.setSelectedPedestrianTransfer(null, null, locale);
    mapHandle?.railLayer.setFocusedTrain(null, null);
    mapHandle?.railLayer.setJourneyTripIds(null);
    mapHandle?.railLayer.setSelectedTripTrail(null);
    mapHandle?.setJourneyDimMode(false);
    trainLabels?.setFocusState(null, false, null);
    trainLabels?.setJourneyFocus(false, null, null);
    mapHandle?.setRouteFilter(getActiveRouteFilter());
    mapHandle?.map.easeTo({ bearing: 0, duration: reducedMotion ? 0 : 320 });
    requestTick();
  };

  const renderAndSyncGuided = (animateCamera: boolean) => {
    if (!activeGuided || !mapHandle) return;
    const steps = buildGuidedSteps(activeGuided.option);
    const idx = Math.max(0, Math.min(steps.length - 1, activeGuided.stepIndex));
    activeGuided.stepIndex = idx;
    const step = steps[idx];
    const leg = activeGuided.option.legs[step.legIndex];
    const stById = stationById;

    // Isolate map routes to only the legs of this journey & dim unrelated elements to 10% (memoized to skip redundant MapLibre paint updates on 2s ticks!)
    mapHandle.setJourneyDimMode(true);
    const gRoutes = getRouteIdsFromOption(activeGuided.option);
    const gRouteKey = gRoutes.join(',');
    if (gRouteKey !== lastGuidedRouteFilterKey) {
      lastGuidedRouteFilterKey = gRouteKey;
      mapHandle.setRouteFilter(gRoutes);
    }

    const syncGuidedStation = (sid: string | null) => {
      if (sid === lastGuidedSelectedStationId) return;
      lastGuidedSelectedStationId = sid;
      mapHandle?.setSelectedStation(sid);
    };
    const syncGuidedTrail = (tripId: string | null) => {
      const nextKey = tripId ?? '';
      if (nextKey === lastGuidedTrailTripId) return;
      lastGuidedTrailTripId = nextKey;
      if (!tripId) {
        mapHandle?.railLayer.setSelectedTripTrail(null);
      } else {
        const trail = buildTripTrailMerc(tripId, data.schedule, data.stations, data.corridors);
        mapHandle?.railLayer.setSelectedTripTrail(trail);
      }
    };

    let platformText: string | null = null;
    let approachDirectionText: string | null = null;
    let etaMin: number | null = null;
    let stopsRemaining: number | null = null;
    let waitRail: ReturnType<typeof buildLaneRailModel> | null = null;
    let onBoardTrack: GuidedOnBoardTrackModel | null = null;
    let incomingTrains: Array<{
      tripId: string;
      trainNumber: string;
      headsign: string;
      departSec: number;
      etaMin: number;
      isSelectedLeg: boolean;
      isOriginatingHere?: boolean;
      isActiveOnMap?: boolean;
      firstStationName?: string;
      firstDepartSec?: number;
    }> = [];

    if (step.kind === 'WAIT_PLATFORM' && leg) {
      followTripId = null;
      mapHandle.setFollowLock(false);
      syncGuidedStation(leg.fromId);
      mapHandle.setSelectedPedestrianTransfer(null, null, locale);
      mapHandle.railLayer.setFocusedTrain(guidedPeekTripId || leg.tripId, leg.routeId);
      syncGuidedTrail(leg.tripId);

      // Build 4-node upstream rail illustration + up to 2 incoming trains for this leg
      const tripObjForRail = data.schedule.trips.find((tr) => tr.id === leg.tripId);
      waitRail = buildLaneRailModel(
        data.schedule,
        data.stations,
        leg.fromId,
        leg.routeId,
        serviceSeconds,
        90 * 60,
        tripObjForRail?.d ?? null,
        leg.headsign,
      );
      const fromIdx = data.schedule.stationIds.indexOf(leg.fromId);
      const toIdx = data.schedule.stationIds.indexOf(leg.toId);
      if (fromIdx >= 0 && toIdx >= 0) {
        const upcoming = data.schedule.trips
          .filter((tr) => tr.r === leg.routeId)
          .map((tr) => {
            const iO = tr.s.findIndex((s) => s[0] === fromIdx);
            const iD = iO >= 0 ? tr.s.findIndex((s, i) => i > iO && s[0] === toIdx) : -1;
            if (iO < 0 || iD <= iO) return null;
            const dep = tr.s[iO][2];
            // Strictly exclude trains that have already departed or are departing right now (< 35s away);
            // only offer the next 2 trains that will actually arrive after the journey starts!
            if (dep < serviceSeconds + 35 || dep > serviceSeconds + 3 * 3600) return null;
            const firstSid = data.schedule.stationIds[tr.s[0][0]];
            return {
              tripId: tr.id,
              trainNumber: tr.num,
              headsign: tr.h || leg.headsign,
              departSec: dep,
              etaMin: Math.max(1, Math.round((dep - serviceSeconds) / 60)),
              isSelectedLeg: tr.id === leg.tripId,
              isOriginatingHere: tr.s[0][0] === fromIdx,
              isActiveOnMap: Boolean(latestFrame?.trains.some((x) => x.tripId === tr.id)),
              firstStationName: stById.get(firstSid)?.name || firstSid,
              firstDepartSec: tr.s[0][2],
            };
          })
          .filter((x): x is NonNullable<typeof x> => Boolean(x))
          .sort((a, b) => a.departSec - b.departSec);
        incomingTrains = upcoming.slice(0, 2);
        // Clear stale peek if the peeked train has departed or is no longer in the 2 upcoming options
        if (guidedPeekTripId && !incomingTrains.some((x) => x.tripId === guidedPeekTripId)) {
          guidedPeekTripId = null;
        }
        // If the leg's scheduled train has already departed / is departing right now (< 35s),
        // automatically advance the leg to the first upcoming train arriving after start!
        if (leg.departSec < serviceSeconds + 35 && incomingTrains.length > 0) {
          const nextInc = incomingTrains[0];
          const nextTripObj = data.schedule.trips.find((tr) => tr.id === nextInc.tripId);
          if (nextTripObj) {
            const iO = nextTripObj.s.findIndex((s) => s[0] === fromIdx);
            const iD = iO >= 0 ? nextTripObj.s.findIndex((s, i) => i > iO && s[0] === toIdx) : -1;
            if (iO >= 0 && iD > iO) {
              leg.tripId = nextTripObj.id;
              leg.trainNumber = nextTripObj.num;
              leg.headsign = nextTripObj.h || leg.headsign;
              leg.departSec = nextTripObj.s[iO][2];
              leg.arriveSec = nextTripObj.s[iD][1];
              incomingTrains[0].isSelectedLeg = true;
              saveActiveGuidedSession(activeGuided);
            }
          }
        }
      }

      // Sourced platform info if available on schematic board
      const board = data.boards.boards.find((b) => b.code === leg.fromId) || null;
      const depInfo = getStationDepartures(data.schedule, data.stations, leg.fromId, serviceSeconds, 12, board).find(
        (d) => d.tripId === leg.tripId,
      );
      if (depInfo?.platformId) {
        platformText =
          locale === 'id'
            ? `${depInfo.platformId} (Skematik) · arah ${leg.headsign}`
            : `${depInfo.platformEn || depInfo.platformId} (Schematic) · toward ${leg.headsign}`;
      }

      etaMin = Math.max(0, Math.round((leg.departSec - serviceSeconds) / 60));
      if (etaMin <= 1 && lastGuidedApproachVibeTrip !== leg.tripId) {
        lastGuidedApproachVibeTrip = leg.tripId;
        triggerHaptic('approach');
      }

      // Compute upstream -> waiting station -> downstream geometry for directional awareness & auto-rotation
      const tripObj = data.schedule.trips.find((tr) => tr.id === leg.tripId);
      const waitSt = stById.get(leg.fromId);
      let prevSt: StationInfo | undefined;
      let nextSt: StationInfo | undefined;
      if (tripObj) {
        const wIdx = data.schedule.stationIds.indexOf(leg.fromId);
        const pos = tripObj.s.findIndex((s) => s[0] === wIdx);
        if (pos > 0) prevSt = stById.get(data.schedule.stationIds[tripObj.s[pos - 1][0]]);
        if (pos >= 0 && pos + 1 < tripObj.s.length) {
          nextSt = stById.get(data.schedule.stationIds[tripObj.s[pos + 1][0]]);
        }
      }

      if (waitSt) {
        const travelBearing = prevSt
          ? computeGeoBearingDeg(prevSt.lon, prevSt.lat, waitSt.lon, waitSt.lat)
          : nextSt
            ? computeGeoBearingDeg(waitSt.lon, waitSt.lat, nextSt.lon, nextSt.lat)
            : 0;
        const targetBearing =
          activeGuided.cameraMode === 'platform'
            ? (travelBearing - 90 + 360) % 360
            : activeGuided.cameraMode === 'forward'
              ? travelBearing
              : 0;

        if (prevSt) {
          approachDirectionText =
            activeGuided.cameraMode === 'platform'
              ? locale === 'id'
                ? `Kereta datang dari kiri (${prevSt.name}) → arah ${leg.headsign}`
                : `Train approaching from left (${prevSt.name}) → toward ${leg.headsign}`
              : locale === 'id'
                ? `Kereta datang dari ${prevSt.name} → arah ${leg.headsign}`
                : `Train approaching from ${prevSt.name} → toward ${leg.headsign}`;
        } else {
          approachDirectionText =
            locale === 'id'
              ? `Kereta berangkat dari ${waitSt.name} → arah ${leg.headsign}`
              : `Train departs from ${waitSt.name} → toward ${leg.headsign}`;
        }

        const stepKey = `wait:${idx}:${leg.tripId}:${activeGuided.cameraMode}`;
        const activeTrain = latestFrame?.trains.find((tr) => tr.tripId === leg.tripId);
        if (!guidedPeekTripId && !guidedUserRoamed && (animateCamera || lastGuidedCameraStepKey !== stepKey)) {
          lastGuidedCameraStepKey = stepKey;
          let centerLon = waitSt.lon;
          let centerLat = waitSt.lat;
          let zoom = 15.8;
          if (activeTrain) {
            const trLon = mercToLon(activeTrain.mx);
            const trLat = mercToLat(activeTrain.my);
            const dDeg = Math.hypot(trLon - waitSt.lon, trLat - waitSt.lat);
            if (dDeg > 0.002 && dDeg < 0.14) {
              centerLon = waitSt.lon * 0.65 + trLon * 0.35;
              centerLat = waitSt.lat * 0.65 + trLat * 0.35;
              zoom = Math.max(12.2, Math.min(16.0, 15.8 - Math.log2(dDeg / 0.0045)));
            }
          }
          guidedProgrammaticMoveUntilMs = performance.now() + 650;
          mapHandle.map.easeTo({
            center: [centerLon, centerLat],
            zoom,
            bearing: targetBearing,
            duration: reducedMotion ? 0 : 360,
          });
        }
      }
    } else if (step.kind === 'ON_BOARD' && leg) {
      if (!guidedUserRoamed) {
        followTripId = leg.tripId;
        mapHandle.setFollowLock(true);
      } else {
        followTripId = null;
        mapHandle.setFollowLock(false);
      }
      syncGuidedStation(leg.toId);
      mapHandle.setSelectedPedestrianTransfer(null, null, locale);
      mapHandle.railLayer.setFocusedTrain(leg.tripId, leg.routeId);
      syncGuidedTrail(leg.tripId);

      const tl = getTrainTimeline(data.schedule, data.stations, leg.tripId, serviceSeconds);
      const curPos = tl.findIndex((s) => s.status === 'CURRENT');
      const toPos = tl.findIndex((s) => s.stationId === leg.toId);
      if (curPos >= 0 && toPos >= curPos) {
        stopsRemaining = Math.max(0, toPos - curPos);
      }

      // Build train-centered live moving track model from schedule stop timestamps
      const obTrip = data.schedule.trips.find((tr) => tr.id === leg.tripId);
      if (obTrip && obTrip.s.length >= 2) {
        const sArr = obTrip.s;
        let contPos = 0;
        let status: GuidedOnBoardTrackModel['status'] = 'MOVING';
        let statusLabelId = 'Berjalan';
        let statusLabelEn = 'Moving';
        let nextStName = leg.toName;
        let nextEtaMin = Math.max(0, Math.round((leg.arriveSec - serviceSeconds) / 60));

        const stNameAt = (idxInTrip: number) => {
          const sid = data.schedule.stationIds[sArr[idxInTrip][0]];
          return stById.get(sid)?.name || sid;
        };

        if (serviceSeconds <= sArr[0][2]) {
          contPos = 0;
          status = 'STOPPED';
          const nm = stNameAt(0);
          statusLabelId = `Berhenti di ${nm}`;
          statusLabelEn = `Stopped at ${nm}`;
          nextStName = stNameAt(Math.min(1, sArr.length - 1));
          nextEtaMin = Math.max(0, Math.round((sArr[Math.min(1, sArr.length - 1)][1] - serviceSeconds) / 60));
        } else if (serviceSeconds >= sArr[sArr.length - 1][1]) {
          contPos = sArr.length - 1;
          status = 'STOPPED';
          const nm = stNameAt(sArr.length - 1);
          statusLabelId = `Tiba di ${nm}`;
          statusLabelEn = `Stopped at ${nm}`;
          nextStName = nm;
          nextEtaMin = 0;
        } else {
          for (let k = 0; k < sArr.length; k++) {
            const arr = sArr[k][1];
            const dep = sArr[k][2];
            if (serviceSeconds >= arr && serviceSeconds <= dep) {
              contPos = k;
              status = 'STOPPED';
              const nm = stNameAt(k);
              statusLabelId = `Berhenti di ${nm}`;
              statusLabelEn = `Stopped at ${nm}`;
              const nxt = Math.min(k + 1, sArr.length - 1);
              nextStName = stNameAt(nxt);
              nextEtaMin = Math.max(0, Math.round((sArr[nxt][1] - serviceSeconds) / 60));
              break;
            }
            if (k + 1 < sArr.length && serviceSeconds > dep && serviceSeconds < sArr[k + 1][1]) {
              const nextArr = sArr[k + 1][1];
              const segDur = Math.max(1, nextArr - dep);
              const frac = Math.max(0, Math.min(1, (serviceSeconds - dep) / segDur));
              contPos = k + frac;
              const prevNm = stNameAt(k);
              const nextNm = stNameAt(k + 1);
              nextStName = nextNm;
              nextEtaMin = Math.max(0, Math.round((nextArr - serviceSeconds) / 60));
              if (serviceSeconds - dep <= 25 || frac < 0.14) {
                status = 'DEPARTING';
                statusLabelId = `Berangkat dari ${prevNm}`;
                statusLabelEn = `Departing ${prevNm}`;
              } else if (nextArr - serviceSeconds <= 45 || frac > 0.84) {
                status = 'ARRIVING';
                statusLabelId = `Mendekati ${nextNm}`;
                statusLabelEn = `Arriving at ${nextNm}`;
              } else {
                status = 'MOVING';
                statusLabelId = `Berjalan menuju ${nextNm}`;
                statusLabelEn = `Moving to ${nextNm}`;
              }
              break;
            }
          }
        }

        const winStart = Math.max(0, Math.floor(contPos) - 1);
        const winEnd = Math.min(sArr.length - 1, Math.ceil(contPos) + 3);
        const stopNodes: GuidedOnBoardTrackModel['stops'] = [];
        for (let j = winStart; j <= winEnd; j++) {
          const sid = data.schedule.stationIds[sArr[j][0]];
          const isCurrentStoppedHere =
            status === 'STOPPED' &&
            Math.abs(j - contPos) < 0.05 &&
            j < sArr.length - 1;
          stopNodes.push({
            stationId: sid,
            name: stById.get(sid)?.name || sid,
            offsetStops: j - contPos,
            etaMin: Math.max(0, Math.round((sArr[j][1] - serviceSeconds) / 60)),
            departCountdownSec: isCurrentStoppedHere
              ? Math.max(0, Math.round(sArr[j][2] - serviceSeconds))
              : undefined,
            isPassed: j < contPos - 0.02,
            isTarget: sid === leg.toId,
          });
        }
        onBoardTrack = {
          status,
          statusLabelId,
          statusLabelEn,
          nextStationName: nextStName,
          nextEtaMin,
          stops: stopNodes,
        };
      }

      const stepKey = `ride:${idx}:${leg.tripId}:${activeGuided.cameraMode}`;
      if (!guidedUserRoamed && (animateCamera || lastGuidedCameraStepKey !== stepKey)) {
        lastGuidedCameraStepKey = stepKey;
        const activeTrain = latestFrame?.trains.find((tr) => tr.tripId === leg.tripId);
        const fromSt = stById.get(leg.fromId);
        const toSt = stById.get(leg.toId);
        const bDeg = fromSt && toSt ? computeGeoBearingDeg(fromSt.lon, fromSt.lat, toSt.lon, toSt.lat) : 0;
        const targetBearing = activeGuided.cameraMode === 'forward' ? bDeg : 0;
        if (activeTrain) {
          guidedProgrammaticMoveUntilMs = performance.now() + 650;
          mapHandle.map.easeTo({
            center: [mercToLon(activeTrain.mx), mercToLat(activeTrain.my)],
            zoom: 15.2,
            bearing: targetBearing,
            duration: reducedMotion ? 0 : 340,
          });
        }
      }
    } else if (step.kind === 'TRANSFER_WALK' && step.transferIndex !== undefined) {
      followTripId = null;
      mapHandle.setFollowLock(false);
      mapHandle.railLayer.setFocusedTrain(null, null);
      syncGuidedTrail(null);
      const tr = activeGuided.option.transfers?.[step.transferIndex];
      const fromSt = tr ? stById.get(tr.fromStationId) : undefined;
      const toSt = tr ? stById.get(tr.toStationId) : undefined;
      if (tr?.pedestrianTransferId) {
        mapHandle.setSelectedPedestrianTransfer(tr.pedestrianTransferId, tr.fromStationId, locale);
      }
      if (toSt) syncGuidedStation(toSt.id);
      approachDirectionText =
        locale === 'id'
          ? `Lurus ke depan ↑ menuju ${toSt?.name || tr?.toStationName || 'peron transit'}`
          : `Straight ahead ↑ toward ${toSt?.name || tr?.toStationName || 'transfer platform'}`;

      const stepKey = `walk:${idx}:${activeGuided.cameraMode}`;
      if (!guidedUserRoamed && (animateCamera || lastGuidedCameraStepKey !== stepKey) && fromSt && toSt) {
        lastGuidedCameraStepKey = stepKey;
        const walkBearing = computeGeoBearingDeg(fromSt.lon, fromSt.lat, toSt.lon, toSt.lat);
        guidedProgrammaticMoveUntilMs = performance.now() + 650;
        mapHandle.map.easeTo({
          center: [(fromSt.lon + toSt.lon) * 0.5, (fromSt.lat + toSt.lat) * 0.5],
          zoom: 16.5,
          bearing: activeGuided.cameraMode === 'north' ? 0 : walkBearing,
          duration: reducedMotion ? 0 : 360,
        });
      }
    } else if (step.kind === 'ARRIVED') {
      followTripId = null;
      mapHandle.setFollowLock(false);
      mapHandle.railLayer.setFocusedTrain(null, null);
      syncGuidedTrail(null);
      mapHandle.setSelectedPedestrianTransfer(null, null, locale);
      syncGuidedStation(activeGuided.destId);
      const destSt = stById.get(activeGuided.destId);
      const stepKey = `arrived:${idx}`;
      if ((animateCamera || lastGuidedCameraStepKey !== stepKey) && destSt) {
        lastGuidedCameraStepKey = stepKey;
        mapHandle.map.easeTo({
          center: [destSt.lon, destSt.lat],
          zoom: 14.4,
          bearing: 0,
          duration: reducedMotion ? 0 : 340,
        });
      }
    }

    // Keep ALL trains relevant to this journey (all legs + upcoming candidates + peeked train) crisp at 100%,
    // while every unrelated train on the network stays faintly visible (~10%).
    const journeyTripIds = new Set<string>(activeGuided.option.legs.map((l) => l.tripId));
    for (const inc of incomingTrains) journeyTripIds.add(inc.tripId);
    if (guidedPeekTripId) journeyTripIds.add(guidedPeekTripId);
    const journeyTripList = [...journeyTripIds];
    mapHandle.railLayer.setJourneyTripIds(journeyTripList);
    trainLabels?.setFocusState(null, true, lastGuidedSelectedStationId);
    trainLabels?.setJourneyFocus(true, journeyTripList, guidedPeekTripId ?? followTripId);

    const stepConfirmKey = `${activeGuided.savedAtMs}:${idx}`;
    guidedOverlay.render(
      activeGuided,
      locale,
      {
        platformText,
        approachDirectionText,
        etaMin,
        stopsRemaining,
        serviceSeconds,
        waitRail,
        onBoardTrack,
        incomingTrains,
        peekingTrainId: guidedPeekTripId,
        userRoamed: guidedUserRoamed,
        stepConfirmed: guidedConfirmedSteps.has(stepConfirmKey),
      },
      {
        onSelectStep(nextStepIdx, explicitConfirm) {
          if (!activeGuided) return;
          // If the user explicitly confirmed boarding while viewing a specific incoming train,
          // bind that peeked train as the active leg before entering ON_BOARD!
          if (explicitConfirm && guidedPeekTripId) {
            const curSteps = buildGuidedSteps(activeGuided.option);
            const curStep = curSteps[activeGuided.stepIndex];
            const curLeg = curStep ? activeGuided.option.legs[curStep.legIndex] : undefined;
            if (curStep?.kind === 'WAIT_PLATFORM' && curLeg && curLeg.tripId !== guidedPeekTripId) {
              const pTrip = data.schedule.trips.find((tr) => tr.id === guidedPeekTripId);
              const fromIdx = data.schedule.stationIds.indexOf(curLeg.fromId);
              const toIdx = data.schedule.stationIds.indexOf(curLeg.toId);
              if (pTrip && fromIdx >= 0 && toIdx >= 0) {
                const iO = pTrip.s.findIndex((s) => s[0] === fromIdx);
                const iD = iO >= 0 ? pTrip.s.findIndex((s, i) => i > iO && s[0] === toIdx) : -1;
                if (iO >= 0 && iD > iO) {
                  activeGuided.option.legs[curStep.legIndex] = {
                    ...curLeg,
                    tripId: pTrip.id,
                    trainNumber: pTrip.num,
                    headsign: pTrip.h || curLeg.headsign,
                    departSec: pTrip.s[iO][2],
                    arriveSec: pTrip.s[iD][1],
                  };
                }
              }
            }
          }
          guidedPeekTripId = null;
          guidedUserRoamed = false;
          activeGuided.stepIndex = nextStepIdx;
          if (explicitConfirm) {
            guidedConfirmedSteps.add(`${activeGuided.savedAtMs}:${nextStepIdx}`);
          }
          activeGuided.savedAtMs = Date.now();
          if (explicitConfirm) {
            guidedConfirmedSteps.add(`${activeGuided.savedAtMs}:${nextStepIdx}`);
          }
          saveActiveGuidedSession(activeGuided);
          renderAndSyncGuided(true);
        },
        onConfirmAtPlatform(stepKey) {
          guidedConfirmedSteps.add(stepKey);
          renderAndSyncGuided(false);
        },
        async onSubmitCrowd(targetType, targetId, level) {
          try {
            const res = await submitCrowdReport(targetType, targetId, level);
            if (res.summary) {
              latestCrowd = res.summary;
              shell.setCrowdSnapshot(latestCrowd);
            }
            return res.ok;
          } catch {
            return false;
          }
        },
        onToggleCameraMode() {
          if (!activeGuided) return;
          guidedPeekTripId = null;
          guidedUserRoamed = false;
          const order: Array<ActiveGuidedSession['cameraMode']> = ['platform', 'forward', 'north'];
          activeGuided.cameraMode = order[(order.indexOf(activeGuided.cameraMode) + 1) % order.length];
          saveActiveGuidedSession(activeGuided);
          renderAndSyncGuided(true);
        },
        onPeekTrain(tripId) {
          if (!activeGuided || !mapHandle) return;
          guidedPeekTripId = tripId;
          guidedUserRoamed = false;
          const headMerc = mapHandle.railLayer.getTrainHeadMerc(tripId);
          const activeTr = latestFrame?.trains.find((tr) => tr.tripId === tripId);
          const tripObj = data.schedule.trips.find((tr) => tr.id === tripId);
          if (tripObj) {
            mapHandle.railLayer.setFocusedTrain(tripId, tripObj.r);
          }
          const curSteps = buildGuidedSteps(activeGuided.option);
          const curLeg = activeGuided.option.legs[curSteps[activeGuided.stepIndex]?.legIndex ?? 0];
          const waitSt = curLeg ? stById.get(curLeg.fromId) : undefined;
          let trLon: number | null = null;
          let trLat: number | null = null;
          if (headMerc) {
            trLon = mercToLon(headMerc.mx);
            trLat = mercToLat(headMerc.my);
          } else if (activeTr) {
            trLon = mercToLon(activeTr.mx);
            trLat = mercToLat(activeTr.my);
          } else if (tripObj) {
            // Find the train's current/nearest scheduled stop if not yet spawned on track
            let bestStIdx = tripObj.s[0][0];
            for (const s of tripObj.s) {
              if (s[1] <= serviceSeconds) bestStIdx = s[0];
              else break;
            }
            const curSt = stById.get(data.schedule.stationIds[bestStIdx]);
            if (curSt) {
              trLon = curSt.lon;
              trLat = curSt.lat;
            }
          }
          guidedProgrammaticMoveUntilMs = performance.now() + 700;
          if (waitSt && trLon !== null && trLat !== null) {
            // Rotation-safe exact framing: center at midpoint between station & selected train,
            // and compute exact zoom so both fit comfortably inside the visible map area above the sheet!
            const midLon = (waitSt.lon + trLon) * 0.5;
            const midLat = (waitSt.lat + trLat) * 0.5;
            const dMerc = Math.hypot(
              lonToMercX(trLon) - lonToMercX(waitSt.lon),
              latToMercY(trLat) - latToMercY(waitSt.lat),
            );
            const isMobile = window.innerWidth <= 768;
            const availW = isMobile ? Math.max(220, window.innerWidth - 76) : Math.max(300, window.innerWidth - 460);
            const availH = isMobile ? Math.max(180, window.innerHeight * 0.42) : Math.max(260, window.innerHeight - 200);
            const targetSpanPx = Math.min(availW, availH) * 0.72;
            const zoom =
              dMerc > 1e-7
                ? Math.max(10.8, Math.min(15.2, Math.log2(targetSpanPx / (dMerc * 512))))
                : 15.2;
            mapHandle.map.easeTo({
              center: [midLon, midLat],
              zoom,
              padding: isMobile
                ? { top: 82, bottom: Math.round(window.innerHeight * 0.48), left: 0, right: 0 }
                : { top: 84, bottom: 40, left: 0, right: 380 },
              duration: reducedMotion ? 0 : 360,
            });
          } else if (trLon !== null && trLat !== null) {
            mapHandle.map.easeTo({
              center: [trLon, trLat],
              zoom: 14.6,
              duration: reducedMotion ? 0 : 340,
            });
          }
          renderAndSyncGuided(false);
        },
        onReturnToStation() {
          guidedPeekTripId = null;
          guidedUserRoamed = false;
          lastGuidedCameraStepKey = '';
          renderAndSyncGuided(true);
        },
        onSnapBack() {
          guidedPeekTripId = null;
          guidedUserRoamed = false;
          lastGuidedCameraStepKey = '';
          renderAndSyncGuided(true);
        },
        onShiftTrain(delta) {
          if (!activeGuided) return;
          const curSteps = buildGuidedSteps(activeGuided.option);
          const curSt = curSteps[activeGuided.stepIndex];
          const curLeg = activeGuided.option.legs[curSt.legIndex];
          if (!curLeg) return;
          const fromIdx = data.schedule.stationIds.indexOf(curLeg.fromId);
          const toIdx = data.schedule.stationIds.indexOf(curLeg.toId);
          if (fromIdx < 0 || toIdx < 0) return;

          const alts = data.schedule.trips
            .filter((tr) => tr.r === curLeg.routeId)
            .map((tr) => {
              const iO = tr.s.findIndex((s) => s[0] === fromIdx);
              const iD = iO >= 0 ? tr.s.findIndex((s, i) => i > iO && s[0] === toIdx) : -1;
              return iO >= 0 && iD > iO ? { tr, dep: tr.s[iO][2], arr: tr.s[iD][1] } : null;
            })
            .filter((x): x is NonNullable<typeof x> => Boolean(x))
            .sort((a, b) => a.dep - b.dep);

          const curPos = alts.findIndex((a) => a.tr.id === curLeg.tripId);
          const nextPos = curPos >= 0 ? Math.max(0, Math.min(alts.length - 1, curPos + delta)) : 0;
          const picked = alts[nextPos];
          if (!picked) return;
          activeGuided.option.legs[curSt.legIndex] = {
            ...curLeg,
            tripId: picked.tr.id,
            trainNumber: picked.tr.num,
            headsign: picked.tr.h || curLeg.headsign,
            departSec: picked.dep,
            arriveSec: picked.arr,
          };
          saveActiveGuidedSession(activeGuided);
          renderAndSyncGuided(true);
        },
        onReverseTrip() {
          if (!activeGuided) return;
          const prevOrig = activeGuided.originId;
          const prevDest = activeGuided.destId;
          const prefs = activeGuided.preferredModes;
          const variants = planJourneyVariants(
            data.schedule,
            data.stations,
            prevDest,
            prevOrig,
            serviceSeconds,
            prefs,
            latestCrowd,
          );
          const pick =
            variants.find((v) => v.variant === activeGuided!.variant || v.alsoBadges.includes(activeGuided!.variant)) ||
            variants[0];
          if (!pick) {
            exitGuidedJourney();
            return;
          }
          startGuidedJourney({
            source: activeGuided.source,
            preset: activeGuided.presetId ? savedPresets.find((p) => p.id === activeGuided!.presetId) : undefined,
            reversed: true,
            originId: prevDest,
            destId: prevOrig,
            variant: pick.variant,
            preferredModes: prefs,
            option: pick.option,
            estimatedFareRp: pick.estimatedFareRp,
          });
        },
        onExit: exitGuidedJourney,
        onOpenQris() {
          welcomeModal.openQris();
        },
      },
    );
  };

  const startGuidedJourney = (params: {
    source: 'preset' | 'instant';
    preset?: SavedJourneyPreset;
    reversed?: boolean;
    originId: string;
    destId: string;
    variant: ActiveGuidedSession['variant'];
    preferredModes: ActiveGuidedSession['preferredModes'];
    option: ActiveGuidedSession['option'];
    estimatedFareRp: number;
  }) => {
    clearAllSelection();
    const stById = new Map(data.stations.stations.map((s) => [s.id, s]));
    const origName = stById.get(params.originId)?.name || params.originId;
    const destName = stById.get(params.destId)?.name || params.destId;
    const title = params.preset ? params.preset.name : `${origName} → ${destName}`;

    // Record explicit journey into permanent Grouped History
    journeyHistory = recordJourneyHistory({
      id: `hist-${Date.now()}`,
      startedAtMs: Date.now(),
      source: params.source,
      presetId: params.preset?.id,
      presetName: params.preset?.name,
      presetIcon: params.preset?.icon,
      reversed: params.reversed,
      originId: params.originId,
      originName: origName,
      destId: params.destId,
      destName: destName,
      variant: params.variant,
      preferredModes: [...params.preferredModes],
      estimatedFareRp: params.estimatedFareRp,
      totalDurationMin: params.option.totalDurationMin,
      legs: params.option.legs,
      transfers: params.option.transfers || [],
    });
    journeyUi.rerender();

    activeGuided = {
      savedAtMs: Date.now(),
      source: params.source,
      presetId: params.preset?.id,
      title,
      originId: params.originId,
      destId: params.destId,
      variant: params.variant,
      preferredModes: [...params.preferredModes],
      estimatedFareRp: params.estimatedFareRp,
      option: params.option,
      stepIndex: 0,
      cameraMode: 'platform',
    };
    lastGuidedApproachVibeTrip = '';
    lastGuidedCameraStepKey = '';
    guidedUserRoamed = false;
    guidedConfirmedSteps.clear();
    saveActiveGuidedSession(activeGuided);
    shell.setSheetExpanded(false);
    renderAndSyncGuided(true);
    requestTick();
  };

  const journeyUi = new JourneyUiController({
    getLocale: () => locale,
    getStations: () => data.stations.stations,
    getCrowdSnapshot: () => latestCrowd,
    getPresets: () => savedPresets,
    getHistory: () => journeyHistory,
    computeVariants: (originId, destId, preferredModes) =>
      planJourneyVariants(
        data.schedule,
        data.stations,
        originId,
        destId,
        serviceSeconds,
        preferredModes,
        latestCrowd,
      ),
    onSavePreset(preset) {
      savedPresets = upsertSavedPreset(preset);
      journeyUi.rerender();
    },
    onDeletePreset(presetId) {
      savedPresets = deleteSavedPreset(presetId);
      journeyUi.rerender();
    },
    onSetPresetDefaultVariant(presetId, variant) {
      savedPresets = setPresetDefaultVariant(presetId, variant);
      journeyUi.rerender();
    },
    onStartGuidedJourney: startGuidedJourney,
    onDeleteHistoryEntry(entryId) {
      journeyHistory = deleteJourneyHistoryEntry(entryId);
      journeyUi.rerender();
    },
    onClearHistory() {
      clearJourneyHistory();
      journeyHistory = [];
      journeyUi.rerender();
    },
    onOpenQris() {
      welcomeModal.openQris();
    },
    getLegIntermediateStops(leg) {
      const tr = data.schedule.trips.find((x) => x.id === leg.tripId);
      if (!tr) return [];
      const fromIdx = data.schedule.stationIds.indexOf(leg.fromId);
      const toIdx = data.schedule.stationIds.indexOf(leg.toId);
      if (fromIdx < 0 || toIdx < 0) return [];
      const iO = tr.s.findIndex((s) => s[0] === fromIdx);
      const iD = iO >= 0 ? tr.s.findIndex((s, i) => i > iO && s[0] === toIdx) : -1;
      if (iO < 0 || iD <= iO + 1) return [];
      const stById = new Map(data.stations.stations.map((s) => [s.id, s]));
      return tr.s.slice(iO + 1, iD).map((s) => {
        const sid = data.schedule.stationIds[s[0]];
        return stById.get(sid)?.name || sid;
      });
    },
    getLegStopDetails(leg) {
      const stById = new Map(data.stations.stations.map((s) => [s.id, s]));
      const fromIdx = data.schedule.stationIds.indexOf(leg.fromId);
      const toIdx = data.schedule.stationIds.indexOf(leg.toId);
      const tr = data.schedule.trips.find((x) => x.id === leg.tripId);
      const stops: Array<{ id: string; name: string }> = [];
      if (tr && fromIdx >= 0 && toIdx >= 0) {
        const iO = tr.s.findIndex((s) => s[0] === fromIdx);
        const iD = iO >= 0 ? tr.s.findIndex((s, i) => i > iO && s[0] === toIdx) : -1;
        if (iO >= 0 && iD > iO) {
          for (let k = iO; k <= iD; k++) {
            const sid = data.schedule.stationIds[tr.s[k][0]];
            stops.push({ id: sid, name: stById.get(sid)?.name || sid });
          }
        }
      }
      // Next 2 trains about to arrive at this leg's origin station (strictly after current time, >= 35s)
      const incoming =
        fromIdx >= 0 && toIdx >= 0
          ? data.schedule.trips
              .filter((tItem) => tItem.r === leg.routeId)
              .map((tItem) => {
                const iO = tItem.s.findIndex((s) => s[0] === fromIdx);
                const iD = iO >= 0 ? tItem.s.findIndex((s, i) => i > iO && s[0] === toIdx) : -1;
                if (iO < 0 || iD <= iO) return null;
                const arr = tItem.s[iO][1];
                const dep = tItem.s[iO][2];
                if (dep < serviceSeconds + 35 || dep > serviceSeconds + 3 * 3600) return null;
                const atStation = serviceSeconds >= arr && serviceSeconds <= dep;
                return {
                  trainNumber: tItem.num,
                  departSec: dep,
                  etaMin: Math.max(1, Math.round((dep - serviceSeconds) / 60)),
                  atStation,
                  headsign: tItem.h || leg.headsign,
                };
              })
              .filter((x): x is NonNullable<typeof x> => Boolean(x))
              .sort((a, b) => a.departSec - b.departSec)
              .slice(0, 2)
          : [];
      return { stops, incoming };
    },
    onPreviewJourneyOption(option, expandPanel) {
      if (activeGuided || !mapHandle) return;
      if (!option) {
        mapHandle.setJourneyDimMode(false);
        mapHandle.setSelectedStation(null);
        mapHandle.setSelectedPedestrianTransfer(null, null, locale);
        mapHandle.railLayer.setJourneyTripIds(null);
        mapHandle.railLayer.setSelectedTripTrail(null);
        trainLabels?.setFocusState(null, false, null);
        trainLabels?.setJourneyFocus(false, null, null);
        mapHandle.setRouteFilter(getActiveRouteFilter());
        requestTick();
        return;
      }

      if (expandPanel) {
        shell.setSheetExpanded(true);
      }
      const previewTripIds = option.legs.map((l) => l.tripId);
      mapHandle.setJourneyDimMode(true);
      mapHandle.setRouteFilter(getRouteIdsFromOption(option));
      mapHandle.railLayer.setJourneyTripIds(previewTripIds);
      trainLabels?.setFocusState(null, true, option.legs[0]?.fromId ?? null);
      trainLabels?.setJourneyFocus(true, previewTripIds, null);
      const previewTrail = buildJourneyPreviewTrailMerc(option.legs, data.schedule, data.stations, data.corridors);
      mapHandle.railLayer.setSelectedTripTrail(previewTrail);
      mapHandle.setSelectedStation(option.legs[0]?.fromId ?? null);

      const firstWalk = option.transfers?.find((tr) => tr.pedestrianTransferId);
      if (firstWalk?.pedestrianTransferId) {
        mapHandle.setSelectedPedestrianTransfer(firstWalk.pedestrianTransferId, firstWalk.fromStationId, locale);
      } else {
        mapHandle.setSelectedPedestrianTransfer(null, null, locale);
      }

      // Smoothly frame the full previewed journey on the visible map area
      const stById = new Map(data.stations.stations.map((s) => [s.id, s]));
      let minLon = Infinity;
      let maxLon = -Infinity;
      let minLat = Infinity;
      let maxLat = -Infinity;
      const includeSt = (id: string) => {
        const s = stById.get(id);
        if (!s) return;
        if (s.lon < minLon) minLon = s.lon;
        if (s.lon > maxLon) maxLon = s.lon;
        if (s.lat < minLat) minLat = s.lat;
        if (s.lat > maxLat) maxLat = s.lat;
      };
      for (const l of option.legs) {
        includeSt(l.fromId);
        includeSt(l.toId);
      }
      if (Number.isFinite(minLon) && Number.isFinite(maxLon)) {
        const isMobile = window.innerWidth <= 768;
        mapHandle.map.fitBounds(
          [
            [minLon, minLat],
            [maxLon, maxLat],
          ],
          {
            padding: isMobile
              ? { top: 88, left: 32, right: 32, bottom: Math.round(window.innerHeight * 0.48) }
              : { top: 84, left: 410, right: 80, bottom: 72 },
            maxZoom: 14.5,
            duration: reducedMotion ? 0 : 340,
          },
        );
      }
      requestTick();
    },
  });
  shell.setJourneyUi(journeyUi);
  shell.setPlaying(isPlaying);
  shell.setEnabledRoutes(enabledRoutes);
  welcomeModal.open(false);
  if (!welcomeModal.isOpen()) {
    maybeShowWeekendWarning();
  }

  mapHandle = await createTrakartaMap({
    container: 'map',
    corridors: data.corridors,
    stations: data.stations,
    boards: data.boards,
    reducedMotion,
    onStationClick(stationId) {
      openStationById(stationId, true);
    },
    onPedestrianTransferClick(transferId) {
      const path = getPedestrianTransferById(transferId);
      const startReversed = Boolean(path && selectedStationId && path.toStationId === selectedStationId);
      openPedestrianTransfer(transferId, startReversed, true);
    },
    onMapClick(lngLat, point) {
      if (!mapHandle) return;
      const zoom = mapHandle.map.getZoom();

      // Deep-zoom outside-track station badge hit (circle + label next to schematic board)
      if (zoom >= 15.6 && trainLabels) {
        const boardCode = trainLabels.hitTestBoardBadge(point.x, point.y);
        if (boardCode) {
          openStationById(boardCode, true);
          return;
        }
      }

      const clickMx = lonToMercX(lngLat.lng);
      const clickMy = latToMercY(lngLat.lat);
      const mercPerPx = 1 / (512 * Math.pow(2, zoom));
      const hitTolMerc = 20 * mercPerPx;

      // Deep-zoom train name pill hit (clickable directly on the train's head-side label)
      if (zoom >= 15.2 && trainLabels) {
        const badgeTripId = trainLabels.hitTestTrainBadge(point.x, point.y);
        if (badgeTripId) {
          openTrainById(badgeTripId, true, true);
          return;
        }
      }

      // Full-body active train hit first (entire rendered ribbon from front to rear car)
      const hitTripId = mapHandle.railLayer.pickTrainAt(clickMx, clickMy, mercPerPx);
      if (hitTripId) {
        openTrainById(hitTripId, true, true);
        return;
      }

      // Deep-zoom schematic lane hit
      if (zoom >= 15.6) {
        for (const board of data.boards.boards) {
          for (const lane of board.lanes) {
            if (!matchesRouteFilter(lane.routeId, getActiveRouteFilter())) continue;
            for (const seg of lane.segments) {
              for (let i = 0; i < seg.merc.length - 2; i += 2) {
                const ax = seg.merc[i], ay = seg.merc[i + 1];
                const bx = seg.merc[i + 2], by = seg.merc[i + 3];
                const dx = bx - ax, dy = by - ay;
                const len2 = dx * dx + dy * dy;
                const proj = len2 > 1e-14 ? Math.max(0, Math.min(1, ((clickMx - ax) * dx + (clickMy - ay) * dy) / len2)) : 0;
                const d = Math.hypot(clickMx - (ax + dx * proj), clickMy - (ay + dy * proj));
                if (d < 12 * mercPerPx) {
                  openBoardLane(board.code, lane.id);
                  return;
                }
              }
            }
          }
        }
      }

      // Zoom-out mode (< 15.6): clicking any track (including dimmed 30% routes) selects that route track!
      if (zoom < 15.6) {
        let bestRoute: RouteId | null = null;
        let bestDist = 14 * mercPerPx;
        for (const c of data.corridors.corridors) {
          const m = c.merc;
          for (let i = 0; i < m.length - 2; i += 2) {
            const ax = m[i], ay = m[i + 1];
            const bx = m[i + 2], by = m[i + 3];
            const dx = bx - ax, dy = by - ay;
            const len2 = dx * dx + dy * dy;
            const proj = len2 > 1e-14 ? Math.max(0, Math.min(1, ((clickMx - ax) * dx + (clickMy - ay) * dy) / len2)) : 0;
            const d = Math.hypot(clickMx - (ax + dx * proj), clickMy - (ay + dy * proj));
            if (d < bestDist) {
              bestDist = d;
              bestRoute = c.routeId;
            }
          }
        }
        if (bestRoute) {
          selectRouteFilter(bestRoute);
          return;
        }
      }

      clearAllSelection();
    },
    onViewportChange(_zoom, kpbInView) {
      shell.updateDisclaimers(kpbInView);
    },
  });
  mapHandle.setRouteFilter(getActiveRouteFilter());

  // Privacy-first coarse IP network location (never asks for GPS permission!):
  // If user's network resolves inside Jabodetabek KRL coverage and they haven't moved the map yet,
  // gently zoom to their general neighborhood on load.
  let userHasInteracted = false;
  mapHandle.map.once('dragstart', () => {
    userHasInteracted = true;
  });
  mapHandle.map.once('zoomstart', () => {
    userHasInteracted = true;
  });
  void (async () => {
    const isInJabodetabek = (lon: number, lat: number) =>
      Number.isFinite(lon) &&
      Number.isFinite(lat) &&
      lon >= 106.2 &&
      lon <= 107.25 &&
      lat >= -6.68 &&
      lat <= -6.05;

    const tryLookup = async (url: string): Promise<{ lon: number; lat: number } | null> => {
      const ctrl = new AbortController();
      const timer = window.setTimeout(() => ctrl.abort(), 2200);
      try {
        const res = await fetch(url, { signal: ctrl.signal });
        if (!res.ok) return null;
        const j = (await res.json()) as Record<string, unknown>;
        const lat = Number(j.latitude ?? j.lat);
        const lon = Number(j.longitude ?? j.lon);
        if (isInJabodetabek(lon, lat)) return { lon, lat };
        return null;
      } catch {
        return null;
      } finally {
        window.clearTimeout(timer);
      }
    };

    const loc = (await tryLookup('https://ipwho.is/')) ?? (await tryLookup('https://get.geojs.io/v1/ip/geo.json'));
    if (loc && !userHasInteracted && !selectedStationId && !selectedTrainTripId && !selectedLaneId) {
      // Find the closest KRL route to the detected general location and frame that whole route in the available viewport
      // (without selecting or filtering it!)
      let closestRoute: RouteId | null = null;
      let minDistSq = Infinity;
      const locMx = lonToMercX(loc.lon);
      const locMy = latToMercY(loc.lat);

      for (const c of data.corridors.corridors) {
        const m = c.merc;
        for (let i = 0; i < m.length; i += 6) {
          const dx = m[i] - locMx;
          const dy = m[i + 1] - locMy;
          const d2 = dx * dx + dy * dy;
          if (d2 < minDistSq) {
            minDistSq = d2;
            closestRoute = c.routeId;
          }
        }
      }

      if (closestRoute) {
        fitRouteInViewport(closestRoute, false);
      }
    }
  })();

  // Allow free map roaming during active Guided Journey (pan/drag/arrow keys)
  // while keeping train follow LOCKED during zoom in/out (wheel, pinch, dblclick, +/- buttons).
  mapHandle.map.on('movestart', (e) => {
    if (!activeGuided || guidedUserRoamed) return;
    const orig = e.originalEvent as Event | undefined;
    const isUserInitiated = Boolean(orig) || performance.now() > guidedProgrammaticMoveUntilMs;
    if (!isUserInitiated) return;
    if (followTripId) {
      const isZoomEvent =
        mapHandle.map.isZooming() ||
        orig?.type === 'wheel' ||
        orig?.type === 'dblclick' ||
        (orig && 'touches' in orig && (orig as TouchEvent).touches.length >= 2) ||
        (orig?.target instanceof Element &&
          Boolean(orig.target.closest('.maplibregl-ctrl-zoom-in, .maplibregl-ctrl-zoom-out, .maplibregl-ctrl-compass')));
      // Never detach follow mode on zoom gestures or programmatic recentering ticks;
      // mouse/touch pans are handled cleanly by `dragstart` below.
      if (
        !orig ||
        isZoomEvent ||
        orig.type === 'mousedown' ||
        orig.type === 'mousemove' ||
        orig.type === 'touchstart' ||
        orig.type === 'touchmove'
      ) {
        return;
      }
    }
    guidedUserRoamed = true;
    followTripId = null;
    mapHandle?.setFollowLock(false);
    renderAndSyncGuided(false);
  });

  // Automatically release train-follow ONLY when the user pans manually with 1 finger/mouse (NOT on zoom/pinch-zoom!)
  mapHandle.map.on('dragstart', (e) => {
    const orig = e.originalEvent as TouchEvent | MouseEvent | undefined;
    if (orig && 'touches' in orig && orig.touches.length >= 2) return;
    if (mapHandle?.map.isZooming()) return;
    if (activeGuided) {
      if (!guidedUserRoamed) {
        guidedUserRoamed = true;
        followTripId = null;
        mapHandle?.setFollowLock(false);
        renderAndSyncGuided(false);
      }
      return;
    }
    if (!followTripId) return;
    followTripId = null;
    mapHandle?.setFollowLock(false);
    if (selectedTrainTripId) openTrainById(selectedTrainTripId, false, false);
  });

  // After a zoom gesture finishes while following a train, snap immediately back to the train's head
  mapHandle.map.on('zoomend', () => {
    if (followTripId && mapHandle) {
      const head = mapHandle.railLayer.getTrainHeadMerc(followTripId);
      const ft = latestFrame?.trains.find((tr) => tr.tripId === followTripId);
      if (head || ft) {
        mapHandle.centerOnPoint(mercToLon(head?.mx ?? ft!.mx), mercToLat(head?.my ?? ft!.my), true, true);
      }
    }
  });

  // Keyboard Escape clears any selection, trail, or follow mode
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') clearAllSelection();
  });

  // Native Android Back button hook (returns true if UI handled Back, false to let Android exit)
  (window as unknown as Record<string, unknown>).__trakartaHandleBack = (): boolean => {
    if (welcomeModal.isOpen()) {
      welcomeModal.close(false);
      return true;
    }
    if (weekendModal.isOpen()) {
      weekendModal.close(false);
      return true;
    }
    if (activeGuided) {
      if (guidedUserRoamed || guidedPeekTripId) {
        guidedUserRoamed = false;
        guidedPeekTripId = null;
        lastGuidedCameraStepKey = '';
        renderAndSyncGuided(true);
      } else {
        guidedOverlay.promptExitConfirm(locale, exitGuidedJourney);
      }
      return true;
    }
    if (shell.closeNotificationsIfOpen()) {
      return true;
    }
    if (
      selectedTrainTripId ||
      selectedStationId ||
      selectedBoardCode ||
      selectedLaneId ||
      selectedRouteDetailsId ||
      selectedWalkId
    ) {
      clearAllSelection();
      return true;
    }
    if (shell.collapseSheetIfExpanded()) {
      return true;
    }
    return false;
  };

  trainLabels = new TrainLabelsOverlay(
    mapHandle.map,
    data.boards.boards,
    (tripId) => mapHandle!.railLayer.getTrainHeadMerc(tripId)
  );

  function requestTick(): void {
    if (!workerReady) return;
    if (workerBusy) {
      pendingTick = true;
      return;
    }
    workerBusy = true;
    pendingTick = false;
    worker.postMessage({ type: 'tick', serviceSeconds, routeFilter: getActiveRouteFilter() });
  }

  worker.onmessage = (event: MessageEvent<{ type: string; frame?: SimulationFrame }>) => {
    if (event.data.type === 'ready') {
      workerReady = true;
      requestTick();
      return;
    }
    if (event.data.type === 'frame' && event.data.frame) {
      workerBusy = false;
      latestFrame = event.data.frame;
      mapHandle?.railLayer.updateFrame(latestFrame);
      trainLabels?.updateFrame(latestFrame);
      shell.updateFrame(latestFrame);

      // Seamless terminus turnaround handoff: if the selected/followed train just finished its trip
      // and is continuing as its next scheduled outbound trip, transition selection & follow smoothly
      if (selectedTrainTripId) {
        const curActive = latestFrame.trains.find((tr) => tr.tripId === selectedTrainTripId);
        if (!curActive) {
          const nextTurnaround = latestFrame.trains.find((tr) => tr.previousTripId === selectedTrainTripId);
          if (nextTurnaround) {
            const wasFollowing = followTripId === selectedTrainTripId;
            openTrainById(nextTurnaround.tripId, false, wasFollowing);
            lastCalloutRefreshSec = serviceSeconds;
          }
        }
      }

      if (followTripId && mapHandle) {
        const head = mapHandle.railLayer.getTrainHeadMerc(followTripId);
        const ft = latestFrame.trains.find((tr) => tr.tripId === followTripId);
        if (head || ft) {
          mapHandle.centerOnPoint(mercToLon(head?.mx ?? ft!.mx), mercToLat(head?.my ?? ft!.my), true);
        }
      }

      // Immediately hydrate route details on the very first fresh worker frame after switching routes (~3ms!)
      if (routeDetailsNeedsFreshFrame && selectedRouteDetailsId) {
        const hasMatchingRoute =
          latestFrame.count === 0 || latestFrame.trains.some((tr) => tr.routeId === selectedRouteDetailsId);
        if (hasMatchingRoute) {
          routeDetailsNeedsFreshFrame = false;
          openRouteDetails(selectedRouteDetailsId);
        }
      } else if (Math.abs(serviceSeconds - lastCalloutRefreshSec) >= (activeGuided ? 1 : 2)) {
        // Live-update active guided commute every 1s (for smooth countdowns) or open callouts every 2s
        if (activeGuided) {
          renderAndSyncGuided(false);
          lastCalloutRefreshSec = serviceSeconds;
        } else if (selectedTrainTripId) {
          const activeTr = latestFrame.trains.find((tr) => tr.tripId === selectedTrainTripId);
          if (activeTr) {
            const timeline = getTrainTimeline(data.schedule, data.stations, activeTr.tripId, serviceSeconds);
            shell.showTrainCallout(activeTr, timeline, followTripId === activeTr.tripId);
            lastCalloutRefreshSec = serviceSeconds;
          }
        } else if (selectedStationId) {
          openStationById(selectedStationId, false);
        } else if (selectedBoardCode && selectedLaneId) {
          openBoardLane(selectedBoardCode, selectedLaneId, false);
        } else if (selectedRouteDetailsId) {
          openRouteDetails(selectedRouteDetailsId);
        }
      }

      if (pendingTick) {
        requestTick();
      }
    }
  };

  // Always start on a clean fresh website state after a page reload
  // (saved Presets & Journey History remain persisted in localStorage)
  saveActiveGuidedSession(null);

  // Interrupt web refresh / tab close when a guided journey is currently active
  window.addEventListener('beforeunload', (event) => {
    if (!activeGuided) return;
    event.preventDefault();
    event.returnValue = '';
  });

  worker.postMessage({
    type: 'init',
    corridors: data.corridors,
    stations: data.stations,
    schedule: data.schedule,
  });

  // Register offline PWA service worker ONLY in production builds so dev HMR stays fresh
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  // Lightweight read-only debug handle for real-browser verification
  (window as unknown as Record<string, unknown>).__trakartaV2 = {
    getStats: () => ({
      zoom: mapHandle?.map.getZoom() ?? 0,
      trainCount: latestFrame?.count ?? 0,
      spineFloats: latestFrame?.spinePoses.length ?? 0,
      renderCount: mapHandle?.railLayer.renderCount ?? 0,
      kpbInView: mapHandle?.isKpbInView() ?? false,
      routeCounts: latestFrame?.routeCounts ?? null,
    }),
    jumpTo: (lon: number, lat: number, zoom: number) => {
      mapHandle?.map.jumpTo({ center: [lon, lat], zoom });
    },
    selectBoardLane: (boardCode: string, laneId: string) => {
      openBoardLane(boardCode, laneId);
    },
    selectStation: (stationId: string) => {
      openStationById(stationId, true);
    },
    selectFirstTrainOnRoute: (routeId: RouteId) => {
      const tr = latestFrame?.trains.find((t) => t.routeId === routeId);
      if (tr) openTrainById(tr.tripId, true);
      return tr?.tripId ?? null;
    },
    setTab: (tab: 'overview' | 'journey' | 'sources') => {
      shell.setActiveTab(tab);
    },
    clearSelection: clearAllSelection,
    auditA11y: () => {
      const unlabeledButtons = [...document.querySelectorAll('button')].filter(
        (b) => !(b.textContent?.trim() || b.getAttribute('aria-label')?.trim()),
      ).length;
      const unlabeledInputs = [...document.querySelectorAll('input, select')].filter((el) => {
        const hasLabel = el.closest('label') !== null;
        const hasAria = Boolean(el.getAttribute('aria-label')?.trim() || el.getAttribute('title')?.trim());
        return !hasLabel && !hasAria;
      }).length;
      return {
        unlabeledButtons,
        unlabeledInputs,
        buttonCount: document.querySelectorAll('button').length,
        inputCount: document.querySelectorAll('input, select').length,
      };
    },
  };

  let lastNow = performance.now();
  let lastZoomTickNow = 0;
  function loop(now: number): void {
    const dtSec = Math.min(0.25, (now - lastNow) / 1000);
    lastNow = now;
    if (!document.hidden) {
      const zooming = Boolean(mapHandle?.map.isZooming());
      const canTick = !zooming || now - lastZoomTickNow >= 34;
      if (!simMode) {
        serviceSeconds = getWibNow().serviceSeconds;
        if (canTick) {
          lastZoomTickNow = now;
          requestTick();
        }
      } else if (isPlaying) {
        serviceSeconds = (serviceSeconds + dtSec * speed) % 86400;
        if (canTick) {
          lastZoomTickNow = now;
          requestTick();
        }
      }
    }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  // Register Service Worker for offline schedule caching & instant live updates (Web + APK)
  if ('serviceWorker' in navigator && window.location.protocol === 'https:') {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  // Hydrate live alerts & crowd overlays immediately + refresh every 60s
  mapHandle?.setStationOverlays(latestAlerts, latestCrowd);
  void syncLiveFeed();
  window.setInterval(() => {
    if (!document.hidden) void syncLiveFeed();
  }, 60_000);
}

bootstrap().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('[Trakarta v2] bootstrap failed:', err);
});
