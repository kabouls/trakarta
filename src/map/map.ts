import maplibregl from 'maplibre-gl';
import { getCrowdMeta, type CrowdSnapshot, type ServiceAlert } from '../data/live-feed.js';
import { pedestrianTransfersToGeoJson } from '../data/pedestrian-transfers.js';
import {
  getRouteMode,
  isAllRouteFilter,
  type BoardsAsset,
  type CorridorsAsset,
  type Locale,
  type RouteFilterSpec,
  type StationsAsset,
} from '../data/types.js';
import { RailWebGLLayer } from './rail-webgl-layer.js';

export interface TrakartaMapHandle {
  map: maplibregl.Map;
  railLayer: RailWebGLLayer;
  setRouteFilter: (filter: RouteFilterSpec) => void;
  setJourneyDimMode: (active: boolean) => void;
  setSelectedStation: (stationId: string | null) => void;
  setSelectedPedestrianTransfer: (transferId: string | null, stationId: string | null, locale: Locale) => void;
  setStationOverlays: (alerts: ServiceAlert[], crowd: CrowdSnapshot) => void;
  flyToStation: (lon: number, lat: number, zoom?: number, hasCallout?: boolean) => void;
  fitBoundsInViewport: (bounds: [[number, number], [number, number]], hasCallout?: boolean) => void;
  centerOnPoint: (lon: number, lat: number, hasCallout?: boolean, force?: boolean) => void;
  setFollowLock: (active: boolean) => void;
  isKpbInView: () => boolean;
}

export function computeAvailablePadding(hasCallout: boolean): maplibregl.PaddingOptions {
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (w > 768) {
    return {
      top: 56,
      bottom: 48,
      left: 356,
      right: hasCallout ? 378 : 44,
    };
  }
  return {
    top: 56,
    bottom: hasCallout ? Math.min(Math.round(h * 0.48), 360) : 148,
    left: 16,
    right: 16,
  };
}

/**
 * Clean minimal light basemap style (offline-safe: uses OpenFreeMap vector tiles
 * when online, gracefully renders clean light canvas when offline without errors).
 */
function buildBasemapStyle(): string {
  // OpenFreeMap Positron: Rp0, zero API key, crisp vector tiles matching OG's white minimal look
  return 'https://tiles.openfreemap.org/styles/positron';
}

/** Canonical Jabodetabek transit/interchange stations */
export const TRANSIT_STATION_IDS = new Set([
  'MRI', 'THB', 'DU', 'JAKK', 'KPB', 'JNG',
  'MRT_DKA',
  'LRT_DKA', 'LRT_CWG', 'LRT_CKK', 'LRJ_MRI',
]);

function registerStationShapeIcons(map: maplibregl.Map): void {
  const makeCanvas = (
    shape: 'square' | 'triangle',
    selected: boolean,
    transit: boolean,
    accent = '#0f172a',
  ): ImageData => {
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const cx = size / 2;
    const cy = size / 2;
    const fill = selected ? accent : '#ffffff';
    const stroke = selected ? '#ffffff' : accent;
    const lineW = selected ? 7.5 : transit ? 6.8 : 5.8;

    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.fillStyle = fill;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineW;

    if (shape === 'square') {
      const half = transit ? 21 : 17;
      const r = transit ? 10 : 8.5;
      const x = cx - half;
      const y = cy - half;
      const w = half * 2;
      const h = half * 2;
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + w - r, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + r);
      ctx.lineTo(x + w, y + h - r);
      ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      ctx.lineTo(x + r, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - r);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      // Smoothly rounded equilateral triangle pointing up
      const rad = transit ? 26.5 : 22.5;
      const pts: [number, number][] = [
        [cx, cy - rad * 0.94],
        [cx + rad * 1.04, cy + rad * 0.8],
        [cx - rad * 1.04, cy + rad * 0.8],
      ];
      const cornerR = transit ? 15.0 : 13.0;
      ctx.beginPath();
      for (let i = 0; i < 3; i++) {
        const pPrev = pts[(i + 2) % 3];
        const pCur = pts[i];
        const pNext = pts[(i + 1) % 3];
        const v1x = pPrev[0] - pCur[0];
        const v1y = pPrev[1] - pCur[1];
        const l1 = Math.hypot(v1x, v1y) || 1;
        const v2x = pNext[0] - pCur[0];
        const v2y = pNext[1] - pCur[1];
        const l2 = Math.hypot(v2x, v2y) || 1;
        const ax = pCur[0] + (v1x / l1) * cornerR;
        const ay = pCur[1] + (v1y / l1) * cornerR;
        const bx = pCur[0] + (v2x / l2) * cornerR;
        const by = pCur[1] + (v2y / l2) * cornerR;
        if (i === 0) ctx.moveTo(ax, ay);
        else ctx.lineTo(ax, ay);
        ctx.quadraticCurveTo(pCur[0], pCur[1], bx, by);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    return ctx.getImageData(0, 0, size, size);
  };

  const specs: [string, 'square' | 'triangle', boolean, boolean, string][] = [
    ['trakarta-krl-sq', 'square', false, false, '#0f172a'],
    ['trakarta-krl-sq-t', 'square', false, true, '#0f172a'],
    ['trakarta-krl-sq-sel', 'square', true, false, '#0f172a'],
    ['trakarta-krl-sq-t-sel', 'square', true, true, '#0f172a'],
    ['trakarta-mrt-tri', 'triangle', false, false, '#0f172a'],
    ['trakarta-mrt-tri-t', 'triangle', false, true, '#0f172a'],
    ['trakarta-mrt-tri-sel', 'triangle', true, false, '#0f172a'],
    ['trakarta-mrt-tri-t-sel', 'triangle', true, true, '#0f172a'],
  ];
  for (const [id, shape, sel, transit, accent] of specs) {
    if (!map.hasImage(id)) {
      map.addImage(id, makeCanvas(shape, sel, transit, accent), { pixelRatio: 2 });
    }
  }
}

function stationsToGeoJson(stations: StationsAsset): GeoJSON.FeatureCollection<GeoJSON.Point> {
  return {
    type: 'FeatureCollection',
    features: stations.stations.map((s) => {
      const primaryRoute = s.routes[0];
      const primaryMode = primaryRoute ? getRouteMode(primaryRoute) : 'KRL';
      const isTransit = TRANSIT_STATION_IDS.has(s.id);
      let shapeIcon = '';
      let strokeColor = '#0f172a';
      let transitTextColor = '#0f172a';
      if (primaryMode === 'KRL') {
        shapeIcon = isTransit ? 'trakarta-krl-sq-t' : 'trakarta-krl-sq';
      } else if (primaryMode === 'MRT') {
        shapeIcon = isTransit ? 'trakarta-mrt-tri-t' : 'trakarta-mrt-tri';
      }
      // LRT uses circle dots with standardized #0f172a black outline matching KRL & MRT!
      const shapeIconSel = shapeIcon ? `${shapeIcon}-sel` : '';

      return {
        type: 'Feature',
        properties: {
          id: s.id,
          name: s.name,
          hasBoard: s.hasBoard,
          isTransit,
          calls: s.calls,
          routesCsv: s.routes.join(','),
          modesCsv: [...new Set(s.routes.map((r) => getRouteMode(r)))].join(','),
          primaryMode,
          shapeIcon,
          shapeIconSel,
          strokeColor,
          transitTextColor,
        },
        geometry: {
          type: 'Point',
          coordinates: [s.lon, s.lat],
        },
      };
    }),
  };
}

export async function createTrakartaMap(options: {
  container: HTMLElement | string;
  corridors: CorridorsAsset;
  stations: StationsAsset;
  boards: BoardsAsset;
  reducedMotion: boolean;
  onStationClick: (stationId: string) => void;
  onPedestrianTransferClick: (transferId: string) => void;
  onMapClick: (lngLat: { lng: number; lat: number }, point: { x: number; y: number }) => void;
  onViewportChange: (zoom: number, kpbInView: boolean) => void;
}): Promise<TrakartaMapHandle> {
  // Low-RAM Android cap: keep pixel ratio <= 1.5 on budget devices
  const nav = navigator as Navigator & { deviceMemory?: number };
  const isLowEnd =
    (nav.deviceMemory !== undefined && nav.deviceMemory <= 4) ||
    (navigator.hardwareConcurrency !== undefined && navigator.hardwareConcurrency <= 4);
  const pixelRatio = isLowEnd ? Math.min(window.devicePixelRatio || 1, 1.35) : Math.min(window.devicePixelRatio || 1, 2);

  // Compute exact KRL track + station footprint with a clean safe-zone buffer so border stations
  // (Rangkasbitung, Cikarang, Bogor, Tanjung Priok) remain comfortably centerable behind sidebars/callouts
  // without letting users pan far outside Jabodetabek rail coverage.
  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  for (const st of options.stations.stations) {
    if (st.lon < minLon) minLon = st.lon;
    if (st.lon > maxLon) maxLon = st.lon;
    if (st.lat < minLat) minLat = st.lat;
    if (st.lat > maxLat) maxLat = st.lat;
  }
  const isPortrait = window.innerHeight > window.innerWidth;
  const safeLon = isPortrait ? 0.25 : 0.16;
  const safeLat = isPortrait ? 0.85 : 0.16;
  const lockedBounds: [[number, number], [number, number]] = Number.isFinite(minLon)
    ? [
        [minLon - safeLon, minLat - safeLat],
        [maxLon + safeLon, maxLat + safeLat],
      ]
    : [
        [105.6, -7.2],
        [107.7, -5.3],
      ];

  const map = new maplibregl.Map({
    container: options.container,
    style: buildBasemapStyle(),
    center: [106.845, -6.21],
    zoom: 11.2,
    minZoom: isPortrait ? 8.4 : 9.5,
    maxZoom: 18.8,
    maxBounds: lockedBounds,
    pixelRatio,
    fadeDuration: 120,
    attributionControl: false,
  });

  // Progressive, silky wheel & trackpad zoom rates (never jumpy on mouse wheel or touchpads)
  map.scrollZoom.setWheelZoomRate(1 / 420);
  map.scrollZoom.setZoomRate(1 / 110);

  map.addControl(new maplibregl.NavigationControl({ showCompass: true, showZoom: true, visualizePitch: false }), 'top-right');
  map.addControl(new maplibregl.ScaleControl({ maxWidth: 90, unit: 'metric' }), 'bottom-right');
  map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right');

  // Show the North-reset compass button ONLY when the map is rotated/tilted away from North = top
  const syncCompassVisibility = () => {
    const compassBtn = map.getContainer().querySelector<HTMLButtonElement>('.maplibregl-ctrl-compass');
    if (!compassBtn) return;
    const isRotated = Math.abs(map.getBearing()) >= 0.5 || Math.abs(map.getPitch()) >= 0.5;
    compassBtn.classList.toggle('is-rotated', isRotated);
    compassBtn.title = 'Reset Utara ke atas / Reset North to top';
    compassBtn.setAttribute('aria-label', 'Reset Utara ke atas / Reset North to top');
  };
  map.on('move', syncCompassVisibility);
  map.on('rotate', syncCompassVisibility);
  map.on('pitch', syncCompassVisibility);
  map.on('moveend', syncCompassVisibility);
  requestAnimationFrame(syncCompassVisibility);

  // Keep compact attribution collapsed initially on mobile so it never obstructs the map center
  const collapseMobileAttribution = () => {
    if (window.innerWidth > 768) return;
    const attrib = map.getContainer().querySelector('details.maplibregl-ctrl-attrib') as HTMLDetailsElement | null;
    if (attrib) {
      attrib.open = false;
      attrib.classList.remove('maplibregl-compact-show');
    }
  };
  requestAnimationFrame(collapseMobileAttribution);

  await new Promise<void>((resolve) => {
    if (map.loaded()) resolve();
    else map.once('load', () => resolve());
  });
  collapseMobileAttribution();
  map.on('resize', collapseMobileAttribution);

  // Style Positron basemap with subtle Google-Maps-inspired pastel water & greenery,
  // soft rounded buildings, and reduced opacity on non-train map markings/labels.
  try {
    const style = map.getStyle();
    let buildingSource: string | null = null;
    let buildingSourceLayer: string | null = null;
    for (const layer of style?.layers || []) {
      const id = layer.id.toLowerCase();
      if (layer.type === 'background') {
        map.setPaintProperty(layer.id, 'background-color', '#fcfdfe');
      } else if (layer.type === 'fill') {
        if (id.includes('water') || id.includes('ocean') || id.includes('lake') || id.includes('river')) {
          map.setPaintProperty(layer.id, 'fill-color', '#d9ecfa');
          map.setPaintProperty(layer.id, 'fill-opacity', 0.92);
        } else if (
          id.includes('park') ||
          id.includes('wood') ||
          id.includes('grass') ||
          id.includes('forest') ||
          id.includes('garden') ||
          id.includes('green') ||
          id.includes('cemetery') ||
          id.includes('wetland')
        ) {
          map.setPaintProperty(layer.id, 'fill-color', '#e4f2e7');
          map.setPaintProperty(layer.id, 'fill-opacity', 0.78);
        } else if (id.includes('building')) {
          map.setPaintProperty(layer.id, 'fill-color', '#eff3f8');
          map.setPaintProperty(layer.id, 'fill-opacity', 0.6);
          map.setPaintProperty(layer.id, 'fill-outline-color', '#e4eaf2');
          if ('source' in layer && typeof layer.source === 'string') {
            buildingSource = layer.source;
            buildingSourceLayer = ('source-layer' in layer ? String(layer['source-layer']) : 'building');
          }
        } else if (id.includes('landuse') || id.includes('landcover') || id.includes('residential')) {
          map.setPaintProperty(layer.id, 'fill-opacity', 0.28);
        }
      } else if (layer.type === 'line') {
        if (id.includes('waterway') || id.includes('river')) {
          try {
            map.setPaintProperty(layer.id, 'line-color', '#cfe6f8');
            map.setPaintProperty(layer.id, 'line-opacity', 0.85);
          } catch {}
        } else if (
          id.includes('road') ||
          id.includes('highway') ||
          id.includes('street') ||
          id.includes('tunnel') ||
          id.includes('bridge') ||
          id.includes('path') ||
          id.includes('boundary') ||
          id.includes('border') ||
          id.includes('rail')
        ) {
          try {
            map.setPaintProperty(layer.id, 'line-opacity', 0.45);
          } catch {}
        }
      } else if (layer.type === 'symbol') {
        // Reduce opacity of all non-train basemap labels, POIs, and road shields
        try {
          map.setPaintProperty(layer.id, 'text-opacity', 0.42);
        } catch {}
        try {
          map.setPaintProperty(layer.id, 'icon-opacity', 0.36);
        } catch {}
      }
    }
    // Add a soft rounded-join casing over buildings so corners visually soften against the bright white map
    if (buildingSource && buildingSourceLayer) {
      map.addLayer({
        id: 'trakarta-building-soft-corners',
        type: 'line',
        source: buildingSource,
        'source-layer': buildingSourceLayer,
        minzoom: 14,
        layout: {
          'line-join': 'round',
          'line-cap': 'round',
        },
        paint: {
          'line-color': '#fcfdfe',
          'line-width': ['interpolate', ['linear'], ['zoom'], 14, 1.2, 17.5, 2.6],
          'line-blur': 1.1,
          'line-opacity': 0.85,
        },
      });
    }
  } catch {
    // Non-fatal if offline without basemap style
  }

  const railLayer = new RailWebGLLayer({
    corridors: options.corridors,
    boards: options.boards,
    reducedMotion: options.reducedMotion,
  });

  // Add static stations source (NEVER updated per frame)
  map.addSource('trakarta-stations', {
    type: 'geojson',
    data: stationsToGeoJson(options.stations),
  });

  // Event-driven overlay sources (updated only when /api/alerts or /api/crowd responds)
  map.addSource('trakarta-station-crowd', {
    type: 'geojson',
    data: { type: 'FeatureCollection', features: [] },
  });
  map.addSource('trakarta-station-alerts', {
    type: 'geojson',
    data: { type: 'FeatureCollection', features: [] },
  });

  // Subtle white wash in deep zoom so OpenFreeMap dims smoothly to ~30% visibility behind schematic boards
  map.addLayer({
    id: 'trakarta-deep-dim',
    type: 'background',
    paint: {
      'background-color': '#f8fafc',
      'background-opacity': ['interpolate', ['linear'], ['zoom'], 14.8, 0, 15.8, 0.7],
    },
  });

  // Custom WebGL Layer draws corridors, deep schematic boards, KPB deck & all 85+ trains on GPU
  map.addLayer(railLayer);

  // Subtle color-coded crowd halo behind stations that have >= 3 fresh community reports
  map.addLayer({
    id: 'trakarta-station-crowd-halos',
    type: 'circle',
    source: 'trakarta-station-crowd',
    minzoom: 10.5,
    paint: {
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 10.5, 9, 14, 13, 17.35, 16],
      'circle-color': ['get', 'color'],
      'circle-opacity': 0.22,
      'circle-stroke-color': ['get', 'color'],
      'circle-stroke-width': 2.2,
      'circle-stroke-opacity': 0.85,
    },
  });

  // Crisp static station nodes above tracks:
  // KRL = Rounded Square, MRT = Rounded Triangle, LRT = Circle (all white fill + mode stroke)
  registerStationShapeIcons(map);

  map.addLayer({
    id: 'trakarta-station-dots',
    type: 'circle',
    source: 'trakarta-stations',
    minzoom: 10.5,
    filter: ['==', ['get', 'primaryMode'], 'LRT'],
    paint: {
      'circle-radius': [
        'interpolate',
        ['linear'],
        ['zoom'],
        10.5,
        ['case', ['get', 'isTransit'], 5.2, 3.2],
        14,
        ['case', ['get', 'isTransit'], 7.2, 5.2],
        17.35,
        ['case', ['get', 'isTransit'], 8.5, 6.8],
      ],
      'circle-color': '#ffffff',
      'circle-stroke-color': ['get', 'strokeColor'],
      'circle-stroke-width': ['case', ['get', 'isTransit'], 2.2, 1.8],
      'circle-opacity': 1,
      'circle-stroke-opacity': 1,
    },
  });

  map.addLayer({
    id: 'trakarta-station-shapes',
    type: 'symbol',
    source: 'trakarta-stations',
    minzoom: 10.5,
    filter: ['!=', ['get', 'primaryMode'], 'LRT'],
    layout: {
      'icon-image': ['get', 'shapeIcon'],
      'icon-size': ['interpolate', ['linear'], ['zoom'], 10.5, 0.42, 14, 0.62, 17.35, 0.8],
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
    },
    paint: {
      'icon-opacity': 1,
    },
  });

  // Crisp "T" letter centered inside every transit/interchange station marker
  map.addLayer({
    id: 'trakarta-station-transit-t',
    type: 'symbol',
    source: 'trakarta-stations',
    minzoom: 10.5,
    filter: ['==', ['get', 'isTransit'], true],
    layout: {
      'text-field': 'T',
      'text-font': ['Noto Sans Bold'],
      'text-size': ['interpolate', ['linear'], ['zoom'], 10.5, 7.5, 14, 10, 17.35, 11.5],
      'text-offset': ['case', ['==', ['get', 'primaryMode'], 'MRT'], ['literal', [0, 0.14]], ['literal', [0, 0]]],
      'text-allow-overlap': true,
      'text-ignore-placement': true,
    },
    paint: {
      'text-color': ['get', 'transitTextColor'],
    },
  });

  // Active disruption / delay warning badges on affected stations
  map.addLayer({
    id: 'trakarta-station-alert-halos',
    type: 'circle',
    source: 'trakarta-station-alerts',
    minzoom: 9.6,
    paint: {
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 10, 14, 14],
      'circle-color': ['case', ['==', ['get', 'severity'], 'DISRUPTION'], '#DC2626', '#F59E0B'],
      'circle-opacity': 0.2,
      'circle-stroke-color': ['case', ['==', ['get', 'severity'], 'DISRUPTION'], '#DC2626', '#D97706'],
      'circle-stroke-width': 2.2,
    },
  });
  map.addLayer({
    id: 'trakarta-station-alert-badge',
    type: 'symbol',
    source: 'trakarta-station-alerts',
    minzoom: 9.6,
    layout: {
      'text-field': '!',
      'text-font': ['Noto Sans Bold'],
      'text-size': 11,
      'text-offset': [0.95, -0.95],
      'text-allow-overlap': true,
      'text-ignore-placement': true,
    },
    paint: {
      'text-color': ['case', ['==', ['get', 'severity'], 'DISRUPTION'], '#B91C1C', '#B45309'],
      'text-halo-color': '#FFFFFF',
      'text-halo-width': 2.2,
    },
  });

  // Crisp static station name labels (zero per-frame setData, OpenFreeMap glyphs)
  map.addLayer({
    id: 'trakarta-station-labels',
    type: 'symbol',
    source: 'trakarta-stations',
    minzoom: 10.5,
    layout: {
      'text-field': ['get', 'name'],
      'text-font': ['Noto Sans Regular'],
      'text-size': ['interpolate', ['linear'], ['zoom'], 10.5, 9.5, 12.2, 10.5, 16, 12.5, 17.35, 13.5],
      'text-offset': [0, -1.25],
      'text-anchor': 'bottom',
      'text-allow-overlap': false,
      'text-padding': 2,
    },
    paint: {
      'text-color': '#0f172a',
      'text-halo-color': '#ffffff',
      'text-halo-width': 2,
      'text-opacity': 1,
    },
  });

  // Subtle multimodal pedestrian transfer walkways (KRL <-> MRT <-> LRT)
  map.addSource('trakarta-pedestrian-transfers', {
    type: 'geojson',
    data: pedestrianTransfersToGeoJson(null, null, 'id'),
  });

  map.addLayer(
    {
      id: 'trakarta-walk-casing',
      type: 'line',
      source: 'trakarta-pedestrian-transfers',
      minzoom: 13.4,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#ffffff',
        'line-width': ['case', ['get', 'selected'], 6.4, ['get', 'highlighted'], 5.2, 4.4],
        'line-opacity': ['case', ['get', 'selected'], 0.88, ['get', 'highlighted'], 0.72, 0.52],
      },
    },
    railLayer.id,
  );

  map.addLayer(
    {
      id: 'trakarta-walk-line',
      type: 'line',
      source: 'trakarta-pedestrian-transfers',
      minzoom: 13.4,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': ['case', ['get', 'selected'], '#0f766e', ['get', 'highlighted'], '#0d9488', '#64748b'],
        'line-width': ['case', ['get', 'selected'], 3.4, ['get', 'highlighted'], 2.8, 2.2],
        'line-dasharray': [2.2, 1.4],
        'line-opacity': ['case', ['get', 'selected'], 0.92, ['get', 'highlighted'], 0.78, 0.56],
      },
    },
    railLayer.id,
  );

  // Generous invisible hit area so tapping/clicking walkways on mobile & desktop is effortless
  map.addLayer(
    {
      id: 'trakarta-walk-hit',
      type: 'line',
      source: 'trakarta-pedestrian-transfers',
      minzoom: 13.4,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#000000',
        'line-width': 18,
        'line-opacity': 0.01,
      },
    },
    railLayer.id,
  );

  map.addLayer(
    {
      id: 'trakarta-walk-label',
      type: 'symbol',
      source: 'trakarta-pedestrian-transfers',
      minzoom: 14.3,
      layout: {
        'symbol-placement': 'line-center',
        'text-field': ['get', 'label'],
        'text-font': ['Noto Sans Regular'],
        'text-size': ['case', ['get', 'selected'], 11, 10],
        'text-offset': [0, -0.85],
        'text-allow-overlap': false,
      },
      paint: {
        'text-color': ['case', ['get', 'selected'], '#0f766e', '#475569'],
        'text-halo-color': 'rgba(255,255,255,0.92)',
        'text-halo-width': 1.8,
        'text-opacity': ['case', ['get', 'selected'], 1.0, ['get', 'highlighted'], 0.92, 0.74],
      },
    },
    railLayer.id,
  );

  map.on('click', 'trakarta-station-dots', (e) => {
    const id = e.features?.[0]?.properties?.id;
    if (typeof id === 'string') {
      options.onStationClick(id);
    }
  });
  map.on('click', 'trakarta-station-shapes', (e) => {
    const id = e.features?.[0]?.properties?.id;
    if (typeof id === 'string') {
      options.onStationClick(id);
    }
  });
  map.on('click', 'trakarta-station-labels', (e) => {
    const id = e.features?.[0]?.properties?.id;
    if (typeof id === 'string') {
      options.onStationClick(id);
    }
  });
  map.on('click', 'trakarta-walk-hit', (e) => {
    const hitStations = map.queryRenderedFeatures(e.point, {
      layers: ['trakarta-station-dots', 'trakarta-station-shapes', 'trakarta-station-labels'],
    });
    if (hitStations.length > 0) return;
    const id = e.features?.[0]?.properties?.id;
    if (typeof id === 'string') {
      options.onPedestrianTransferClick(id);
    }
  });
  map.on('click', 'trakarta-walk-label', (e) => {
    const id = e.features?.[0]?.properties?.id;
    if (typeof id === 'string') {
      options.onPedestrianTransferClick(id);
    }
  });

  map.on('mouseenter', 'trakarta-station-dots', () => {
    map.getCanvas().style.cursor = 'pointer';
  });
  map.on('mouseleave', 'trakarta-station-dots', () => {
    map.getCanvas().style.cursor = '';
  });
  map.on('mouseenter', 'trakarta-station-shapes', () => {
    map.getCanvas().style.cursor = 'pointer';
  });
  map.on('mouseleave', 'trakarta-station-shapes', () => {
    map.getCanvas().style.cursor = '';
  });
  map.on('mouseenter', 'trakarta-walk-hit', () => {
    map.getCanvas().style.cursor = 'pointer';
  });
  map.on('mouseleave', 'trakarta-walk-hit', () => {
    map.getCanvas().style.cursor = '';
  });

  map.on('click', (e) => {
    const hitInteractive = map.queryRenderedFeatures(e.point, {
      layers: ['trakarta-station-dots', 'trakarta-station-shapes', 'trakarta-station-labels', 'trakarta-walk-hit', 'trakarta-walk-label'],
    });
    if (hitInteractive.length > 0) return;
    options.onMapClick(e.lngLat, e.point);
  });

  const kpb = options.boards.kpbCrossing;
  const isKpbInView = (): boolean => {
    if (map.getZoom() < 15.2) return false;
    const b = map.getBounds();
    return b.contains([kpb.lon, kpb.lat]);
  };

  let activeRouteFilter: RouteFilterSpec = 'ALL';
  let journeyDimMode = false;
  let lastDeepFilterState = false;
  const applyStationLayerFilters = (deep: boolean) => {
    // Only filter out board stations in deep zoom; keep all other routes' stations gently visible evenly (18% during journey mode, 30% normally)
    const dimOpacity = journeyDimMode ? 0.18 : 0.3;
    const lrtFilter: maplibregl.FilterSpecification = deep
      ? ['all', ['==', ['get', 'primaryMode'], 'LRT'], ['!', ['get', 'hasBoard']]]
      : ['==', ['get', 'primaryMode'], 'LRT'];
    const shapeFilter: maplibregl.FilterSpecification = deep
      ? ['all', ['!=', ['get', 'primaryMode'], 'LRT'], ['!', ['get', 'hasBoard']]]
      : ['!=', ['get', 'primaryMode'], 'LRT'];
    const deepFilter: maplibregl.FilterSpecification | null = deep ? ['!', ['get', 'hasBoard']] : null;
    map.setFilter('trakarta-station-dots', lrtFilter);
    map.setFilter('trakarta-station-shapes', shapeFilter);
    map.setFilter('trakarta-station-labels', deepFilter);
    const transitFilter: maplibregl.FilterSpecification = deep
      ? ['all', ['==', ['get', 'isTransit'], true], ['!', ['get', 'hasBoard']]]
      : ['==', ['get', 'isTransit'], true];
    map.setFilter('trakarta-station-transit-t', transitFilter);

    let opacityExpr: maplibregl.ExpressionSpecification | number = 1.0;
    if (!isAllRouteFilter(activeRouteFilter)) {
      if (typeof activeRouteFilter === 'string') {
        opacityExpr = ['case', ['in', activeRouteFilter, ['get', 'routesCsv']], 1.0, dimOpacity];
      } else if (activeRouteFilter.length === 0) {
        opacityExpr = dimOpacity;
      } else {
        const routeChecks = activeRouteFilter.map((r) => ['in', r, ['get', 'routesCsv']]);
        opacityExpr = ['case', ['any', ...routeChecks], 1.0, dimOpacity] as unknown as maplibregl.ExpressionSpecification;
      }
    }
    map.setPaintProperty('trakarta-station-dots', 'circle-opacity', opacityExpr);
    map.setPaintProperty('trakarta-station-dots', 'circle-stroke-opacity', opacityExpr);
    map.setPaintProperty('trakarta-station-shapes', 'icon-opacity', opacityExpr);
    map.setPaintProperty('trakarta-station-labels', 'text-opacity', opacityExpr);
    map.setPaintProperty('trakarta-station-transit-t', 'text-opacity', opacityExpr);
  };

  const notifyView = () => {
    const z = map.getZoom();
    const isDeep = z >= 15.6;
    if (isDeep !== lastDeepFilterState) {
      lastDeepFilterState = isDeep;
      applyStationLayerFilters(isDeep);
    }
    options.onViewportChange(z, isKpbInView());
  };
  map.on('moveend', notifyView);
  map.on('zoom', notifyView);
  notifyView();

  let lastZoomInteractMs = 0;
  let followLockActive = false;
  const markZoomInteract = () => {
    lastZoomInteractMs = performance.now();
  };
  map.on('zoomstart', markZoomInteract);
  map.on('zoom', markZoomInteract);
  map.on('wheel', markZoomInteract);
  map.getContainer().addEventListener(
    'click',
    (e) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('.maplibregl-ctrl-zoom-in, .maplibregl-ctrl-zoom-out')) {
        markZoomInteract();
      }
    },
    true,
  );
  map.getContainer().addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length >= 2) markZoomInteract();
    },
    { passive: true, capture: true },
  );

  return {
    map,
    railLayer,
    setRouteFilter(filter) {
      activeRouteFilter = filter;
      railLayer.setRouteFilter(filter);
      applyStationLayerFilters(map.getZoom() >= 15.6);
    },
    setJourneyDimMode(active) {
      if (journeyDimMode === active) return;
      journeyDimMode = active;
      railLayer.setJourneyDimMode(active);
      applyStationLayerFilters(map.getZoom() >= 15.6);
    },
    setSelectedStation(stationId: string | null) {
      const selId = stationId ?? '';
      map.setPaintProperty('trakarta-station-dots', 'circle-color', [
        'case',
        ['==', ['get', 'id'], selId],
        ['get', 'strokeColor'],
        '#ffffff',
      ]);
      map.setPaintProperty('trakarta-station-dots', 'circle-stroke-color', [
        'case',
        ['==', ['get', 'id'], selId],
        '#ffffff',
        ['get', 'strokeColor'],
      ]);
      map.setPaintProperty('trakarta-station-dots', 'circle-stroke-width', [
        'case',
        ['==', ['get', 'id'], selId],
        2.6,
        ['case', ['get', 'isTransit'], 2.2, 1.8],
      ]);
      map.setLayoutProperty('trakarta-station-shapes', 'icon-image', [
        'case',
        ['==', ['get', 'id'], selId],
        ['get', 'shapeIconSel'],
        ['get', 'shapeIcon'],
      ]);
      map.setPaintProperty('trakarta-station-transit-t', 'text-color', [
        'case',
        ['==', ['get', 'id'], selId],
        '#ffffff',
        ['get', 'transitTextColor'],
      ]);
    },
    setSelectedPedestrianTransfer(transferId: string | null, stationId: string | null, locale: Locale) {
      const src = map.getSource('trakarta-pedestrian-transfers') as maplibregl.GeoJSONSource | undefined;
      src?.setData(pedestrianTransfersToGeoJson(transferId, stationId, locale));
    },
    setStationOverlays(alerts: ServiceAlert[], crowd: CrowdSnapshot) {
      const crowdFeatures: GeoJSON.Feature<GeoJSON.Point>[] = [];
      for (const st of options.stations.stations) {
        const entry = crowd.items[`station:${st.id}`];
        if (entry && entry.confidence === 'SUFFICIENT' && entry.level) {
          const meta = getCrowdMeta(entry.level);
          if (meta) {
            crowdFeatures.push({
              type: 'Feature',
              geometry: { type: 'Point', coordinates: [st.lon, st.lat] },
              properties: { id: st.id, color: meta.color, count: entry.count },
            });
          }
        }
      }
      const crowdSrc = map.getSource('trakarta-station-crowd') as maplibregl.GeoJSONSource | undefined;
      crowdSrc?.setData({ type: 'FeatureCollection', features: crowdFeatures });

      const alertMap = new Map<string, 'DISRUPTION' | 'DELAY'>();
      for (const a of alerts) {
        if (a.status !== 'ACTIVE' || (a.severity !== 'DISRUPTION' && a.severity !== 'DELAY')) continue;
        for (const stId of a.affectedStations) {
          if (alertMap.get(stId) !== 'DISRUPTION') {
            alertMap.set(stId, a.severity);
          }
        }
      }
      const alertFeatures: GeoJSON.Feature<GeoJSON.Point>[] = [];
      for (const st of options.stations.stations) {
        const sev = alertMap.get(st.id);
        if (!sev) continue;
        alertFeatures.push({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [st.lon, st.lat] },
          properties: { id: st.id, severity: sev },
        });
      }
      const alertSrc = map.getSource('trakarta-station-alerts') as maplibregl.GeoJSONSource | undefined;
      alertSrc?.setData({ type: 'FeatureCollection', features: alertFeatures });
    },
    flyToStation(lon, lat, zoom = 17.35, hasCallout = true) {
      map.flyTo({
        center: [lon, lat],
        zoom,
        padding: computeAvailablePadding(hasCallout),
        duration: options.reducedMotion ? 0 : 600,
        essential: true,
      });
    },
    fitBoundsInViewport(bounds, hasCallout = false) {
      const base = computeAvailablePadding(hasCallout);
      const isMobile = window.innerWidth <= 768;
      map.fitBounds(bounds, {
        padding: {
          top: (base.top ?? 0) + (isMobile ? 52 : 24),
          bottom: (base.bottom ?? 0) + 24,
          left: (base.left ?? 0) + 24,
          right: (base.right ?? 0) + 24,
        },
        maxZoom: 13.4,
        duration: options.reducedMotion ? 0 : 650,
        essential: true,
      });
    },
    centerOnPoint(lon, lat, hasCallout = true, force = false) {
      // Never interrupt an active flyTo, pinch-zoom, wheel zoom, or +/- button zoom animation!
      if (map.isMoving() || map.isZooming() || map.isRotating()) return;
      if (!force && performance.now() - lastZoomInteractMs < 360) return;
      map.jumpTo({
        center: [lon, lat],
        padding: computeAvailablePadding(hasCallout),
      });
    },
    setFollowLock(active: boolean) {
      if (followLockActive === active) return;
      followLockActive = active;
      // Must disable before re-enabling in MapLibre GL so `{ around: 'center' }` actually takes effect!
      map.scrollZoom.disable();
      map.touchZoomRotate.disable();
      if (active) {
        map.setPadding(computeAvailablePadding(true));
        map.scrollZoom.enable({ around: 'center' });
        map.touchZoomRotate.enable({ around: 'center' });
        map.doubleClickZoom.enable();
      } else {
        map.scrollZoom.enable();
        map.touchZoomRotate.enable();
        map.doubleClickZoom.enable();
      }
    },
    isKpbInView,
  };
}
