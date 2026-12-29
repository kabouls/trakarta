import 'maplibre-gl/dist/maplibre-gl.css';
import './style.css';

import { loadAllData } from './data/assets.js';
import { getPedestrianTransferById } from './data/pedestrian-transfers.js';
import {
  fetchAlerts,
  fetchCrowdSummary,
  loadCachedAlerts,
  loadCachedCrowd,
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
  type TransitMode,
} from './data/types.js';
import { DEFAULT_LOCALE } from './lib/i18n.js';
import { createTrakartaMap } from './map/map.js';
import { TrainLabelsOverlay } from './map/train-labels.js';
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
import { buildTripTrailMerc } from './schedule/trip-trail.js';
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
    },
  });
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

  // Automatically release train-follow ONLY when the user pans manually with 1 finger/mouse (NOT on 2-finger pinch-zoom!)
  mapHandle.map.on('dragstart', (e) => {
    if (!followTripId) return;
    const orig = e.originalEvent as TouchEvent | MouseEvent | undefined;
    if (orig && 'touches' in orig && orig.touches.length >= 2) return;
    if (mapHandle?.map.isZooming()) return;
    followTripId = null;
    mapHandle?.setFollowLock(false);
    if (selectedTrainTripId) openTrainById(selectedTrainTripId, false, false);
  });

  // After a zoom gesture finishes while following a train, snap smoothly back to the train's head
  mapHandle.map.on('zoomend', () => {
    if (followTripId && mapHandle) {
      const head = mapHandle.railLayer.getTrainHeadMerc(followTripId);
      const ft = latestFrame?.trains.find((tr) => tr.tripId === followTripId);
      if (head || ft) {
        mapHandle.centerOnPoint(mercToLon(head?.mx ?? ft!.mx), mercToLat(head?.my ?? ft!.my), true);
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
      } else if (Math.abs(serviceSeconds - lastCalloutRefreshSec) >= 2) {
        // Live-update open station/lane/route/train detail callouts every 2s (preserving exact scroll position)
        if (selectedTrainTripId) {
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
