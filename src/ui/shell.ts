import {
  DEFAULT_ENABLED_ROUTES,
  getRouteMode,
  ROUTE_COLORS,
  ROUTE_ORDER,
  TRANSIT_MODES,
  type ActiveTrainMeta,
  type BoardLane,
  type Locale,
  type RouteId,
  type SimulationFrame,
  type StationBoard,
  type StationInfo,
  type TransitMode,
} from '../data/types.js';
import { pickStationFact } from '../data/station-facts.js';
import { createTrainMotionGlyph } from './train-motion-icon.js';
import {
  getPedestrianTransfersForStation,
  type PedestrianTransferPath,
  type WalkStepIcon,
} from '../data/pedestrian-transfers.js';
import { formatClock, t } from '../lib/i18n.js';
import type { SavedJourneyPreset } from '../schedule/journey-planner.js';
import type { LaneRailModel, RailTrainMotionPhase, RouteVerticalModel, StationLaneIllustration } from '../schedule/rail-model.js';
import { JourneyUiController, PRESET_ICON_SVGS } from './journey-ui.js';
import type { JourneyOption, StationDeparture, TrainTimelineStop } from '../schedule/transit-queries.js';
import { createSquircleIcon, createTransitIcon } from './icons.js';
import { COMMUNITY_LINKS } from './welcome-modal.js';
import {
  formatRelativeTime,
  getActiveAlertsForRoute,
  getActiveAlertsForStation,
  getCrowdForTarget,
  getCrowdMeta,
  loadCachedAlerts,
  loadCachedCrowd,
  type CrowdSnapshot,
  type CrowdTargetType,
  type ServiceAlert,
} from '../data/live-feed.js';
import { NotificationCenter } from './notifications.js';
import { renderCrowdBadge, renderCrowdPrompt } from './crowd-widget.js';

const MODE_LOGO_SVGS: Record<TransitMode, string> = {
  // KAI Commuter Line: red sweeping C with golden-yellow inner tip wedge
  KRL: `<svg class="mode-logo-svg" width="18" height="16" viewBox="0 0 28 24" fill="none" aria-hidden="true"><path d="M23.5 3.4C14.2 2.4 5.2 7.2 3.1 14.3c-1.8 6 2.8 8.6 10.2 8.4 3.4-.1 6.7-.8 9.2-2l1.6-4.7c-2.8 1.2-6 1.9-9.1 1.8-4.5-.1-7.2-1.8-6-5.6 1.2-3.7 5.5-5.8 10.6-5.9l3.9-2.9z" fill="#E31E24"/><path d="M18.6 7.9L24.8 3.3l-1.5 5.4c-1.5-.5-3.1-.8-4.7-.8z" fill="#FDB913"/></svg>`,
  // MRT Jakarta: italicized blue M + green J emblem
  MRT: `<svg class="mode-logo-svg" width="20" height="16" viewBox="0 0 36 24" fill="none" aria-hidden="true"><path d="M3.2 21.5L7.1 7.2C8.1 3.5 11.1 2 14.3 2c3.2 0 5.1 2 4.3 5.2l-2.8 10.1c-.2.9.3 1.4 1.1 1.4.8 0 1.4-.5 1.7-1.4l2.9-10.1C22.5 3.5 25.5 2 28.7 2c3.2 0 5.1 2 4.2 5.2l-2 7.2h-4.7l1.8-6.4c.2-.9-.3-1.4-1.1-1.4-.8 0-1.4.5-1.7 1.4l-2.9 10.1C21.3 21.8 18.3 23.3 15.1 23.3c-3.2 0-5.1-2-4.3-5.2l2.8-10.1c.2-.9-.3-1.4-1.1-1.4-.8 0-1.4.5-1.7 1.4L7.8 21.5H3.2z" fill="#0B63CE"/><path d="M24.2 15.9h4.7l-.5 1.8c-.2.9.3 1.4 1.1 1.4.8 0 1.4-.5 1.7-1.4L34.7 2.5h4.7l-3.8 13.8c-1.1 4-4.1 6-7.6 6-3.7 0-5.7-2.4-4.7-6.1l.9-.3z" transform="translate(-5.2 0)" fill="#48B42D"/></svg>`,
  // LRT: sweeping red infinity ribbon emblem
  LRT: `<svg class="mode-logo-svg" width="21" height="15" viewBox="0 0 36 22" fill="none" aria-hidden="true"><path d="M10.2 16.8c-3.5 0-6.2-2.2-6.2-5.4 0-3.7 3-6.5 6.8-6.5 3.5 0 5.9 2.3 8.5 6.1 2.2 3.2 4.5 5.4 7.7 5.4 2.4 0 4.2-1.4 4.2-3.8 0-2.6-2.1-5.2-5.5-5.2-2 0-3.8.8-5.3 2.1l-1.4-2.1c1.9-2 4.4-3.3 7.5-3.3 4.8 0 8.5 3.5 8.5 8.5 0 4.4-3.1 7.2-7.4 7.2-4.4 0-7.5-2.7-10.4-7.1-2.1-3.1-3.9-4.9-6.6-4.9-2.2 0-3.9 1.5-3.9 3.6 0 1.8 1.4 3.1 3.3 3.1 1.5 0 2.7-.6 3.7-1.7l1.6 2.1c-1.4 1.2-3.2 1.9-5.1 1.9z" fill="#E11D0C"/></svg>`,
};
const MODE_CHEVRON_SVG = `<svg class="mode-chevron-svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>`;
const MODE_RESET_SVG = `<svg class="mode-reset-svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><polyline points="3 3 3 8 8 8"/></svg>`;

const MODE_MAJOR_STATION_IDS: Record<TransitMode, readonly string[]> = {
  KRL: ['MRI', 'THB', 'DU', 'JAKK', 'CTA', 'JNG', 'KPB', 'BST'],
  MRT: ['MRT_DKA', 'MRT_BHI', 'MRT_BLM', 'MRT_LBB'],
  LRT: ['LRT_DKA', 'LRT_CWG', 'LRT_CKK', 'LRT_HLM', 'LRJ_VLD', 'LRJ_MRI'],
};

const WALK_SVG = `<svg class="walk-svg-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="13" cy="4" r="1.8"/><path d="M13 8l-2.5 5 3.5 3v5"/><path d="M10.5 13L8 21"/><path d="M10 9.5l3-1.5 3 2.5"/></svg>`;
const WALK_SVG_LG = `<svg class="walk-svg-icon" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="13" cy="4" r="1.8"/><path d="M13 8l-2.5 5 3.5 3v5"/><path d="M10.5 13L8 21"/><path d="M10 9.5l3-1.5 3 2.5"/></svg>`;
const SWAP_SVG = `<svg class="walk-svg-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 16l-4-4 4-4"/><path d="M3 12h18"/><path d="M17 8l4 4-4 4"/></svg>`;
const WALK_STEP_SVGS: Record<WalkStepIcon, string> = {
  exit: `<svg class="walk-svg-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>`,
  escalator: `<svg class="walk-svg-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 18h4l8-10h4"/><path d="M15 4l3 0 0 3"/><line x1="12" y1="10" x2="18" y2="4"/></svg>`,
  straight: `<svg class="walk-svg-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="6 11 12 5 18 11"/></svg>`,
  turn: `<svg class="walk-svg-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 10 20 15 15 20"/><path d="M4 4v7a4 4 0 0 0 4 4h12"/></svg>`,
  arrive: `<svg class="walk-svg-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="3" width="14" height="14" rx="3"/><line x1="5" y1="10" x2="19" y2="10"/><circle cx="9" cy="14" r="1"/><circle cx="15" cy="14" r="1"/><line x1="8" y1="21" x2="10" y2="17"/><line x1="16" y1="21" x2="14" y2="17"/></svg>`,
};

const TRANSIT_STATION_IDS = new Set([
  'MRI', 'THB', 'DU', 'JAKK', 'KPB', 'JNG',
  'MRT_DKA',
  'LRT_DKA', 'LRT_CWG', 'LRT_CKK', 'LRJ_MRI',
]);

export type SidebarTab = 'overview' | 'journey' | 'sources';

export interface ShellCallbacks {
  onLocaleChange: (locale: Locale) => void;
  onToggleRouteEnabled: (routeId: RouteId) => void;
  onSetModeAllRoutes: (mode: TransitMode, enabled: boolean) => void;
  onResetFilters: () => void;
  onRouteFilterChange: (filter: RouteId | 'ALL') => void;
  onToggleSimMode: (enabled: boolean) => void;
  onPlayPause: () => void;
  onSyncNow: () => void;
  onSpeedChange: (speed: number) => void;
  onScrub: (seconds: number) => void;
  onSelectStation: (station: StationInfo, fromSearch?: boolean) => void;
  onSelectTrain: (train: ActiveTrainMeta) => void;
  onSelectDepartureTrip: (tripId: string, routeId: RouteId) => void;
  onCycleLane: (boardCode: string, delta: -1 | 1) => void;
  onSelectBoardLaneById: (boardCode: string, laneId: string) => void;
  onToggleFollow: (tripId: string) => void;
  onPlanJourney: (originId: string, destId: string) => JourneyOption[];
  onShowJourneyLeg: (tripId: string, fromId: string) => void;
  onSelectPedestrianTransfer: (transferId: string) => void;
  onClearSelection: () => void;
  onOpenWelcome: () => void;
  onOpenQris: () => void;
  onCrowdUpdated?: (snapshot: CrowdSnapshot) => void;
  onQuickTravelFromStation?: (stationId: string, role: 'origin' | 'dest') => void;
  getSavedPresets?: () => SavedJourneyPreset[];
  onSelectSavedPreset?: (preset: SavedJourneyPreset) => void;
}

export interface DataCounts {
  corridors: number;
  stations: number;
  boards: number;
  trips: number;
}

type RecentHistoryItem =
  | { kind: 'station'; key: string; stationId: string; title: string; sub: string; color: string }
  | { kind: 'train'; key: string; tripId: string; routeId: RouteId; title: string; sub: string; color: string }
  | { kind: 'route'; key: string; routeId: RouteId; title: string; sub: string; color: string }
  | { kind: 'lane'; key: string; boardCode: string; laneId: string; routeId: RouteId; title: string; sub: string; color: string };

const RECENT_STORAGE_KEY = 'trakarta-v2-recent-history';
const MAX_RECENT_HISTORY = 3;

function formatLaneDirection(raw: string, locale: Locale): string {
  const cleaned = raw
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/^[→:\s]+/, '')
    .replace(/\b(?:counter-?clockwise|clockwise|eastbound|westbound|northbound|southbound|departure|arrival\s+from|towards?|arah|side)\b/gi, ' ')
    .replace(/\s*\/\s*/g, ' / ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  return `${locale === 'id' ? 'Arah' : 'To'}: ${cleaned}`;
}

export class TrakartaShell {
  private locale: Locale;
  private activeTab: SidebarTab = 'overview';
  private enabledRoutes: RouteId[] = [...DEFAULT_ENABLED_ROUTES];
  private openModePopover: 'KRL' | 'LRT' | null = null;
  private modePopoverEl: HTMLDivElement;
  private routeFilter: RouteId | 'ALL' = 'ALL';
  private latestRouteCounts: Partial<Record<RouteId, number>> = {};
  private simMode = false;
  private isPlaying = true;
  private speed = 1;
  private isWeekend = false;
  private stations: StationInfo[];
  private dataCounts: DataCounts;
  private callbacks: ShellCallbacks;

  private journeyOrigin = 'BOO';
  private journeyDest = 'THB';
  private journeyUi: JourneyUiController | null = null;

  private routePillsEl: HTMLElement;
  private sidebarEl: HTMLElement;
  private calloutEl: HTMLElement;
  private kpbPillEl: HTMLElement;
  private schematicPillEl: HTMLElement;

  // Direct references for zero-thrash per-tick updates
  private clockTextEl: HTMLElement | null = null;
  private mobileClockTextEl: HTMLElement | null = null;
  private playBtnEl: HTMLButtonElement | null = null;
  private timeSliderEl: HTMLInputElement | null = null;
  private routeCountEls = new Map<RouteId, HTMLElement>();
  private searchInputEl: HTMLInputElement | null = null;
  private searchDropdownEl: HTMLElement | null = null;
  private headerHostEl: HTMLElement | null = null;
  private stationListEl: HTMLElement | null = null;
  private journeyResultsEl: HTMLElement | null = null;
  private latestTrains: ActiveTrainMeta[] = [];
  private sheetExpanded = false;
  private stationCalloutTab: 'lanes' | 'departures' = 'lanes';
  private routeVerticalDirFilter: 'ALL' | 'DOWN' | 'UP' = 'ALL';
  private stationOpenCounts = new Map<string, number>();
  private recentHistory: RecentHistoryItem[] = [];
  private sheetDragCleanup: (() => void) | null = null;
  private calloutExpanded = false;
  private calloutDragCleanup: (() => void) | null = null;
  private alerts: ServiceAlert[] = [];
  private crowdSnapshot: CrowdSnapshot = loadCachedCrowd();
  private notifCenter: NotificationCenter;

  constructor(options: {
    locale: Locale;
    stations: StationInfo[];
    dataCounts: DataCounts;
    isWeekend: boolean;
    callbacks: ShellCallbacks;
  }) {
    this.locale = options.locale;
    this.stations = options.stations;
    this.dataCounts = options.dataCounts;
    this.isWeekend = options.isWeekend;
    this.callbacks = options.callbacks;

    this.routePillsEl = document.getElementById('route-pills')!;
    this.sidebarEl = document.getElementById('sidebar')!;
    this.calloutEl = document.getElementById('callout')!;
    this.kpbPillEl = document.getElementById('kpb-pill')!;
    this.schematicPillEl = document.getElementById('schematic-pill')!;
    this.recentHistory = this.loadRecentHistory();
    this.alerts = loadCachedAlerts();
    this.notifCenter = new NotificationCenter(this.locale, {
      onFocusStation: (stationId) => {
        const st = this.stations.find((s) => s.id === stationId);
        if (st) this.callbacks.onSelectStation(st, true);
      },
      onFocusRoute: (routeId) => {
        this.callbacks.onRouteFilterChange(routeId);
      },
    });
    this.notifCenter.setAlerts(this.alerts);
    document.body.append(this.notifCenter.getPopoverElement());

    this.modePopoverEl = document.createElement('div');
    this.modePopoverEl.className = 'mode-route-popover hidden';
    this.modePopoverEl.setAttribute('role', 'dialog');
    this.modePopoverEl.addEventListener('click', (e) => e.stopPropagation());
    document.body.append(this.modePopoverEl);

    document.addEventListener('click', (e) => {
      if (!this.openModePopover) return;
      const target = e.target as Node | null;
      if (target && (this.modePopoverEl.contains(target) || this.routePillsEl.contains(target))) return;
      this.closeModePopover();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.openModePopover) this.closeModePopover();
    });
    window.addEventListener('resize', () => {
      if (this.openModePopover) this.positionModePopover(this.openModePopover);
    });

    this.renderStaticChrome();
    window.addEventListener('resize', () => this.syncHeaderPlacement());

    // Collapse expanded mobile bottom sheet when tapping anywhere on the map or top UI elements,
    // EXCEPT when tapping inside an open modal (e.g. Station Picker / Wizard) or while previewing a planned route!
    document.addEventListener('pointerdown', (e) => {
      if (window.innerWidth > 768 || !this.sheetExpanded) return;
      const target = e.target as HTMLElement | null;
      if (!target || this.sidebarEl.contains(target)) return;
      if (target.closest('.welcome-backdrop, .jp-picker-backdrop')) return;
      if (this.activeTab === 'journey' && this.journeyUi?.isRoutePreviewActive()) return;
      this.setSheetExpanded(false);
    });
  }

  private loadRecentHistory(): RecentHistoryItem[] {
    try {
      const raw = localStorage.getItem(RECENT_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.slice(0, MAX_RECENT_HISTORY) : [];
    } catch {
      return [];
    }
  }

  private recordRecentHistory(item: RecentHistoryItem): void {
    const next = [item, ...this.recentHistory.filter((x) => x.key !== item.key)].slice(0, MAX_RECENT_HISTORY);
    this.recentHistory = next;
    try {
      localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
    } catch {}
  }

  public setSheetExpanded(expanded: boolean): void {
    this.sheetExpanded = expanded;
    this.sidebarEl.classList.toggle('is-expanded', expanded);
  }

  private syncHeaderPlacement(): void {
    const header = this.headerHostEl;
    if (!header) return;
    const isMobile = window.innerWidth <= 768;
    const appEl = document.getElementById('app');
    const notifBtn = this.notifCenter.getTriggerElement();
    if (isMobile && appEl) {
      if (header.parentElement !== appEl) {
        header.classList.add('is-mobile-top');
        appEl.appendChild(header);
      }
      if (notifBtn.parentElement !== header) {
        header.appendChild(notifBtn);
      }
    } else {
      if (header.parentElement !== this.sidebarEl) {
        header.classList.remove('is-mobile-top');
        const handle = this.sidebarEl.querySelector('.sheet-handle-btn');
        if (handle && handle.nextSibling) {
          this.sidebarEl.insertBefore(header, handle.nextSibling);
        } else {
          this.sidebarEl.prepend(header);
        }
      }
      if (appEl && notifBtn.parentElement !== appEl) {
        appEl.appendChild(notifBtn);
      }
    }
  }

  public setLocale(locale: Locale): void {
    this.locale = locale;
    document.documentElement.lang = locale;
    this.notifCenter.setLocale(locale);
    this.renderStaticChrome();
  }

  public setAlerts(alerts: ServiceAlert[]): void {
    this.alerts = alerts;
    this.notifCenter.setAlerts(alerts);
  }

  public closeNotificationsIfOpen(): boolean {
    if (this.notifCenter.getPopoverElement().classList.contains('hidden')) return false;
    this.notifCenter.close();
    return true;
  }

  public collapseSheetIfExpanded(): boolean {
    if (!this.sheetExpanded) return false;
    this.setSheetExpanded(false);
    return true;
  }

  public setCrowdSnapshot(snapshot: CrowdSnapshot): void {
    this.crowdSnapshot = snapshot;
  }

  private makeAlertWarningBanner(alerts: ServiceAlert[]): HTMLElement | null {
    if (alerts.length === 0) return null;
    const topAlert = alerts[0];
    const isId = this.locale === 'id';
    const banner = document.createElement('div');
    banner.className = `callout-alert-banner is-${topAlert.severity.toLowerCase()}`;

    const head = document.createElement('div');
    head.className = 'callout-alert-head';
    const badge = document.createElement('span');
    badge.className = 'callout-alert-badge';
    badge.textContent =
      topAlert.severity === 'DISRUPTION'
        ? (isId ? '⚠ GANGGUAN DILAPORKAN' : '⚠ DISRUPTION REPORTED')
        : (isId ? '⚠ INFO KETERLAMBATAN' : '⚠ DELAY / REROUTE');
    const meta = document.createElement('span');
    meta.className = 'callout-alert-meta';
    meta.textContent = `${topAlert.sourceName} · ${formatRelativeTime(topAlert.publishedAt, this.locale)}`;
    head.append(badge, meta);

    const title = document.createElement('div');
    title.className = 'callout-alert-title';
    title.textContent = topAlert.title;

    const foot = document.createElement('div');
    foot.className = 'callout-alert-foot';
    const note = document.createElement('span');
    note.textContent = isId
      ? 'Simulasi jadwal mungkin berbeda dari kondisi lapangan.'
      : 'Schedule simulation may differ from live conditions.';
    const link = document.createElement('a');
    link.href = topAlert.sourceUrl;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = isId ? 'Sumber ↗' : 'Source ↗';
    foot.append(note, link);

    banner.append(head, title, foot);
    return banner;
  }

  private getOrBuildCrowdPrompt(
    targetType: CrowdTargetType,
    targetId: string,
    prevPrompt: HTMLElement | null,
    sameTarget: boolean
  ): HTMLElement | null {
    if (sameTarget && prevPrompt) return prevPrompt;
    return renderCrowdPrompt({
      targetType,
      targetId,
      locale: this.locale,
      onSnapshotUpdated: (snapshot) => {
        this.crowdSnapshot = snapshot;
        this.callbacks.onCrowdUpdated?.(snapshot);
      },
    });
  }

  public setSimMode(enabled: boolean): void {
    if (this.simMode === enabled) return;
    this.simMode = enabled;
    this.renderStaticChrome();
  }

  public setJourneyUi(ui: JourneyUiController): void {
    this.journeyUi = ui;
    if (this.activeTab === 'journey') {
      this.renderStaticChrome();
    }
  }

  public openJourneyTab(): void {
    this.activeTab = 'journey';
    this.hideCallout();
    this.renderStaticChrome();
    this.setSheetExpanded(true);
  }

  public setPlaying(playing: boolean): void {
    this.isPlaying = playing;
    if (this.playBtnEl) {
      this.playBtnEl.textContent = playing ? t(this.locale).pause : t(this.locale).play;
    }
  }

  public setEnabledRoutes(routes: readonly RouteId[]): void {
    this.enabledRoutes = [...routes];
    this.renderModePills();
    if (this.openModePopover) {
      this.renderModePopoverContent(this.openModePopover);
    }
    if (this.activeTab === 'overview') {
      this.renderStaticChrome();
    }
  }

  public closeModePopover(): void {
    if (!this.openModePopover) return;
    this.openModePopover = null;
    this.modePopoverEl.classList.add('hidden');
    this.renderModePills();
  }

  public setRouteFilter(filter: RouteId | 'ALL'): void {
    this.routeFilter = filter;
    this.syncRouteFilterUI();
  }

  public setActiveTab(tab: SidebarTab): void {
    const isMobile = window.innerWidth <= 768;
    if (this.activeTab === tab) {
      if (isMobile) this.setSheetExpanded(true);
      return;
    }
    this.activeTab = tab;
    this.renderStaticChrome();
    if (isMobile) this.setSheetExpanded(true);
  }

  public updateDisclaimers(kpbInView: boolean): void {
    const str = t(this.locale);
    this.schematicPillEl.textContent = str.schematicBadge;
    this.kpbPillEl.textContent = str.kpbExceptionBadge;
    this.kpbPillEl.classList.toggle('hidden', !kpbInView);
  }

  public updateFrame(frame: SimulationFrame): void {
    this.latestTrains = frame.trains;
    const clockStr = `${formatClock(frame.serviceSeconds)} WIB`;
    if (this.clockTextEl) {
      this.clockTextEl.textContent = clockStr;
    }
    if (this.mobileClockTextEl) {
      this.mobileClockTextEl.textContent = clockStr;
    }
    const mins = Math.floor(frame.serviceSeconds / 60);
    if (this.timeSliderEl && Number(this.timeSliderEl.value) !== mins) {
      this.timeSliderEl.value = String(mins);
    }
    for (const r of ROUTE_ORDER) {
      this.latestRouteCounts[r] = frame.routeCounts[r] ?? 0;
      const el = this.routeCountEls.get(r);
      if (el) el.textContent = String(frame.routeCounts[r] ?? 0);
    }
  }

  public showTrainCallout(
    train: ActiveTrainMeta,
    timeline: TrainTimelineStop[],
    isFollowing: boolean,
  ): void {
    const str = t(this.locale);
    const color = ROUTE_COLORS[train.routeId];
    const sameTrain = this.calloutEl.dataset.trainId === train.tripId;
    const prevPrompt = sameTrain ? this.calloutEl.querySelector<HTMLElement>('.crowd-prompt-box') : null;
    delete this.calloutEl.dataset.stationId;
    delete this.calloutEl.dataset.routeId;
    delete this.calloutEl.dataset.laneKey;
    this.calloutEl.dataset.trainId = train.tripId;
    const isNonKrl =
      train.routeId === 'MRT_NS' ||
      train.routeId === 'LRT_CB' ||
      train.routeId === 'LRT_BK' ||
      train.routeId === 'LRT_JKT';
    const trainDisplayTitle = isNonKrl
      ? `${train.trainNumber} · ${train.headsign}`
      : `KA ${train.trainNumber} · ${train.headsign}`;
    this.recordRecentHistory({
      kind: 'train',
      key: `tr:${train.tripId}`,
      tripId: train.tripId,
      routeId: train.routeId,
      title: isNonKrl ? `${train.trainNumber} → ${train.headsign}` : `KA ${train.trainNumber} → ${train.headsign}`,
      sub: str.routes[train.routeId],
      color,
    });
    this.calloutEl.style.setProperty('--accent', color);
    this.calloutEl.classList.remove('hidden');
    document.body.classList.add('has-selection');

    const prevScrollTop = sameTrain ? this.calloutEl.scrollTop : 0;
    const prevTimelineScrollTop = sameTrain
      ? (this.calloutEl.querySelector<HTMLElement>('.timeline-list')?.scrollTop ?? 0)
      : -1;
    const status =
      train.motionState === 'AT_STATION'
        ? train.isTurnaroundDwell
          ? `${str.atStation}: ${train.fromStationName} · ${str.departing} ${formatClock(train.nextArrivalSec).slice(0, 5)}`
          : `${str.atStation}: ${train.fromStationName}`
        : `${str.movingTo} ${train.toStationName} (${formatClock(train.nextArrivalSec).slice(0, 5)})`;

    this.calloutEl.innerHTML = '';
    this.calloutEl.append(this.makeCalloutDragHandle());
    const headerRow = document.createElement('div');
    headerRow.className = 'callout-header';

    const headerMain = document.createElement('div');
    headerMain.className = 'callout-header-main';
    const headerText = document.createElement('div');
    headerText.className = 'callout-header-text';
    const title = document.createElement('div');
    title.className = 'callout-title';
    title.textContent = trainDisplayTitle;
    const metaLine = document.createElement('div');
    metaLine.className = 'callout-meta-line';
    metaLine.textContent = `${str.routes[train.routeId]} · ${str.simBadge}`;
    headerText.append(title, metaLine);
    headerMain.append(createSquircleIcon('train', color, 'lg'), headerText);

    const closeBtn = this.makeCloseButton(str.close);
    headerRow.append(headerMain, closeBtn);

    const statusRow = document.createElement('div');
    statusRow.className = 'callout-action-row';
    const sub = document.createElement('div');
    sub.className = 'callout-sub';
    sub.textContent = status;

    const followBtn = document.createElement('button');
    followBtn.type = 'button';
    followBtn.className = `follow-btn${isFollowing ? ' is-active' : ''}`;
    followBtn.setAttribute('aria-pressed', isFollowing ? 'true' : 'false');
    followBtn.textContent = isFollowing ? str.followingTrain : str.followTrain;
    followBtn.addEventListener('click', () => this.callbacks.onToggleFollow(train.tripId));
    statusRow.append(sub, followBtn);

    this.calloutEl.append(headerRow, statusRow);

    const trainCrowd = renderCrowdBadge(
      getCrowdForTarget(this.crowdSnapshot, 'train', train.tripId),
      this.locale
    );
    if (trainCrowd) {
      const wrap = document.createElement('div');
      wrap.className = 'callout-crowd-row';
      wrap.append(trainCrowd);
      this.calloutEl.append(wrap);
    }

    const trainAlertBanner = this.makeAlertWarningBanner(
      getActiveAlertsForRoute(this.alerts, train.routeId)
    );
    if (trainAlertBanner) this.calloutEl.append(trainAlertBanner);

    if (timeline.length > 0) {
      const tlHead = document.createElement('div');
      tlHead.className = 'callout-section-head';
      tlHead.textContent = str.stopTimeline;

      const list = document.createElement('div');
      list.className = 'timeline-list';
      let currentEl: HTMLElement | null = null;
      for (const stop of timeline) {
        const row = document.createElement('div');
        row.className = `timeline-row is-${stop.status.toLowerCase()}`;
        const dot = document.createElement('span');
        const isTransit = TRANSIT_STATION_IDS.has(stop.stationId);
        dot.className = `timeline-dot${isTransit ? ' is-transit' : ''}`;
        if (isTransit) dot.textContent = 'T';
        const nm = document.createElement('span');
        nm.className = 'timeline-name';
        nm.textContent = stop.stationName;
        const tm = document.createElement('span');
        tm.className = 'timeline-time';
        tm.textContent = formatClock(stop.departureSec).slice(0, 5);
        row.append(dot, nm, tm);
        list.append(row);
        if (stop.status === 'CURRENT') currentEl = row;
      }
      this.calloutEl.append(tlHead, list);
      if (prevTimelineScrollTop >= 0) {
        list.scrollTop = prevTimelineScrollTop;
      } else if (currentEl) {
        requestAnimationFrame(() => {
          list.scrollTop = Math.max(0, currentEl!.offsetTop - 48);
        });
      }
    }
    const trainPrompt = this.getOrBuildCrowdPrompt('train', train.tripId, prevPrompt, sameTrain);
    if (trainPrompt) this.calloutEl.append(trainPrompt);
    this.calloutEl.append(this.makeDonateFooter());
    if (sameTrain && prevScrollTop > 0) {
      this.calloutEl.scrollTop = prevScrollTop;
    }
  }

  public showPedestrianTransferCallout(
    path: PedestrianTransferPath,
    reversed: boolean,
    onToggleDirection: () => void,
  ): void {
    const str = t(this.locale);
    const isId = this.locale === 'id';
    delete this.calloutEl.dataset.trainId;
    delete this.calloutEl.dataset.stationId;
    delete this.calloutEl.dataset.routeId;
    delete this.calloutEl.dataset.laneKey;
    this.calloutEl.dataset.walkId = path.id;
    this.calloutEl.style.setProperty('--accent', '#0f766e');
    this.calloutEl.classList.remove('hidden');
    document.body.classList.add('has-selection');

    const fromName = reversed
      ? (isId ? path.toLabelId : path.toLabelEn)
      : (isId ? path.fromLabelId : path.fromLabelEn);
    const toName = reversed
      ? (isId ? path.fromLabelId : path.fromLabelEn)
      : (isId ? path.toLabelId : path.toLabelEn);
    const steps = reversed ? path.stepsReverse : path.stepsForward;

    this.calloutEl.innerHTML = '';
    this.calloutEl.append(this.makeCalloutDragHandle());

    const headerRow = document.createElement('div');
    headerRow.className = 'callout-header';
    const headerMain = document.createElement('div');
    headerMain.className = 'callout-header-main';

    const iconBox = document.createElement('span');
    iconBox.className = 'walk-squircle-icon';
    iconBox.setAttribute('aria-hidden', 'true');
    iconBox.innerHTML = WALK_SVG_LG;

    const headerText = document.createElement('div');
    headerText.className = 'callout-header-text';
    const title = document.createElement('div');
    title.className = 'callout-title';
    title.textContent = isId ? path.nameId : path.nameEn;

    const tags: string[] = [
      `~${path.distanceM} m`,
      `${path.walkMin} ${str.etaMin}`,
    ];
    if (path.covered) tags.push(isId ? 'Beratap' : 'Covered');
    if (path.accessible) tags.push(isId ? 'Lift/Eskalator' : 'Lift/Escalator');
    const metaLine = document.createElement('div');
    metaLine.className = 'callout-meta-line';
    metaLine.textContent = tags.join(' · ');

    headerText.append(title, metaLine);
    headerMain.append(iconBox, headerText);
    headerRow.append(headerMain, this.makeCloseButton(str.close));

    // Interactive direction bar with reverse toggle
    const dirBar = document.createElement('div');
    dirBar.className = 'walk-direction-bar';
    const dirRoute = document.createElement('div');
    dirRoute.className = 'walk-direction-route';
    dirRoute.textContent = `${fromName} → ${toName}`;
    const swapBtn = document.createElement('button');
    swapBtn.type = 'button';
    swapBtn.className = 'walk-swap-btn';
    swapBtn.innerHTML = SWAP_SVG;
    swapBtn.append(document.createTextNode(isId ? 'Balik Arah' : 'Reverse'));
    swapBtn.addEventListener('click', () => onToggleDirection());
    dirBar.append(dirRoute, swapBtn);

    // Step-by-step transfer guide
    const secHead = document.createElement('div');
    secHead.className = 'callout-section-head';
    secHead.textContent = isId ? 'Panduan Pindah Moda' : 'Transfer Walking Steps';

    const stepsList = document.createElement('ol');
    stepsList.className = 'walk-steps';
    steps.forEach((step, idx) => {
      const li = document.createElement('li');
      li.className = 'walk-step-row';
      const badge = document.createElement('span');
      badge.className = 'walk-step-num';
      badge.textContent = `${idx + 1}`;
      const cue = document.createElement('span');
      cue.className = 'walk-step-icon';
      cue.setAttribute('aria-hidden', 'true');
      cue.innerHTML = WALK_STEP_SVGS[step.icon];
      const txt = document.createElement('span');
      txt.className = 'walk-step-text';
      txt.textContent = isId ? step.id : step.en;
      li.append(badge, cue, txt);
      stepsList.append(li);
    });

    // Quick-jump chips to either connected station
    const jumpRow = document.createElement('div');
    jumpRow.className = 'walk-station-chips';
    const addJump = (stId: string, label: string) => {
      const st = this.stations.find((s) => s.id === stId);
      if (!st) return;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'walk-station-btn';
      b.textContent = `${isId ? 'Stasiun' : 'Open'} ${label} →`;
      b.addEventListener('click', () => this.callbacks.onSelectStation(st, false));
      jumpRow.append(b);
    };
    addJump(reversed ? path.toStationId : path.fromStationId, fromName);
    addJump(reversed ? path.fromStationId : path.toStationId, toName);

    const note = document.createElement('div');
    note.className = 'walk-provenance-note';
    note.textContent = isId
      ? 'Panduan jalan kaki referensi · selalu ikuti rambu penunjuk arah resmi di stasiun.'
      : 'Reference walking guide · always follow official directional signage on site.';

    this.calloutEl.append(headerRow, dirBar, secHead, stepsList, jumpRow, note, this.makeDonateFooter());
  }

  private buildRailDiagramElement(rail: LaneRailModel, accentColor: string, isStriped: boolean): HTMLElement {
    const str = t(this.locale);
    const hasStaggered = rail.trains.some((tr) => tr.staggerRow === 1);
    const railWrap = document.createElement('div');
    railWrap.className = `callout-rail${isStriped ? ' is-striped' : ''}${hasStaggered ? ' has-staggered' : ''}${rail.isOriginMode ? ' is-origin-mode' : ''}`;
    railWrap.style.setProperty('--accent', accentColor);

    const head = document.createElement('div');
    head.className = 'callout-rail-head';
    head.textContent = rail.isOriginMode
      ? (this.locale === 'id' ? 'Keberangkatan dari stasiun ini' : 'Departures from this station')
      : str.approachingTrains;

    const track = document.createElement('div');
    track.className = 'callout-rail-track';

    const line = document.createElement('div');
    line.className = 'callout-rail-line';
    track.append(line);

    rail.nodes.forEach((node, idx) => {
      const isFirst = idx === 0 && !node.isTarget;
      const isLast = idx === rail.nodes.length - 1 && !node.isTarget;
      const stopEl = document.createElement('div');
      stopEl.className = `callout-rail-stop${node.isTarget ? ' is-target' : ''}${isFirst ? ' is-first' : ''}${isLast ? ' is-last' : ''}`;
      stopEl.style.left = `${node.positionPct}%`;
      const dotEl = document.createElement('span');
      const isTransit = TRANSIT_STATION_IDS.has(node.stationId);
      dotEl.className = `callout-rail-dot${isTransit ? ' is-transit' : ''}`;
      if (isTransit) dotEl.textContent = 'T';
      const lblEl = document.createElement('span');
      lblEl.className = 'callout-rail-stop-label';
      lblEl.textContent = node.label;
      stopEl.append(dotEl, lblEl);
      track.append(stopEl);
    });

    for (const tr of rail.trains) {
      const alignRight = !tr.isOutsideWindow && !tr.isDeparting && ((!rail.isOriginMode && tr.atTarget) || tr.positionPct >= 82);
      const alignLeft = !tr.isOutsideWindow && !tr.isDeparting && !alignRight && ((rail.isOriginMode && tr.atTarget) || tr.positionPct <= 18);
      const badge = document.createElement('button');
      badge.type = 'button';
      badge.className =
        `callout-rail-train${tr.staggerRow === 1 ? ' is-staggered' : ''}` +
        `${tr.isOutsideWindow ? ' is-outside' : ''}` +
        `${tr.isDeparting ? ' is-departing' : ''}` +
        `${tr.isStandby ? ' is-standby' : ''}` +
        `${alignRight ? ' is-align-right' : ''}` +
        `${alignLeft ? ' is-align-left' : ''}`;
      if (!tr.isOutsideWindow && !alignRight && !alignLeft) {
        const leftPct = tr.isDeparting
          ? tr.positionPct
          : Math.max(18, Math.min(82, tr.positionPct));
        badge.style.left = `${leftPct}%`;
      }
      if (tr.isDeparting) {
        const fade = Math.max(0, Math.min(1, 1 - Math.max(0, (tr.departProgress - 0.25) / 0.75)));
        badge.style.opacity = String(fade);
      }

      const totalMins = Math.max(1, Math.round(tr.etaSec / 60));
      const etaShort =
        totalMins >= 60
          ? `${Math.floor(totalMins / 60)}${this.locale === 'id' ? 'j' : 'h'} ${totalMins % 60}m`
          : `${totalMins} ${str.etaMin}`;
      const etaStr = tr.isDeparting
        ? str.departing
        : tr.isStandby && tr.isTerminating
          ? (this.locale === 'id' ? 'Balik arah' : 'Turnaround')
          : tr.isStandby
            ? `Standby · ${etaShort}`
            : tr.isOriginating && !tr.atTarget
              ? `${this.locale === 'id' ? 'Siap' : 'Ready'} · ${etaShort}`
              : tr.atTarget
                ? (tr.isOriginating ? (this.locale === 'id' ? 'Berangkat' : 'Boarding') : str.arriving)
                : etaShort;

      const txt = document.createElement('span');
      txt.textContent = etaStr;

      if (tr.isOutsideWindow) {
        // Train is upstream beyond the 4 shown nodes: outlined stroke-only chip with « on the left
        badge.append(createTrainMotionGlyph('OUTSIDE'), txt);
      } else if (tr.isStandby) {
        badge.append(createTrainMotionGlyph('STANDBY'), txt);
      } else {
        badge.append(txt, createTrainMotionGlyph(tr.motionPhase));
      }

      badge.title = `KA ${tr.trainNumber} (${tr.headsign}) · ${formatClock(tr.arrivalSec).slice(0, 5)} WIB`;
      badge.addEventListener('click', (e) => {
        e.stopPropagation();
        this.callbacks.onSelectDepartureTrip(tr.tripId, 'BOGOR');
      });
      track.append(badge);
    }

    railWrap.append(head, track);
    if (rail.empty) {
      const emptyEl = document.createElement('div');
      emptyEl.className = 'callout-rail-empty';
      if (rail.nextService) {
        const resumeTime = formatClock(rail.nextService.serviceResumeSec).slice(0, 5);
        const nextArrTime = formatClock(rail.nextService.nextArrivalSec).slice(0, 5);
        if (this.locale === 'id') {
          const dayTag = rail.nextService.isTomorrow ? ' besok' : '';
          emptyEl.textContent = `Tidak ada kereta beroperasi · Beroperasi kembali ${resumeTime}${dayTag}, tiba berikutnya ${nextArrTime} WIB`;
        } else {
          const dayTag = rail.nextService.isTomorrow ? ' tomorrow' : '';
          emptyEl.textContent = `No operating trains · Service resumes ${resumeTime}${dayTag}, next arrival ${nextArrTime} WIB`;
        }
      } else {
        emptyEl.textContent = str.noTrainsOnLane;
      }
      railWrap.append(emptyEl);
    } else {
      const standbyTr = rail.trains.find((tr) => tr.isStandby);
      if (standbyTr) {
        const hint = document.createElement('div');
        hint.className = 'callout-rail-standby-hint';
        hint.textContent = standbyTr.isTerminating
          ? this.locale === 'id'
            ? 'Perjalanan berakhir di stasiun ini · Penumpang turun sebelum balik arah (estimasi jadwal)'
            : 'Trip ends here · Train empties before turnaround (schedule estimate)'
          : this.locale === 'id'
            ? 'Menunggu jadwal keberangkatan berikutnya · Pembukaan pintu mengikuti petugas (estimasi jadwal)'
            : 'Waiting for next scheduled departure · Door opening follows station staff (schedule estimate)';
        railWrap.append(hint);
      } else if (rail.isOriginMode && rail.nextOriginEtaMin) {
        const hint = document.createElement('div');
        hint.className = 'callout-rail-standby-hint';
        hint.textContent =
          this.locale === 'id'
            ? `Keberangkatan berikutnya est. ${rail.nextOriginEtaMin} mnt lagi · Estimasi jadwal`
            : `Next departure est. ${rail.nextOriginEtaMin} min · Schedule estimate`;
        railWrap.append(hint);
      }
    }
    return railWrap;
  }

  public showStationCallout(
    station: StationInfo,
    departures: StationDeparture[],
    board: StationBoard | null,
    activeRoutes: Record<string, boolean>,
    laneRails: StationLaneIllustration[] = [],
    uncertainRoutes: Set<RouteId> = new Set(),
  ): void {
    const str = t(this.locale);
    const sameStation = this.calloutEl.dataset.stationId === station.id;
    const prevCalloutScroll = sameStation ? this.calloutEl.scrollTop : 0;
    const prevFactBanner = sameStation ? this.calloutEl.querySelector<HTMLElement>('.station-fact-banner') : null;
    const prevCrowdPrompt = sameStation ? this.calloutEl.querySelector<HTMLElement>('.crowd-prompt-box') : null;
    delete this.calloutEl.dataset.trainId;
    delete this.calloutEl.dataset.routeId;
    delete this.calloutEl.dataset.laneKey;
    this.calloutEl.dataset.stationId = station.id;
    const primaryRoute = station.routes[0] || 'BOGOR';
    if (!sameStation) {
      this.recordRecentHistory({
        kind: 'station',
        key: `st:${station.id}`,
        stationId: station.id,
        title: `${station.name} (${station.id})`,
        sub: station.routes.map((r) => str.routes[r]).join(' · '),
        color: ROUTE_COLORS[primaryRoute],
      });
    }
    this.calloutEl.style.setProperty('--accent', ROUTE_COLORS[primaryRoute]);
    this.calloutEl.classList.remove('hidden');
    document.body.classList.add('has-selection');
    if (!sameStation) {
      this.stationCalloutTab = laneRails.length > 0 || (board && board.lanes.length > 0) ? 'lanes' : 'departures';
      const nextCount = (this.stationOpenCounts.get(station.id) || 0) + 1;
      this.stationOpenCounts.set(station.id, nextCount);
    }

    this.calloutEl.innerHTML = '';
    this.calloutEl.append(this.makeCalloutDragHandle());
    const headerRow = document.createElement('div');
    headerRow.className = 'callout-header';

    const headerMain = document.createElement('div');
    headerMain.className = 'callout-header-main';
    const headerText = document.createElement('div');
    headerText.className = 'callout-header-text';
    const title = document.createElement('div');
    title.className = 'callout-title';
    title.textContent = station.name.toUpperCase();
    const metaLine = document.createElement('div');
    metaLine.className = 'callout-meta-line';
    metaLine.textContent = `${station.id} · ${this.locale === 'id' ? 'Jadwal referensi' : 'Reference schedule'}`;
    headerText.append(title, metaLine);
    headerMain.append(createSquircleIcon('station', ROUTE_COLORS[primaryRoute], 'lg'), headerText);

    headerRow.append(headerMain, this.makeCloseButton(str.close));

    const dotsRow = document.createElement('div');
    dotsRow.className = 'callout-route-dots';
    for (const r of station.routes) {
      const isUncertain = uncertainRoutes.has(r);
      const chip = document.createElement('span');
      chip.className = `mini-route-chip${isUncertain ? ' is-uncertain' : ''}`;
      chip.style.setProperty('--chip-accent', ROUTE_COLORS[r]);
      if (isUncertain) {
        chip.title =
          this.locale === 'id'
            ? 'Lintas jarang / tidak pasti pada data jadwal referensi'
            : 'Sparse / uncertain route in reference schedule data';
      }
      const dot = document.createElement('span');
      dot.className = 'route-dot';
      dot.style.background = ROUTE_COLORS[r];
      chip.append(dot, document.createTextNode(str.routes[r]));
      dotsRow.append(chip);
    }

    // Show clickable pedestrian transfer walkway chips when this station connects to another rail mode
    const linkedWalks = getPedestrianTransfersForStation(station.id);
    let walkLinksRow: HTMLElement | null = null;
    if (linkedWalks.length > 0) {
      walkLinksRow = document.createElement('div');
      walkLinksRow.className = 'station-walk-links';
      for (const w of linkedWalks) {
        const isFrom = w.fromStationId === station.id;
        const otherLabel = isFrom
          ? (this.locale === 'id' ? w.toLabelId : w.toLabelEn)
          : (this.locale === 'id' ? w.fromLabelId : w.fromLabelEn);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'station-walk-chip';
        btn.innerHTML = WALK_SVG;
        btn.append(document.createTextNode(`${w.shortLabel} → ${otherLabel} · ${w.walkMin} ${str.etaMin}`));
        btn.addEventListener('click', () => this.callbacks.onSelectPedestrianTransfer(w.id));
        walkLinksRow.append(btn);
      }
    }

    const factCount = this.stationOpenCounts.get(station.id) || 1;
    const factText = pickStationFact(station, this.locale, factCount);
    let factBanner: HTMLElement;
    if (prevFactBanner && prevFactBanner.title === factText) {
      // Preserve live DOM element across 2s refreshes so slow marquee scroll never resets!
      factBanner = prevFactBanner;
    } else {
      factBanner = document.createElement('div');
      factBanner.className = 'station-fact-banner';
      factBanner.title = factText;
      const star = document.createElement('span');
      star.className = 'station-fact-spark';
      star.setAttribute('aria-hidden', 'true');
      star.textContent = '✦';
      const viewport = document.createElement('div');
      viewport.className = 'station-fact-viewport';
      const factSpan = document.createElement('span');
      factSpan.className = 'station-fact-text';
      factSpan.textContent = factText;
      viewport.append(factSpan);
      factBanner.append(star, viewport);

      requestAnimationFrame(() => {
        const overflowPx = factSpan.scrollWidth - viewport.clientWidth;
        if (overflowPx > 4) {
          const durSec = Math.max(10, Math.round(overflowPx / 16) + 6);
          factSpan.style.setProperty('--fact-shift', `-${Math.ceil(overflowPx + 10)}px`);
          factSpan.style.setProperty('--fact-dur', `${durSec}s`);
          factSpan.classList.add('is-scrolling');
        }
      });
    }

    this.calloutEl.append(headerRow, dotsRow);
    if (walkLinksRow) this.calloutEl.append(walkLinksRow);

    // Compact 2-button Quick Travel Strip ("Mulai Perjalanan" -> "Dari sini →" / "→ Ke sini")
    if (this.callbacks.onQuickTravelFromStation) {
      const qtBox = document.createElement('div');
      qtBox.className = 'station-qt-box';

      const qtTitle = document.createElement('div');
      qtTitle.className = 'station-qt-title';
      qtTitle.textContent = this.locale === 'id' ? 'Mulai Perjalanan' : 'Start Journey';

      const qtStrip = document.createElement('div');
      qtStrip.className = 'station-quick-travel';
      const fromBtn = document.createElement('button');
      fromBtn.type = 'button';
      fromBtn.className = 'station-qt-btn is-primary';
      fromBtn.textContent = this.locale === 'id' ? 'Dari sini →' : 'From here →';
      fromBtn.addEventListener('click', () => this.callbacks.onQuickTravelFromStation!(station.id, 'origin'));

      const toBtn = document.createElement('button');
      toBtn.type = 'button';
      toBtn.className = 'station-qt-btn';
      toBtn.textContent = this.locale === 'id' ? '→ Ke sini' : '→ Go here';
      toBtn.addEventListener('click', () => this.callbacks.onQuickTravelFromStation!(station.id, 'dest'));

      qtStrip.append(fromBtn, toBtn);
      qtBox.append(qtTitle, qtStrip);
      this.calloutEl.append(qtBox);
    }
    const stCrowdBadge = renderCrowdBadge(
      getCrowdForTarget(this.crowdSnapshot, 'station', station.id),
      this.locale
    );
    if (stCrowdBadge) {
      const crowdRow = document.createElement('div');
      crowdRow.className = 'callout-crowd-row';
      crowdRow.append(stCrowdBadge);
      this.calloutEl.append(crowdRow);
    }
    const stAlertBanner = this.makeAlertWarningBanner(
      getActiveAlertsForStation(this.alerts, station.id, station.routes)
    );
    if (stAlertBanner) this.calloutEl.append(stAlertBanner);
    this.calloutEl.append(factBanner);

    const hasLanes = laneRails.length > 0 || Boolean(board && board.lanes.length > 0);
    if (!hasLanes) this.stationCalloutTab = 'departures';

    // 2-tab segmented menu: Papan Jalur / Tracks vs Keberangkatan / Departures
    if (hasLanes) {
      const tabsBar = document.createElement('div');
      tabsBar.className = 'callout-tabs';
      tabsBar.setAttribute('role', 'tablist');

      const lanesTabBtn = document.createElement('button');
      lanesTabBtn.type = 'button';
      lanesTabBtn.setAttribute('role', 'tab');
      lanesTabBtn.setAttribute('aria-selected', this.stationCalloutTab === 'lanes' ? 'true' : 'false');
      lanesTabBtn.className = `callout-tab-btn${this.stationCalloutTab === 'lanes' ? ' is-active' : ''}`;
      lanesTabBtn.textContent =
        board && board.lanes.length > 0
          ? this.locale === 'id'
            ? 'Papan Jalur'
            : 'Track Board'
          : this.locale === 'id'
            ? 'Jalur Aktif'
            : 'Active Tracks';
      lanesTabBtn.addEventListener('click', () => {
        if (this.stationCalloutTab === 'lanes') return;
        this.stationCalloutTab = 'lanes';
        this.calloutEl.scrollTop = 0;
        this.showStationCallout(station, departures, board, activeRoutes, laneRails, uncertainRoutes);
      });

      const depsTabBtn = document.createElement('button');
      depsTabBtn.type = 'button';
      depsTabBtn.setAttribute('role', 'tab');
      depsTabBtn.setAttribute('aria-selected', this.stationCalloutTab === 'departures' ? 'true' : 'false');
      depsTabBtn.className = `callout-tab-btn${this.stationCalloutTab === 'departures' ? ' is-active' : ''}`;
      depsTabBtn.textContent = this.locale === 'id' ? 'Keberangkatan' : 'Departures';
      depsTabBtn.addEventListener('click', () => {
        if (this.stationCalloutTab === 'departures') return;
        this.stationCalloutTab = 'departures';
        this.calloutEl.scrollTop = 0;
        this.showStationCallout(station, departures, board, activeRoutes, laneRails, uncertainRoutes);
      });

      tabsBar.append(lanesTabBtn, depsTabBtn);
      this.calloutEl.append(tabsBar);
    }

    if (this.stationCalloutTab === 'lanes' && hasLanes) {
      if (laneRails.length > 0) {
        const lanesWrap = document.createElement('div');
        lanesWrap.className = 'station-lanes-list';

        for (const item of laneRails) {
          const card = document.createElement('div');
          const isUncertainLane = item.candidate || uncertainRoutes.has(item.routeId);
          card.className = `station-lane-card${isUncertainLane ? ' is-uncertain' : ''}`;
          card.style.setProperty('--accent', item.color);

          const cardTop = document.createElement('div');
          cardTop.className = 'station-lane-card-top';

          const leftMeta = document.createElement('div');
          leftMeta.className = 'station-lane-card-title';
          const textStack = document.createElement('div');
          textStack.className = 'station-lane-title-col';
          const titleMain = document.createElement('div');
          titleMain.className = 'station-lane-title-main';
          const lbl = document.createElement('strong');
          lbl.textContent = item.title;
          const dir = document.createElement('span');
          dir.className = 'station-lane-card-dir';
          dir.textContent = formatLaneDirection(item.directionLabel, this.locale);
          titleMain.append(lbl, dir);
          textStack.append(titleMain);

          if (item.platformInfo) {
            const platSub = document.createElement('div');
            platSub.className = 'station-lane-platform-sub';
            platSub.textContent = this.locale === 'id' ? item.platformInfo.id : item.platformInfo.en;
            textStack.append(platSub);
          }

          leftMeta.append(createSquircleIcon('track', item.color, 'sm'), textStack);

          cardTop.append(leftMeta);

          if (item.boardCode && item.laneId) {
            const focusBtn = document.createElement('button');
            focusBtn.type = 'button';
            focusBtn.className = 'station-lane-focus-btn';
            const focusLabel = this.locale === 'id' ? 'Sorot jalur' : 'Focus track';
            focusBtn.setAttribute('aria-label', focusLabel);
            focusBtn.title = focusLabel;
            focusBtn.append(createTransitIcon('eye', undefined, 15));
            focusBtn.addEventListener('click', () =>
              this.callbacks.onSelectBoardLaneById(item.boardCode!, item.laneId!),
            );
            cardTop.append(focusBtn);
          }

          const railEl = this.buildRailDiagramElement(item.rail, item.color, !item.isActive || item.candidate);
          const laneKey = item.boardCode && item.laneId ? `${item.boardCode}:${item.laneId}` : null;
          const laneCrowdSummary = laneKey ? getCrowdForTarget(this.crowdSnapshot, 'lane', laneKey) : null;
          if (laneCrowdSummary && laneCrowdSummary.confidence === 'SUFFICIENT' && laneCrowdSummary.level) {
            const meta = getCrowdMeta(laneCrowdSummary.level);
            if (meta) {
              card.style.boxShadow = `inset 0 -3px 0 0 ${meta.color}`;
            }
          }
          const laneCrowdPill = renderCrowdBadge(laneCrowdSummary, this.locale, true);
          if (laneCrowdPill) {
            textStack.append(laneCrowdPill);
          }
          card.append(cardTop, railEl);
          lanesWrap.append(card);
        }

        this.calloutEl.append(lanesWrap);
      } else if (board && board.lanes.length > 0) {
        const laneGrid = document.createElement('div');
        laneGrid.className = 'lane-chip-grid';
        for (const lane of board.lanes.slice(0, 8)) {
          const isAct = Boolean(activeRoutes[`${board.code}|${lane.routeId}`]);
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `lane-chip${!isAct || lane.candidate ? ' is-striped' : ''}`;
          btn.style.setProperty('--chip-color', lane.color);
          btn.textContent = lane.label.replace(/\s*\([^)]*\)/, '');
          btn.addEventListener('click', () => this.callbacks.onSelectBoardLaneById(board.code, lane.id));
          laneGrid.append(btn);
        }
        this.calloutEl.append(laneGrid);
      }
      const stPrompt = this.getOrBuildCrowdPrompt('station', station.id, prevCrowdPrompt, sameStation);
      if (stPrompt) this.calloutEl.append(stPrompt);
      this.calloutEl.append(this.makeDonateFooter());
      this.calloutEl.scrollTop = prevCalloutScroll;
      return;
    }

    // Departures tab
    const stPromptDep = this.getOrBuildCrowdPrompt('station', station.id, prevCrowdPrompt, sameStation);
    if (departures.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'callout-rail-empty';
      empty.textContent = str.noDepartures;
      this.calloutEl.append(empty);
      if (stPromptDep) this.calloutEl.append(stPromptDep);
      this.calloutEl.append(this.makeDonateFooter());
      return;
    }

    const list = document.createElement('div');
    list.className = 'dep-list';
    for (const dep of departures) {
      list.append(this.createDepartureRow(dep));
    }
    this.calloutEl.append(list);
    if (stPromptDep) this.calloutEl.append(stPromptDep);
    this.calloutEl.append(this.makeDonateFooter());
    // Preserve exact unified scroll position across live schedule refreshes (never jumps back to top!)
    this.calloutEl.scrollTop = prevCalloutScroll;
  }

  private createDepartureRow(dep: StationDeparture): HTMLButtonElement {
    const str = t(this.locale);
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'dep-row';
    row.style.setProperty('--dep-color', ROUTE_COLORS[dep.routeId]);

    const left = document.createElement('div');
    left.className = 'dep-left';
    const depTextCol = document.createElement('div');
    depTextCol.className = 'dep-text-col';
    const depTopLine = document.createElement('div');
    depTopLine.className = 'dep-top-line';
    const num = document.createElement('span');
    num.className = 'dep-num';
    num.textContent = dep.trainNumber;
    const hs = document.createElement('span');
    hs.className = 'dep-headsign';
    hs.textContent = dep.headsign;
    depTopLine.append(num, hs);
    depTextCol.append(depTopLine);

    const metaPills = document.createElement('div');
    metaPills.className = 'dep-meta-pills';

    const stName = dep.statusStationName;
    let statusText: string;
    if (this.locale === 'id') {
      if (dep.status === 'MOVING') statusText = 'Berjalan';
      else if (dep.status === 'STOPPED') statusText = stName ? `Berhenti ${stName}` : 'Berhenti';
      else if (dep.status === 'DEPARTING') statusText = stName ? `Berangkat ${stName}` : 'Berangkat';
      else statusText = stName ? `Datang ${stName}` : 'Tiba';
    } else {
      if (dep.status === 'MOVING') statusText = 'Moving';
      else if (dep.status === 'STOPPED') statusText = stName ? `Stopped ${stName}` : 'Stopped';
      else if (dep.status === 'DEPARTING') statusText = stName ? `Departing ${stName}` : 'Departing';
      else statusText = stName ? `Arriving ${stName}` : 'Arriving';
    }

    const statusEl = document.createElement('span');
    statusEl.className = `dep-status-pill is-${dep.status.toLowerCase()}`;
    statusEl.textContent = statusText;
    metaPills.append(statusEl);

    const platLabel = this.locale === 'id' ? dep.platformId : dep.platformEn;
    if (platLabel) {
      const platEl = document.createElement('span');
      platEl.className = 'dep-platform-tag';
      platEl.textContent = platLabel;
      metaPills.append(platEl);
    }
    const depCrowdPill = renderCrowdBadge(
      getCrowdForTarget(this.crowdSnapshot, 'train', dep.tripId),
      this.locale,
      true
    );
    if (depCrowdPill) metaPills.append(depCrowdPill);
    depTextCol.append(metaPills);

    left.append(createSquircleIcon('train', ROUTE_COLORS[dep.routeId], 'sm'), depTextCol);

    const right = document.createElement('div');
    right.className = 'dep-right';
    const tm = document.createElement('span');
    tm.className = 'dep-time';
    tm.textContent = formatClock(dep.departureSec).slice(0, 5);
    const eta = document.createElement('span');
    eta.className = 'dep-eta';
    eta.textContent = dep.atStation ? str.arriving : `${dep.etaMin} ${str.etaMin}`;
    right.append(tm, eta);

    row.append(left, right);
    row.addEventListener('click', () => this.callbacks.onSelectDepartureTrip(dep.tripId, dep.routeId));
    return row;
  }

  public showLaneCallout(
    board: StationBoard,
    lane: BoardLane,
    isActive: boolean,
    rail?: LaneRailModel,
    approachingDepartures: StationDeparture[] = [],
  ): void {
    const str = t(this.locale);
    const laneKey = `${board.code}:${lane.id}`;
    const sameLane = this.calloutEl.dataset.laneKey === laneKey;
    const prevPrompt = sameLane ? this.calloutEl.querySelector<HTMLElement>('.crowd-prompt-box') : null;
    delete this.calloutEl.dataset.stationId;
    delete this.calloutEl.dataset.trainId;
    delete this.calloutEl.dataset.routeId;
    this.calloutEl.dataset.laneKey = laneKey;
    this.recordRecentHistory({
      kind: 'lane',
      key: `ln:${board.code}:${lane.id}`,
      boardCode: board.code,
      laneId: lane.id,
      routeId: lane.routeId,
      title: `${board.name} · ${lane.label.replace(/\s*\([^)]*\)/, '')}`,
      sub: lane.direction ? formatLaneDirection(lane.direction, this.locale) : str.routes[lane.routeId],
      color: lane.color,
    });
    this.calloutEl.style.setProperty('--accent', lane.color);
    this.calloutEl.classList.remove('hidden');
    document.body.classList.add('has-selection');

    const badgeText = lane.candidate
      ? str.stripedCandidate
      : isActive
        ? str.solidActive
        : str.stripedFallback;

    this.calloutEl.innerHTML = '';
    this.calloutEl.append(this.makeCalloutDragHandle());
    const top = document.createElement('div');
    top.className = 'callout-top';

    const badges = document.createElement('div');
    badges.className = 'callout-badges';
    const rPill = document.createElement('span');
    rPill.className = 'callout-pill';
    rPill.textContent = str.routes[lane.routeId];
    const statePill = document.createElement('span');
    statePill.className = `callout-pill${!isActive || lane.candidate ? ' is-striped' : ''}`;
    statePill.textContent = badgeText;
    badges.append(rPill, statePill);

    top.append(badges, this.makeCloseButton(str.close));

    // < Prev / Title / Next > lane switcher
    const navRow = document.createElement('div');
    navRow.className = 'lane-nav-row';
    const prevBtn = document.createElement('button');
    prevBtn.type = 'button';
    prevBtn.className = 'lane-nav-btn';
    prevBtn.setAttribute('aria-label', str.prevLane);
    prevBtn.textContent = '‹';
    prevBtn.addEventListener('click', () => this.callbacks.onCycleLane(board.code, -1));

    const title = document.createElement('div');
    title.className = 'callout-title is-centered';
    title.textContent = `${board.name} · ${lane.label}`;

    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'lane-nav-btn';
    nextBtn.setAttribute('aria-label', str.nextLane);
    nextBtn.textContent = '›';
    nextBtn.addEventListener('click', () => this.callbacks.onCycleLane(board.code, 1));
    navRow.append(prevBtn, title, nextBtn);

    const sub = document.createElement('div');
    sub.className = 'callout-sub';
    sub.textContent = lane.direction ? formatLaneDirection(lane.direction, this.locale) : str.provenanceNote;

    this.calloutEl.append(top, navRow, sub);

    const laneCrowdBadge = renderCrowdBadge(
      getCrowdForTarget(this.crowdSnapshot, 'lane', laneKey),
      this.locale
    );
    if (laneCrowdBadge) {
      const crowdRow = document.createElement('div');
      crowdRow.className = 'callout-crowd-row';
      crowdRow.append(laneCrowdBadge);
      this.calloutEl.append(crowdRow);
    }

    const laneAlertBanner = this.makeAlertWarningBanner(
      getActiveAlertsForStation(this.alerts, board.code, [lane.routeId])
    );
    if (laneAlertBanner) this.calloutEl.append(laneAlertBanner);

    if (rail) {
      this.calloutEl.append(this.buildRailDiagramElement(rail, lane.color, !isActive || lane.candidate));
    }

    if (approachingDepartures.length > 0) {
      const list = document.createElement('div');
      list.className = 'dep-list lane-dep-list';
      for (const dep of approachingDepartures.slice(0, 2)) {
        list.append(this.createDepartureRow(dep));
      }
      this.calloutEl.append(list);
    }
    const lanePrompt = this.getOrBuildCrowdPrompt('lane', laneKey, prevPrompt, sameLane);
    if (lanePrompt) this.calloutEl.append(lanePrompt);
    this.calloutEl.append(this.makeDonateFooter());
  }

  private createMotionGlyphSvg(phase: RailTrainMotionPhase): HTMLElement {
    return createTrainMotionGlyph(phase);
  }

  public showRouteCallout(model: RouteVerticalModel): void {
    const str = t(this.locale);
    const sameRoute = this.calloutEl.dataset.routeId === model.routeId;
    const prevScroll = sameRoute ? this.calloutEl.scrollTop : 0;
    delete this.calloutEl.dataset.stationId;
    this.calloutEl.dataset.routeId = model.routeId;
    if (!sameRoute) {
      this.routeVerticalDirFilter = 'ALL';
      this.recordRecentHistory({
        kind: 'route',
        key: `rt:${model.routeId}`,
        routeId: model.routeId,
        title: this.locale === 'id' ? `Lintas ${str.routes[model.routeId]}` : `${str.routes[model.routeId]} Line`,
        sub: `${model.startLabel} ↔ ${model.endLabel}`,
        color: model.color,
      });
    }

    this.calloutEl.style.setProperty('--accent', model.color);
    this.calloutEl.classList.remove('hidden');
    document.body.classList.add('has-selection');

    this.calloutEl.innerHTML = '';
    this.calloutEl.append(this.makeCalloutDragHandle());

    // Same Style 2 detail callout header as station & train details
    const headerRow = document.createElement('div');
    headerRow.className = 'callout-header';
    const headerMain = document.createElement('div');
    headerMain.className = 'callout-header-main';
    const headerText = document.createElement('div');
    headerText.className = 'callout-header-text';

    const title = document.createElement('div');
    title.className = 'callout-title';
    title.textContent =
      this.locale === 'id'
        ? `LINTAS ${str.routes[model.routeId].toUpperCase()}`
        : `${str.routes[model.routeId].toUpperCase()} LINE`;

    const metaLine = document.createElement('div');
    metaLine.className = 'callout-meta-line';
    metaLine.textContent =
      this.locale === 'id'
        ? `${model.totalActiveTrains} KA aktif · ${model.stations.length} stasiun · Jadwal referensi`
        : `${model.totalActiveTrains} active trains · ${model.stations.length} stations · Reference schedule`;

    headerText.append(title, metaLine);
    headerMain.append(createSquircleIcon('track', model.color, 'lg'), headerText);
    headerRow.append(headerMain, this.makeCloseButton(str.close));

    const routeAlertBanner = this.makeAlertWarningBanner(
      getActiveAlertsForRoute(this.alerts, model.routeId)
    );
    if (routeAlertBanner) {
      this.calloutEl.append(headerRow, routeAlertBanner);
    } else {
      this.calloutEl.append(headerRow);
    }

    // Compact direction filter bar (All | ↓ End | ↑ Start)
    const dirTabs = document.createElement('div');
    dirTabs.className = 'vrail-dir-tabs';
    const dirDefs: { id: 'ALL' | 'DOWN' | 'UP'; label: string }[] = [
      { id: 'ALL', label: str.allRoutes },
      { id: 'DOWN', label: `↓ ${model.endLabel}` },
      { id: 'UP', label: `↑ ${model.startLabel}` },
    ];
    for (const dd of dirDefs) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `vrail-dir-btn${this.routeVerticalDirFilter === dd.id ? ' is-active' : ''}`;
      btn.textContent = dd.label;
      btn.addEventListener('click', () => {
        if (this.routeVerticalDirFilter === dd.id) return;
        this.routeVerticalDirFilter = dd.id;
        this.showRouteCallout(model);
      });
      dirTabs.append(btn);
    }

    // Vertical route track illustration: Station 1 -> Train pills (ETA to next + motion glyph) -> Next Station
    const list = document.createElement('div');
    list.className = 'vrail-list';

    const makeTrainPill = (tr: RouteVerticalModel['stations'][number]['atStationTrains'][number]) => {
      const row = document.createElement('div');
      row.className = 'vrail-train-row';

      const pill = document.createElement('button');
      pill.type = 'button';
      pill.className = 'vrail-train-pill';
      const etaLabel = tr.atStation
        ? str.arriving
        : `${Math.max(1, Math.round(tr.etaToNextSec / 60))} ${str.etaMin}`;
      const txt = document.createElement('span');
      txt.textContent = etaLabel;
      pill.append(txt, this.createMotionGlyphSvg(tr.motionPhase));
      pill.title = `KA ${tr.trainNumber} → ${tr.headsign}`;
      pill.addEventListener('click', () => this.callbacks.onSelectDepartureTrip(tr.tripId, tr.routeId));

      const dirHint = document.createElement('span');
      dirHint.className = 'vrail-train-next';
      const arrow = tr.verticalDir === 'DOWN' ? '↓' : '↑';
      dirHint.textContent = `${arrow} ${tr.nextStationName}`;

      row.append(pill, dirHint);
      return row;
    };

    const filterTrain = (tr: RouteVerticalModel['stations'][number]['atStationTrains'][number]) =>
      this.routeVerticalDirFilter === 'ALL' || tr.verticalDir === this.routeVerticalDirFilter;

    for (let i = 0; i < model.stations.length; i++) {
      const st = model.stations[i];
      const isLast = i === model.stations.length - 1;
      const atTrains = st.atStationTrains.filter(filterTrain);
      const midTrains = st.betweenNextTrains.filter(filterTrain);

      const nodeWrap = document.createElement('div');
      nodeWrap.className = `vrail-node-wrap${isLast ? ' is-last' : ''}`;

      // Station row (clickable to inspect station)
      const stBtn = document.createElement('button');
      stBtn.type = 'button';
      stBtn.className = `vrail-station-row${st.isTerminus ? ' is-terminus' : ''}`;
      const dot = document.createElement('span');
      const isTransit = TRANSIT_STATION_IDS.has(st.stationId);
      dot.className = `vrail-dot${isTransit ? ' is-transit' : ''}`;
      if (isTransit) dot.textContent = 'T';
      const nameEl = document.createElement('span');
      nameEl.className = 'vrail-station-name';
      nameEl.textContent = st.label;
      const codeEl = document.createElement('span');
      codeEl.className = 'vrail-station-code';
      codeEl.textContent = st.stationId;
      stBtn.append(dot, nameEl, codeEl);
      stBtn.addEventListener('click', () => this.callbacks.onSelectStation(st.station, false));
      nodeWrap.append(stBtn);

      // Trains stopped at this station + trains moving toward next station
      if (atTrains.length > 0 || (!isLast && midTrains.length > 0)) {
        const segWrap = document.createElement('div');
        segWrap.className = 'vrail-seg-trains';
        for (const tr of atTrains) {
          segWrap.append(makeTrainPill(tr));
        }
        if (!isLast) {
          for (const tr of midTrains) {
            segWrap.append(makeTrainPill(tr));
          }
        }
        nodeWrap.append(segWrap);
      }

      list.append(nodeWrap);
    }

    this.calloutEl.append(headerRow, dirTabs, list, this.makeDonateFooter());
    this.calloutEl.scrollTop = prevScroll;
  }

  private makeDonateFooter(): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'panel-donate-footer';

    const fbLink = document.createElement('a');
    fbLink.className = 'mini-feedback-btn';
    fbLink.href = COMMUNITY_LINKS.feedbackUrl;
    fbLink.target = '_blank';
    fbLink.rel = 'noopener noreferrer';
    fbLink.textContent = this.locale === 'id' ? 'Masukan & Bug ↗' : 'Feedback & Bugs ↗';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'mini-donate-btn';
    btn.textContent = this.locale === 'id' ? '♡ Dukung (QRIS)' : '♡ Support (QRIS)';
    btn.addEventListener('click', () => this.callbacks.onOpenQris());

    const ghLink = document.createElement('a');
    ghLink.className = 'mini-feedback-btn';
    ghLink.href = COMMUNITY_LINKS.githubUrl;
    ghLink.target = '_blank';
    ghLink.rel = 'noopener noreferrer';
    ghLink.textContent = 'GitHub ↗';

    wrap.append(fbLink, btn, ghLink);
    return wrap;
  }

  private setCalloutExpanded(expanded: boolean): void {
    this.calloutExpanded = expanded;
    this.calloutEl.classList.toggle('is-expanded', expanded);
    document.body.classList.toggle('callout-expanded', expanded);
  }

  private makeCalloutDragHandle(): HTMLButtonElement {
    if (this.calloutDragCleanup) {
      this.calloutDragCleanup();
      this.calloutDragCleanup = null;
    }

    const handle = document.createElement('button');
    handle.type = 'button';
    handle.className = 'callout-drag-handle';
    handle.setAttribute(
      'aria-label',
      this.locale === 'id' ? 'Geser untuk perbesar atau tutup panel detail' : 'Drag to expand or dismiss detail panel'
    );
    const bar = document.createElement('span');
    bar.className = 'callout-drag-bar';
    handle.append(bar);

    let dragging = false;
    let startY = 0;
    let startH = 0;
    let moved = false;

    const onPointerMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dy = e.clientY - startY;
      if (Math.abs(dy) > 4) moved = true;
      const vh = window.innerHeight || 800;
      const maxExpandedH = Math.round(vh * 0.74);
      const minDefaultH = Math.round(vh * 0.48);

      if (!this.calloutExpanded && dy > 0) {
        // Dragging down from default state -> visual slide-down preview toward deselect
        this.calloutEl.style.maxHeight = '';
        this.calloutEl.style.transform = `translate3d(0, ${Math.min(140, dy)}px, 0)`;
      } else {
        this.calloutEl.style.transform = '';
        const targetH = Math.max(Math.round(vh * 0.34), Math.min(maxExpandedH, startH - dy));
        this.calloutEl.style.maxHeight = `${Math.max(minDefaultH * 0.72, targetH)}px`;
      }
    };

    const onPointerEnd = (e: PointerEvent) => {
      if (!dragging) return;
      dragging = false;
      this.calloutEl.classList.remove('is-dragging');
      this.calloutEl.style.maxHeight = '';
      this.calloutEl.style.transform = '';

      const dy = e.clientY - startY;
      if (dy < -30) {
        // Swipe up -> expand panel (still leaving map visible at top)
        this.setCalloutExpanded(true);
      } else if (dy > 34) {
        // Swipe down -> if expanded, collapse to default; if already default, deselect!
        if (this.calloutExpanded) {
          this.setCalloutExpanded(false);
        } else {
          this.callbacks.onClearSelection();
        }
      } else if (!moved) {
        // Simple tap toggles default <-> expanded
        this.setCalloutExpanded(!this.calloutExpanded);
      }
    };

    handle.addEventListener('pointerdown', (e) => {
      if (window.innerWidth > 768) return;
      dragging = true;
      moved = false;
      startY = e.clientY;
      startH = this.calloutEl.getBoundingClientRect().height;
      this.calloutEl.classList.add('is-dragging');
    });

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerup', onPointerEnd);
    window.addEventListener('pointercancel', onPointerEnd);

    this.calloutDragCleanup = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerEnd);
      window.removeEventListener('pointercancel', onPointerEnd);
    };

    return handle;
  }

  public hideCallout(): void {
    if (this.calloutDragCleanup) {
      this.calloutDragCleanup();
      this.calloutDragCleanup = null;
    }
    this.setCalloutExpanded(false);
    this.calloutEl.classList.remove('is-dragging');
    this.calloutEl.style.maxHeight = '';
    this.calloutEl.style.transform = '';
    this.calloutEl.classList.add('hidden');
    delete this.calloutEl.dataset.stationId;
    delete this.calloutEl.dataset.routeId;
    delete this.calloutEl.dataset.trainId;
    delete this.calloutEl.dataset.laneKey;
    document.body.classList.remove('has-selection');
  }

  public refreshJourneyResults(): void {
    if (!this.journeyResultsEl) return;
    const str = t(this.locale);
    this.journeyResultsEl.innerHTML = '';

    if (this.journeyOrigin === this.journeyDest) {
      const msg = document.createElement('div');
      msg.className = 'provenance-note';
      msg.textContent = str.pickDifferent;
      this.journeyResultsEl.append(msg);
      return;
    }

    const options = this.callbacks.onPlanJourney(this.journeyOrigin, this.journeyDest);
    if (options.length === 0) {
      const msg = document.createElement('div');
      msg.className = 'provenance-note';
      msg.textContent = str.noJourneys;
      this.journeyResultsEl.append(msg);
      return;
    }

    for (const opt of options) {
      const card = document.createElement('div');
      card.className = 'journey-card';
      card.style.setProperty('--accent', ROUTE_COLORS[opt.legs[0].routeId]);

      const head = document.createElement('div');
      head.className = 'journey-card-head';
      const times = document.createElement('span');
      times.className = 'journey-times';
      times.textContent = `${formatClock(opt.departSec).slice(0, 5)} → ${formatClock(opt.arriveSec).slice(0, 5)}`;
      const dur = document.createElement('span');
      dur.className = 'journey-dur';
      dur.textContent = `${opt.totalDurationMin} ${str.etaMin}`;
      head.append(times, dur);

      const tag = document.createElement('div');
      tag.className = 'journey-tag';
      tag.textContent =
        opt.kind === 'DIRECT'
          ? `${str.direct} · KA ${opt.legs[0].trainNumber}`
          : `${str.oneTransfer} ${opt.transferStationName} (${opt.waitMin} ${str.etaMin} ${str.waitLabel})`;

      const legsWrap = document.createElement('div');
      legsWrap.className = 'journey-legs';
      for (const leg of opt.legs) {
        const legRow = document.createElement('button');
        legRow.type = 'button';
        legRow.className = 'journey-leg-btn';
        const txt = document.createElement('span');
        txt.className = 'journey-leg-text';
        txt.textContent = `${str.routes[leg.routeId]} ${leg.trainNumber}: ${leg.fromId} → ${leg.toId}`;
        const cta = document.createElement('span');
        cta.className = 'journey-leg-cta';
        cta.textContent = str.showOnMap;
        legRow.append(createSquircleIcon('train', ROUTE_COLORS[leg.routeId], 'sm'), txt, cta);
        legRow.addEventListener('click', () => {
          this.sheetExpanded = false;
          this.sidebarEl.classList.remove('is-expanded');
          this.callbacks.onShowJourneyLeg(leg.tripId, leg.fromId);
        });
        legsWrap.append(legRow);
      }

      card.append(head, tag, legsWrap);
      this.journeyResultsEl.append(card);
    }
  }

  private makeCloseButton(ariaLabel: string): HTMLButtonElement {
    const closeBtn = document.createElement('button');
    closeBtn.className = 'callout-close';
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', ariaLabel);
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => this.callbacks.onClearSelection());
    return closeBtn;
  }

  private isDefaultFilter(): boolean {
    if (this.enabledRoutes.length !== DEFAULT_ENABLED_ROUTES.length) return false;
    return DEFAULT_ENABLED_ROUTES.every((r) => this.enabledRoutes.includes(r));
  }

  private positionModePopover(mode: 'KRL' | 'LRT'): void {
    const anchor = this.routePillsEl.querySelector<HTMLButtonElement>(`.mode-pill[data-mode="${mode}"]`);
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    const popW = Math.min(264, window.innerWidth - 24);
    const left = Math.max(12, Math.min(window.innerWidth - popW - 12, rect.left + rect.width / 2 - popW / 2));
    this.modePopoverEl.style.width = `${popW}px`;
    this.modePopoverEl.style.top = `${Math.round(rect.bottom + 8)}px`;
    this.modePopoverEl.style.left = `${Math.round(left)}px`;
  }

  private renderModePopoverContent(mode: 'KRL' | 'LRT'): void {
    const str = t(this.locale);
    const isId = this.locale === 'id';
    const modeRoutes = ROUTE_ORDER.filter((r) => getRouteMode(r) === mode);
    const enabledCount = modeRoutes.filter((r) => this.enabledRoutes.includes(r)).length;
    const allOn = enabledCount === modeRoutes.length;
    const anyOn = enabledCount > 0;

    this.modePopoverEl.innerHTML = '';
    this.modePopoverEl.setAttribute('aria-label', mode === 'KRL' ? 'Filter Lintas KRL' : 'Filter Lintas LRT');

    // Header row: Mode Title + Master Enable/Disable All toggle on the exact same line
    const head = document.createElement('div');
    head.className = 'mode-pop-head';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'mode-pop-title';
    titleWrap.innerHTML = MODE_LOGO_SVGS[mode];
    const titleTxt = document.createElement('span');
    titleTxt.textContent = mode === 'KRL' ? 'KRL Commuter Line' : 'LRT Jabodebek & JKT';
    titleWrap.append(titleTxt);

    const masterBtn = document.createElement('button');
    masterBtn.type = 'button';
    masterBtn.className = `mode-pop-master${anyOn ? ' is-on' : ''}`;
    masterBtn.setAttribute('aria-pressed', anyOn ? 'true' : 'false');
    masterBtn.title = anyOn
      ? (isId ? `Matikan semua ${mode}` : `Disable all ${mode}`)
      : (isId ? `Aktifkan semua ${mode}` : `Enable all ${mode}`);
    const masterLbl = document.createElement('span');
    masterLbl.textContent = allOn ? (isId ? 'Semua' : 'All') : anyOn ? `${enabledCount}/${modeRoutes.length}` : 'Off';
    const masterTrack = document.createElement('span');
    masterTrack.className = `route-switch-track${anyOn ? ' is-on' : ''}`;
    masterBtn.append(masterLbl, masterTrack);
    masterBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onSetModeAllRoutes(mode, !anyOn);
    });

    head.append(titleWrap, masterBtn);
    this.modePopoverEl.append(head);

    // Route list rows below
    const list = document.createElement('div');
    list.className = 'mode-pop-list';
    for (const r of modeRoutes) {
      const isOn = this.enabledRoutes.includes(r);
      const rowBtn = document.createElement('button');
      rowBtn.type = 'button';
      rowBtn.className = `mode-pop-row${isOn ? ' is-on' : ''}`;
      rowBtn.setAttribute('aria-pressed', isOn ? 'true' : 'false');

      const left = document.createElement('span');
      left.className = 'mode-pop-row-left';
      const dot = document.createElement('span');
      dot.className = 'route-dot';
      dot.style.background = ROUTE_COLORS[r];
      const nm = document.createElement('span');
      nm.className = 'mode-pop-row-name';
      nm.textContent = str.routes[r];
      left.append(dot, nm);

      const sw = document.createElement('span');
      sw.className = `route-switch-track${isOn ? ' is-on' : ''}`;
      rowBtn.append(left, sw);
      rowBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.callbacks.onToggleRouteEnabled(r);
      });
      list.append(rowBtn);
    }
    this.modePopoverEl.append(list);
  }

  private renderModePills(): void {
    const isId = this.locale === 'id';
    this.routePillsEl.innerHTML = '';

    const MODE_TITLES: Record<TransitMode, string> = {
      KRL: 'KRL Commuter Line',
      MRT: 'MRT Jakarta',
      LRT: 'LRT Jabodebek & LRT Jakarta',
    };

    for (const mode of TRANSIT_MODES) {
      const modeRoutes = ROUTE_ORDER.filter((r) => getRouteMode(r) === mode);
      const active = modeRoutes.some((r) => this.enabledRoutes.includes(r));
      const hasDropdown = mode === 'KRL' || mode === 'LRT';
      const isOpen = this.openModePopover === mode;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `route-pill mode-pill${active ? ' is-active' : ''}${isOpen ? ' is-open' : ''}${hasDropdown ? ' has-chevron' : ''}`;
      btn.dataset.mode = mode;
      btn.title = MODE_TITLES[mode];
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      btn.innerHTML = MODE_LOGO_SVGS[mode];
      const lbl = document.createElement('span');
      lbl.className = 'mode-pill-label';
      lbl.textContent = mode;
      btn.append(lbl);

      if (hasDropdown) {
        const chevHit = document.createElement('span');
        chevHit.className = 'mode-pill-chevron-hit';
        chevHit.setAttribute('role', 'button');
        chevHit.setAttribute('tabindex', '0');
        chevHit.setAttribute('aria-haspopup', 'dialog');
        chevHit.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
        chevHit.setAttribute(
          'aria-label',
          isId ? `Pilih lintas ${mode}` : `Select ${mode} lines`,
        );
        chevHit.innerHTML = MODE_CHEVRON_SVG;

        const toggleDropdown = (ev: Event) => {
          ev.stopPropagation();
          ev.preventDefault();
          if (this.openModePopover === mode) {
            this.closeModePopover();
          } else {
            this.openModePopover = mode;
            this.modePopoverEl.classList.remove('hidden');
            this.renderModePopoverContent(mode);
            this.positionModePopover(mode);
            this.renderModePills();
          }
        };
        chevHit.addEventListener('click', toggleDropdown);
        chevHit.addEventListener('keydown', (ev) => {
          if (ev.key === 'Enter' || ev.key === ' ') toggleDropdown(ev);
        });
        btn.append(chevHit);
      }

      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.closeModePopover();
        if (mode === 'MRT') {
          this.callbacks.onToggleRouteEnabled('MRT_NS');
          return;
        }
        // Tapping pill body (outside chevron) toggles the entire mode ON/OFF directly
        this.callbacks.onSetModeAllRoutes(mode, !active);
      });
      this.routePillsEl.append(btn);
    }

    // 4th pill: Reset filter (restores default: all modes & routes ON)
    const isDef = this.isDefaultFilter();
    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = `route-pill mode-reset-pill${isDef ? ' is-default' : ''}`;
    resetBtn.title = isId
      ? 'Reset filter ke bawaan (semua lintas aktif)'
      : 'Reset filter to default (all lines on)';
    resetBtn.setAttribute('aria-label', resetBtn.title);
    resetBtn.innerHTML = MODE_RESET_SVG;
    const resetLbl = document.createElement('span');
    resetLbl.className = 'mode-reset-label';
    resetLbl.textContent = 'Reset';
    resetBtn.append(resetLbl);
    resetBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.closeModePopover();
      this.callbacks.onResetFilters();
    });
    this.routePillsEl.append(resetBtn);
  }

  private renderStaticChrome(): void {
    const str = t(this.locale);

    // 1. Top mode filter pills (Semua, KRL, MRT, LRT + multi-select clear)
    this.renderModePills();

    // 2. Sidebar / Mobile GPU bottom sheet
    this.sidebarEl.innerHTML = '';
    const handleBtn = document.createElement('button');
    handleBtn.type = 'button';
    handleBtn.className = 'sheet-handle-btn';
    handleBtn.setAttribute('aria-label', 'Toggle panel');
    const handleBar = document.createElement('span');
    handleBar.className = 'sheet-handle-bar';
    handleBtn.append(handleBar);

    // Remove any detached mobile top search header before re-rendering chrome
    if (this.headerHostEl && this.headerHostEl.parentElement !== this.sidebarEl) {
      this.headerHostEl.remove();
    }

    const header = document.createElement('div');
    header.className = 'sidebar-header';
    this.headerHostEl = header;

    const searchWrap = document.createElement('div');
    searchWrap.className = 'search-wrap';
    const searchIcon = createTransitIcon('search', undefined, 15);
    searchIcon.classList.add('search-icon');

    this.searchInputEl = document.createElement('input');
    this.searchInputEl.type = 'search';
    this.searchInputEl.className = 'search-input';
    this.searchInputEl.placeholder = str.searchPlaceholder;
    this.searchInputEl.setAttribute('aria-label', str.searchPlaceholder);
    this.searchInputEl.setAttribute('autocomplete', 'off');

    this.searchDropdownEl = document.createElement('div');
    this.searchDropdownEl.className = 'search-dropdown hidden';
    this.searchDropdownEl.setAttribute('role', 'listbox');

    this.searchInputEl.addEventListener('input', () => {
      const q = this.searchInputEl?.value || '';
      this.renderSearchDropdown(q);
      if (this.activeTab === 'overview') {
        this.renderStationList(q);
      }
    });
    this.searchInputEl.addEventListener('focus', () => {
      const q = this.searchInputEl?.value || '';
      this.renderSearchDropdown(q);
    });
    this.searchInputEl.addEventListener('blur', () => {
      // Allow click on dropdown option before hiding
      window.setTimeout(() => {
        if (!searchWrap.contains(document.activeElement)) {
          this.searchDropdownEl?.classList.add('hidden');
        }
      }, 150);
    });
    this.searchInputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const firstBtn = this.searchDropdownEl?.querySelector<HTMLButtonElement>('.search-result-item');
        if (firstBtn) {
          e.preventDefault();
          firstBtn.click();
        }
      } else if (e.key === 'Escape') {
        this.searchDropdownEl?.classList.add('hidden');
      }
    });

    searchWrap.append(searchIcon, this.searchInputEl, this.searchDropdownEl);
    header.append(searchWrap);

    // 3-tab bar
    const tablist = document.createElement('div');
    tablist.className = 'sidebar-tabs';
    tablist.setAttribute('role', 'tablist');
    const tabDefs: { id: SidebarTab; label: string }[] = [
      { id: 'overview', label: str.tabOverview },
      { id: 'journey', label: str.tabJourney },
      { id: 'sources', label: str.tabSources },
    ];
    for (const td of tabDefs) {
      const tb = document.createElement('button');
      tb.type = 'button';
      tb.setAttribute('role', 'tab');
      tb.setAttribute('aria-selected', this.activeTab === td.id ? 'true' : 'false');
      tb.className = `sidebar-tab${this.activeTab === td.id ? ' is-active' : ''}`;
      tb.textContent = td.label;
      tb.addEventListener('click', () => this.setActiveTab(td.id));
      tablist.append(tb);
    }

    const body = document.createElement('div');
    body.className = 'sidebar-body';

    // Reset live element refs before rendering active tab
    this.clockTextEl = null;
    this.playBtnEl = null;
    this.timeSliderEl = null;
    this.stationListEl = null;
    this.journeyResultsEl = null;
    this.routeCountEls.clear();

    if (this.activeTab !== 'journey') {
      this.journeyUi?.clearPreview();
    }
    if (this.activeTab === 'overview') {
      this.renderOverviewTab(body);
    } else if (this.activeTab === 'journey') {
      this.renderJourneyTab(body);
    } else {
      this.renderSourcesTab(body);
    }
    body.append(this.makeDonateFooter());

    // Mobile-only compact clock bar right where the search bar previously sat (top of mobile sheet)
    const mobileClockBar = document.createElement('div');
    mobileClockBar.className = 'mobile-sheet-clock';
    const mobileClockLeft = document.createElement('div');
    mobileClockLeft.className = 'clock-value';
    const mobileDot = document.createElement('span');
    mobileDot.className = 'live-dot';
    this.mobileClockTextEl = document.createElement('span');
    this.mobileClockTextEl.textContent = '--:--:-- WIB';
    mobileClockLeft.append(mobileDot, this.mobileClockTextEl);

    const mobileSimTag = document.createElement('span');
    mobileSimTag.className = `sim-tag${this.simMode ? ' is-sim' : ' is-now'}`;
    mobileSimTag.textContent = this.simMode
      ? this.locale === 'id'
        ? 'SIMULASI'
        : 'SIMULATION'
      : this.locale === 'id'
        ? 'JADWAL SAAT INI'
        : 'CURRENT SCHEDULE';
    mobileClockBar.append(mobileClockLeft, mobileSimTag);

    this.sidebarEl.append(handleBtn, header, mobileClockBar, tablist, body);
    this.attachMobileSheetDrag([handleBtn, mobileClockBar], handleBtn);
    this.syncHeaderPlacement();
    this.schematicPillEl.textContent = str.schematicBadge;
  }

  /** Smooth pointer (touch + mouse) drag on the mobile bottom sheet handle & clock header to expand or collapse */
  private attachMobileSheetDrag(targets: HTMLElement[], tapToggleEl: HTMLElement): void {
    let startY = 0;
    let dragging = false;
    let activePointerId: number | null = null;
    let lastDeltaY = 0;
    let didMove = false;
    let currentY = 0;

    const getCollapsedY = () => Math.max(0, (this.sidebarEl.getBoundingClientRect().height || 520) - 122);

    let activeTarget: HTMLElement | null = null;

    const onPointerDown = (e: PointerEvent) => {
      if (window.innerWidth > 768 || e.button > 0) return;
      startY = e.clientY;
      lastDeltaY = 0;
      didMove = false;
      dragging = true;
      activePointerId = e.pointerId;
      activeTarget = e.currentTarget as HTMLElement | null;
      currentY = this.sheetExpanded ? 0 : getCollapsedY();
      this.sidebarEl.style.transition = 'none';
      try {
        activeTarget?.setPointerCapture(e.pointerId);
      } catch {}
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!dragging || e.pointerId !== activePointerId) return;
      const dy = e.clientY - startY;
      lastDeltaY = dy;
      if (Math.abs(dy) > 5) didMove = true;
      const collapsedY = getCollapsedY();
      const base = this.sheetExpanded ? 0 : collapsedY;
      currentY = Math.max(0, Math.min(collapsedY, base + dy));
      this.sidebarEl.style.transform = `translate3d(0, ${currentY}px, 0)`;
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!dragging || e.pointerId !== activePointerId) return;
      dragging = false;
      activePointerId = null;
      const startedOnTapToggle = activeTarget === tapToggleEl;
      activeTarget = null;
      const collapsedY = getCollapsedY();
      this.sidebarEl.style.transition = '';
      this.sidebarEl.style.transform = '';
      if (didMove) {
        if (lastDeltaY < -28 || (!this.sheetExpanded && currentY < collapsedY * 0.65)) {
          this.setSheetExpanded(true);
        } else if (lastDeltaY > 28 || (this.sheetExpanded && currentY > collapsedY * 0.35)) {
          this.setSheetExpanded(false);
        } else {
          this.setSheetExpanded(this.sheetExpanded);
        }
      } else if (startedOnTapToggle) {
        this.setSheetExpanded(!this.sheetExpanded);
      }
    };

    if (this.sheetDragCleanup) {
      this.sheetDragCleanup();
      this.sheetDragCleanup = null;
    }
    for (const el of targets) {
      el.addEventListener('pointerdown', onPointerDown);
    }
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    this.sheetDragCleanup = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }

  private renderOverviewTab(body: HTMLElement): void {
    const str = t(this.locale);

    // Clock (real current WIB time by default) + Simulation Mode toggle at bottom with controls
    const clockCard = document.createElement('div');
    clockCard.className = 'clock-card';
    const clockRow = document.createElement('div');
    clockRow.className = 'clock-row';
    const clockVal = document.createElement('div');
    clockVal.className = 'clock-value';
    const dot = document.createElement('span');
    dot.className = 'live-dot';
    this.clockTextEl = document.createElement('span');
    this.clockTextEl.textContent = '--:--:-- WIB';
    clockVal.append(dot, this.clockTextEl);

    const simTag = document.createElement('span');
    simTag.className = `sim-tag${this.simMode ? ' is-sim' : ' is-now'}`;
    simTag.textContent = this.simMode
      ? this.locale === 'id'
        ? 'SIMULASI'
        : 'SIMULATION'
      : this.locale === 'id'
        ? 'JADWAL SAAT INI'
        : 'CURRENT SCHEDULE';
    clockRow.append(clockVal, simTag);

    // Simulation mode toggle switch at bottom of clock card
    const simToggleRow = document.createElement('label');
    simToggleRow.className = 'sim-toggle-row';
    const simToggleLabel = document.createElement('span');
    simToggleLabel.className = 'sim-toggle-label';
    simToggleLabel.textContent = this.locale === 'id' ? 'Mode simulasi waktu' : 'Time simulation mode';
    const simToggleInput = document.createElement('input');
    simToggleInput.type = 'checkbox';
    simToggleInput.className = 'sim-toggle-input';
    simToggleInput.checked = this.simMode;
    simToggleInput.setAttribute('aria-label', simToggleLabel.textContent);
    simToggleInput.addEventListener('change', () => {
      this.callbacks.onToggleSimMode(simToggleInput.checked);
    });
    const simToggleTrack = document.createElement('span');
    simToggleTrack.className = 'sim-toggle-switch';
    simToggleRow.append(simToggleLabel, simToggleInput, simToggleTrack);

    clockCard.append(clockRow, simToggleRow);

    if (this.simMode) {
      const simControlsWrap = document.createElement('div');
      simControlsWrap.className = 'sim-controls-wrap';

      const controlsRow = document.createElement('div');
      controlsRow.className = 'controls-row';
      this.playBtnEl = document.createElement('button');
      this.playBtnEl.type = 'button';
      this.playBtnEl.className = 'ctrl-btn is-primary';
      this.playBtnEl.textContent = this.isPlaying ? str.pause : str.play;
      this.playBtnEl.addEventListener('click', () => this.callbacks.onPlayPause());

      const nowBtn = document.createElement('button');
      nowBtn.type = 'button';
      nowBtn.className = 'ctrl-btn';
      nowBtn.textContent = str.nowBtn;
      nowBtn.addEventListener('click', () => this.callbacks.onSyncNow());

      const speedSel = document.createElement('select');
      speedSel.className = 'speed-select';
      speedSel.setAttribute('aria-label', str.speed);
      for (const s of [1, 5, 15, 30]) {
        const opt = document.createElement('option');
        opt.value = String(s);
        opt.textContent = `${s}×`;
        if (s === this.speed) opt.selected = true;
        speedSel.append(opt);
      }
      speedSel.addEventListener('change', () => {
        this.speed = Number(speedSel.value);
        this.callbacks.onSpeedChange(this.speed);
      });
      controlsRow.append(this.playBtnEl, nowBtn, speedSel);

      this.timeSliderEl = document.createElement('input');
      this.timeSliderEl.type = 'range';
      this.timeSliderEl.className = 'time-slider';
      this.timeSliderEl.min = '240';
      this.timeSliderEl.max = '1439';
      this.timeSliderEl.value = String(17 * 60 + 30);
      this.timeSliderEl.setAttribute('aria-label', str.resetTime);
      this.timeSliderEl.addEventListener('input', () => {
        this.callbacks.onScrub(Number(this.timeSliderEl!.value) * 60);
      });

      simControlsWrap.append(controlsRow, this.timeSliderEl);
      clockCard.append(simControlsWrap);
    }
    body.append(clockCard);

    if (this.isWeekend) {
      const banner = document.createElement('div');
      banner.className = 'weekend-banner';
      banner.textContent = str.weekendBanner;
      body.append(banner);
    }

    const activeModes = TRANSIT_MODES.filter((m) =>
      ROUTE_ORDER.some((r) => getRouteMode(r) === m && this.enabledRoutes.includes(r)),
    );
    const isId = this.locale === 'id';
    const MODE_GROUP_NAMES: Record<TransitMode, string> = {
      KRL: 'KRL Commuter Line',
      MRT: 'MRT Jakarta',
      LRT: 'LRT Jabodebek & LRT Jakarta',
    };

    this.routeCountEls.clear();
    const stById = new Map(this.stations.map((s) => [s.id, s]));

    if (activeModes.length === 0) {
      const emptyNote = document.createElement('div');
      emptyNote.className = 'provenance-note';
      emptyNote.textContent = isId
        ? 'Semua moda sedang dinonaktifkan. Ketuk KRL, MRT, LRT, atau Reset di bilah atas.'
        : 'All modes are currently turned off. Tap KRL, MRT, LRT, or Reset in the top bar.';
      body.append(emptyNote);
    }

    // 1. All active mode route groups first in strict priority: KRL > MRT > LRT
    for (const mode of activeModes) {
      const modeRoutes = ROUTE_ORDER.filter(
        (r) => getRouteMode(r) === mode && this.enabledRoutes.includes(r),
      );
      const groupWrap = document.createElement('div');
      groupWrap.className = 'overview-mode-group';

      const groupHead = document.createElement('div');
      groupHead.className = 'overview-mode-head';
      groupHead.innerHTML = MODE_LOGO_SVGS[mode];
      const groupTitle = document.createElement('span');
      groupTitle.textContent = MODE_GROUP_NAMES[mode];
      groupHead.append(groupTitle);
      groupWrap.append(groupHead);

      const routeList = document.createElement('div');
      routeList.className = 'route-list';
      for (const r of modeRoutes) {
        const card = document.createElement('button');
        card.type = 'button';
        card.className = `route-card${this.routeFilter === r ? ' is-selected' : ''}`;
        card.dataset.route = r;
        card.style.setProperty('--accent', ROUTE_COLORS[r]);
        const name = document.createElement('span');
        name.className = 'route-card-name';
        name.textContent = str.routes[r];
        const count = document.createElement('span');
        count.className = 'route-card-count';
        count.textContent = String(this.latestRouteCounts[r] ?? 0);
        this.routeCountEls.set(r, count);
        card.append(name, count);
        card.addEventListener('click', () => {
          this.callbacks.onRouteFilterChange(this.routeFilter === r ? 'ALL' : r);
        });
        routeList.append(card);
      }
      groupWrap.append(routeList);
      body.append(groupWrap);
    }

    // 2. Key stations below in strict priority: KRL > MRT > LRT
    for (const mode of activeModes) {
      const majorIds = MODE_MAJOR_STATION_IDS[mode].filter(
        (id) => id !== 'BST' || this.enabledRoutes.includes('BASOETTA'),
      );
      const majorStations = majorIds
        .map((id) => stById.get(id))
        .filter((s): s is StationInfo => Boolean(s));
      if (majorStations.length > 0) {
        const stWrap = document.createElement('div');
        stWrap.className = 'overview-mode-group';
        const subLbl = document.createElement('div');
        subLbl.className = 'overview-sub-label';
        subLbl.textContent =
          mode === 'KRL'
            ? str.topStations
            : isId
              ? `Stasiun utama ${mode}`
              : `Key ${mode} stations`;
        const stList = document.createElement('div');
        stList.className = 'station-list';
        for (const st of majorStations) {
          stList.append(this.makeOverviewStationRow(st));
        }
        stWrap.append(subLbl, stList);
        body.append(stWrap);
      }
    }

    const note = document.createElement('div');
    note.className = 'provenance-note';
    note.textContent = str.provenanceNote;
    body.append(note);
  }

  private makeOverviewStationRow(st: StationInfo): HTMLButtonElement {
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'station-row';
    const left = document.createElement('div');
    left.className = 'station-row-left';
    const name = document.createElement('span');
    name.className = 'station-row-name';
    name.textContent = st.name;
    const dots = document.createElement('span');
    dots.className = 'station-row-dots';
    for (const r of st.routes) {
      const d = document.createElement('span');
      d.className = 'route-dot';
      d.style.background = ROUTE_COLORS[r];
      dots.append(d);
    }
    left.append(createSquircleIcon('station', ROUTE_COLORS[st.routes[0] || 'BOGOR'], 'sm'), name, dots);
    const meta = document.createElement('span');
    meta.className = 'station-row-meta';
    meta.textContent = st.id;
    row.append(left, meta);
    row.addEventListener('click', () => {
      this.sheetExpanded = false;
      this.sidebarEl.classList.remove('is-expanded');
      this.callbacks.onSelectStation(st);
    });
    return row;
  }

  private renderJourneyTab(body: HTMLElement): void {
    if (this.journeyUi) {
      this.journeyUi.renderPerjalananTab(body);
      return;
    }
    const str = t(this.locale);
    const form = document.createElement('div');
    form.className = 'journey-form';

    const sortedStations = [...this.stations].sort((a, b) => a.name.localeCompare(b.name));
    const makeSelect = (labelText: string, value: string, onChange: (val: string) => void) => {
      const wrap = document.createElement('label');
      wrap.className = 'journey-field';
      const lbl = document.createElement('span');
      lbl.className = 'section-label';
      lbl.textContent = labelText;
      const sel = document.createElement('select');
      sel.className = 'journey-select';
      for (const st of sortedStations) {
        const opt = document.createElement('option');
        opt.value = st.id;
        opt.textContent = `${st.name} (${st.id})`;
        if (st.id === value) opt.selected = true;
        sel.append(opt);
      }
      sel.addEventListener('change', () => onChange(sel.value));
      wrap.append(lbl, sel);
      return wrap;
    };

    const origField = makeSelect(str.originStation, this.journeyOrigin, (val) => {
      this.journeyOrigin = val;
      this.refreshJourneyResults();
    });
    const swapBtn = document.createElement('button');
    swapBtn.type = 'button';
    swapBtn.className = 'ctrl-btn swap-btn';
    swapBtn.setAttribute('aria-label', str.swapStations);
    swapBtn.textContent = `⇅ ${str.swapStations}`;
    swapBtn.addEventListener('click', () => {
      const tmp = this.journeyOrigin;
      this.journeyOrigin = this.journeyDest;
      this.journeyDest = tmp;
      this.renderStaticChrome();
    });
    const destField = makeSelect(str.destStation, this.journeyDest, (val) => {
      this.journeyDest = val;
      this.refreshJourneyResults();
    });

    form.append(origField, swapBtn, destField);
    this.journeyResultsEl = document.createElement('div');
    this.journeyResultsEl.className = 'journey-results';

    body.append(form, this.journeyResultsEl);
    this.refreshJourneyResults();
  }

  private renderSourcesTab(body: HTMLElement): void {
    const str = t(this.locale);

    // Compact brand & language preference card (tucked cleanly inside Info/Sources tab)
    const appCard = document.createElement('div');
    appCard.className = 'app-settings-card';

    const brandRow = document.createElement('div');
    brandRow.className = 'app-brand-row';
    const mark = document.createElement('div');
    mark.className = 'brand-mark';
    mark.textContent = 'T';
    const brandText = document.createElement('div');
    brandText.className = 'app-brand-text';
    const brandName = document.createElement('strong');
    brandName.textContent = 'Trakarta';
    const brandSub = document.createElement('span');
    brandSub.textContent = this.locale === 'id' ? 'Peta KRL Jabodetabek' : 'Jabodetabek KRL Transit Map';
    brandText.append(brandName, brandSub);
    brandRow.append(mark, brandText);

    const langGroup = document.createElement('div');
    langGroup.className = 'lang-segmented';
    langGroup.setAttribute('role', 'group');
    langGroup.setAttribute('aria-label', 'Language');
    for (const loc of ['id', 'en'] as const) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `lang-seg-btn${this.locale === loc ? ' is-active' : ''}`;
      btn.textContent = loc === 'id' ? 'ID' : 'EN';
      btn.addEventListener('click', () => this.callbacks.onLocaleChange(loc));
      langGroup.append(btn);
    }

    appCard.append(brandRow, langGroup);
    body.append(appCard);

    const head = document.createElement('div');
    head.className = 'section-label';
    head.textContent = str.sourcesTitle;
    body.append(head);

    const cards = [
      { title: str.sourceScheduledTitle, desc: str.sourceScheduledDesc, badge: 'SCHEDULED', tone: 'is-scheduled' },
      { title: str.sourceSimulatedTitle, desc: str.sourceSimulatedDesc, badge: 'SIMULATED', tone: 'is-simulated' },
      { title: str.sourceCandidateTitle, desc: str.sourceCandidateDesc, badge: 'CANDIDATE', tone: 'is-candidate' },
    ];
    for (const c of cards) {
      const card = document.createElement('div');
      card.className = 'source-card';
      const badge = document.createElement('span');
      badge.className = `source-badge ${c.tone}`;
      badge.textContent = c.badge;
      const ttl = document.createElement('div');
      ttl.className = 'source-title';
      ttl.textContent = c.title;
      const desc = document.createElement('div');
      desc.className = 'source-desc';
      desc.textContent = c.desc;
      card.append(badge, ttl, desc);
      body.append(card);
    }

    const stats = document.createElement('div');
    stats.className = 'source-stats';
    stats.textContent = `${this.dataCounts.corridors} corridors · ${this.dataCounts.stations} stations · ${this.dataCounts.boards} boards · ${this.dataCounts.trips} weekday GTFS trips`;
    const privacy = document.createElement('div');
    privacy.className = 'weekend-banner';
    privacy.textContent = str.sourcesPrivacy;

    const reopenBtn = document.createElement('button');
    reopenBtn.type = 'button';
    reopenBtn.className = 'ctrl-btn sources-reopen-btn';
    reopenBtn.textContent =
      this.locale === 'id' ? 'Info Simulasi, Masukan & QRIS' : 'Simulation Notice, Feedback & QRIS';
    reopenBtn.addEventListener('click', () => this.callbacks.onOpenWelcome());

    body.append(stats, privacy, reopenBtn);
  }

  private renderSearchDropdown(rawQuery: string): void {
    const el = this.searchDropdownEl;
    if (!el) return;
    const q = rawQuery.trim().toLowerCase();
    if (!q) {
      this.renderRecentHistoryDropdown(el);
      return;
    }

    const isId = this.locale === 'id';
    const str = t(this.locale);
    interface SearchSuggestion {
      kind: 'station' | 'train' | 'route' | 'preset';
      tag: string;
      title: string;
      sub: string;
      color: string;
      station?: StationInfo;
      train?: ActiveTrainMeta;
      routeId?: RouteId;
      preset?: SavedJourneyPreset;
    }

    const savedPresets = this.callbacks.getSavedPresets?.() ?? [];
    const stNameById = new Map(this.stations.map((s) => [s.id, s.name]));
    const rankedPresets = savedPresets
      .map((preset) => {
        const nm = preset.name.toLowerCase();
        const oNm = (stNameById.get(preset.originId) || preset.originId).toLowerCase();
        const dNm = (stNameById.get(preset.destId) || preset.destId).toLowerCase();
        let sc = 0;
        if (nm === q) sc = 104;
        else if (nm.startsWith(q)) sc = 96;
        else if (nm.includes(q)) sc = 82;
        else if (oNm.includes(q) || dNm.includes(q)) sc = 64;
        return { preset, score: sc };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score);

    const ROUTE_ALIASES: Record<RouteId, readonly string[]> = {
      BOGOR: ['bogor', 'commuter line bogor', 'krl bogor', 'lin bogor', 'nambo', 'merah', 'red line'],
      CIKARANG: ['cikarang', 'commuter line cikarang', 'krl cikarang', 'lin cikarang', 'loop', 'lingkar', 'biru', 'blue line'],
      RANGKASBITUNG: ['rangkasbitung', 'rangkas', 'commuter line rangkasbitung', 'krl rangkas', 'serpong', 'hijau', 'green line'],
      TANGERANG: ['tangerang', 'commuter line tangerang', 'krl tangerang', 'coklat', 'brown line'],
      TANJUNGPRIUK: ['tanjung priok', 'tanjungpriuk', 'priok', 'commuter line tanjung priok', 'krl priok', 'pink', 'magenta'],
      BASOETTA: ['basoetta', 'ka bandara', 'bandara', 'airport', 'airport rail', 'soekarno hatta', 'soetta', 'railink'],
      MRT_NS: ['mrt', 'mrt jakarta', 'ratangga', 'north south', 'utara selatan', 'lin utara selatan'],
      LRT_CB: ['lrt cibubur', 'cibubur', 'lrt jabodebek', 'lin cibubur'],
      LRT_BK: ['lrt bekasi', 'lrt jabodebek', 'lin bekasi'],
      LRT_JKT: ['lrt jakarta', 'lrtj', 'lin pegangsaan', 'kelapa gading'],
    };

    const scoreRoute = (r: RouteId): number => {
      const nameL = str.routes[r].toLowerCase();
      const idL = r.toLowerCase();
      const aliases = ROUTE_ALIASES[r];
      if (nameL === q || idL === q || aliases.some((a) => a === q)) return 98;
      if (nameL.startsWith(q) || aliases.some((a) => a.startsWith(q))) return 88;
      if (nameL.includes(q) || aliases.some((a) => a.includes(q))) return 70;
      return 0;
    };

    const rankedRoutes = ROUTE_ORDER.map((r) => ({ r, score: scoreRoute(r) }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score);

    const scoreStation = (st: StationInfo): number => {
      const idL = st.id.toLowerCase();
      const nameL = st.name.toLowerCase();
      if (idL === q || nameL === q) return 100;
      if (idL.startsWith(q)) return 90;
      if (nameL.startsWith(q)) return 85;
      if (nameL.includes(q)) return 65;
      if (idL.includes(q)) return 55;
      // Lightweight subsequence / typo tolerance for close matches
      let qi = 0;
      for (let i = 0; i < nameL.length && qi < q.length; i++) {
        if (nameL[i] === q[qi]) qi++;
      }
      return qi === q.length ? 30 : 0;
    };

    const rankedStations = this.stations
      .map((st) => ({ st, score: scoreStation(st) }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score || b.st.calls - a.st.calls);

    const rankedTrains = this.latestTrains
      .map((tr) => {
        const numL = tr.trainNumber.toLowerCase();
        const hsL = tr.headsign.toLowerCase();
        const toL = tr.toStationName.toLowerCase();
        let sc = 0;
        if (numL === q) sc = 100;
        else if (numL.startsWith(q)) sc = 92;
        else if (numL.includes(q)) sc = 72;
        else if (hsL.includes(q) || toL.includes(q)) sc = 60;
        return { tr, score: sc };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score);

    const picks: SearchSuggestion[] = [];
    const usedIds = new Set<string>();
    const makeRouteSuggestion = (r: RouteId, tag: string): SearchSuggestion => {
      const mode = getRouteMode(r);
      const cnt = this.latestRouteCounts[r] ?? 0;
      return {
        kind: 'route',
        tag,
        title: str.routes[r],
        sub: `${mode} · ${cnt} ${isId ? 'kereta aktif' : 'active trains'}`,
        color: ROUTE_COLORS[r],
        routeId: r,
      };
    };

    // Slot 1: Closest direct match across saved presets, routes, trains, and stations
    const topPreset = rankedPresets[0];
    const topRoute = rankedRoutes[0];
    const topStation = rankedStations[0];
    const topTrain = rankedTrains[0];
    let anchorStation: StationInfo | null = topStation?.st ?? null;

    if (
      topPreset &&
      (!topRoute || topPreset.score >= topRoute.score) &&
      (!topStation || topPreset.score >= topStation.score) &&
      (!topTrain || topPreset.score >= topTrain.score)
    ) {
      const p = topPreset.preset;
      picks.push({
        kind: 'preset',
        tag: isId ? 'Rute Tersimpan' : 'Saved Route',
        title: p.name,
        sub: `${stNameById.get(p.originId) || p.originId} → ${stNameById.get(p.destId) || p.destId}`,
        color: '#2563EB',
        preset: p,
      });
      usedIds.add(`pr:${p.id}`);
    } else if (
      topRoute &&
      (!topStation || topRoute.score >= topStation.score) &&
      (!topTrain || topRoute.score >= topTrain.score)
    ) {
      picks.push(makeRouteSuggestion(topRoute.r, ''));
      usedIds.add(`rt:${topRoute.r}`);
    } else if (topTrain && (!topStation || topTrain.score > topStation.score)) {
      const tr = topTrain.tr;
      picks.push({
        kind: 'train',
        tag: '',
        title: `KA ${tr.trainNumber} → ${tr.headsign}`,
        sub: `${isId ? 'Menuju' : 'Heading to'} ${tr.toStationName}`,
        color: ROUTE_COLORS[tr.routeId],
        train: tr,
      });
      usedIds.add(`tr:${tr.tripId}`);
      anchorStation = this.stations.find((s) => s.id === tr.toStationId) ?? null;
    } else if (topStation) {
      const st = topStation.st;
      picks.push({
        kind: 'station',
        tag: '',
        title: `${st.name} (${st.id})`,
        sub: st.routes.map((r) => str.routes[r]).join(' · '),
        color: ROUTE_COLORS[st.routes[0] || 'BOGOR'],
        station: st,
      });
      usedIds.add(`st:${st.id}`);
    }

    // Include any additional matching saved presets
    for (const cand of rankedPresets) {
      if (picks.length >= 4) break;
      if (usedIds.has(`pr:${cand.preset.id}`)) continue;
      const p = cand.preset;
      picks.push({
        kind: 'preset',
        tag: isId ? 'Rute Tersimpan' : 'Saved Route',
        title: p.name,
        sub: `${stNameById.get(p.originId) || p.originId} → ${stNameById.get(p.destId) || p.destId}`,
        color: '#2563EB',
        preset: p,
      });
      usedIds.add(`pr:${p.id}`);
    }

    // Include additional matching routes (e.g. searching "lrt" shows all 3 LRT lines, or searching "bogor" shows Bogor line + Bogor station)
    for (const cand of rankedRoutes) {
      if (picks.length >= 4) break;
      if (usedIds.has(`rt:${cand.r}`)) continue;
      picks.push(makeRouteSuggestion(cand.r, isId ? 'Lintas' : 'Rail line'));
      usedIds.add(`rt:${cand.r}`);
    }

    // Also include top matched station if Slot 1 was a route
    if (topStation && !usedIds.has(`st:${topStation.st.id}`) && picks.length < 4) {
      const st = topStation.st;
      picks.push({
        kind: 'station',
        tag: isId ? 'Stasiun' : 'Station',
        title: `${st.name} (${st.id})`,
        sub: st.routes.map((r) => str.routes[r]).join(' · '),
        color: ROUTE_COLORS[st.routes[0] || 'BOGOR'],
        station: st,
      });
      usedIds.add(`st:${st.id}`);
    }

    // Slot 2: Likely result based on keyword (active train heading to / arriving at matched station, or next station)
    if (anchorStation && picks.length < 4) {
      const approachingTrain = this.latestTrains.find(
        (tr) =>
          !usedIds.has(`tr:${tr.tripId}`) &&
          (tr.toStationId === anchorStation!.id ||
            tr.headsign.toLowerCase().includes(anchorStation!.name.toLowerCase()) ||
            tr.fromStationId === anchorStation!.id),
      );
      if (approachingTrain) {
        picks.push({
          kind: 'train',
          tag:
            approachingTrain.toStationId === anchorStation.id
              ? isId
                ? 'Segera tiba'
                : 'Arriving soon'
              : isId
                ? 'Menuju stasiun ini'
                : 'Heading here',
          title: `KA ${approachingTrain.trainNumber} → ${approachingTrain.headsign}`,
          sub:
            approachingTrain.motionState === 'AT_STATION'
              ? `${isId ? 'Di stasiun' : 'At'} ${approachingTrain.fromStationName}`
              : `${isId ? 'Menuju' : 'Next:'} ${approachingTrain.toStationName}`,
          color: ROUTE_COLORS[approachingTrain.routeId],
          train: approachingTrain,
        });
        usedIds.add(`tr:${approachingTrain.tripId}`);
      } else if (!usedIds.has(`st:${anchorStation.id}`)) {
        picks.push({
          kind: 'station',
          tag: isId ? 'Stasiun tujuan KA' : 'Next stop',
          title: `${anchorStation.name} (${anchorStation.id})`,
          sub: anchorStation.routes.map((r) => t(this.locale).routes[r]).join(' · '),
          color: ROUTE_COLORS[anchorStation.routes[0] || 'BOGOR'],
          station: anchorStation,
        });
        usedIds.add(`st:${anchorStation.id}`);
      }
    }

    // Slot 3: Related station (same line hub / nearby matched station)
    let relatedStation: StationInfo | null = null;
    if (anchorStation) {
      const anchorRoutes = new Set(anchorStation.routes);
      // Prefer a second keyword match if available, otherwise a major connected hub on the same line
      relatedStation =
        rankedStations.find((x) => !usedIds.has(`st:${x.st.id}`))?.st ??
        this.stations
          .filter((s) => !usedIds.has(`st:${s.id}`) && s.routes.some((r) => anchorRoutes.has(r)))
          .sort((a, b) => Number(b.hasBoard) - Number(a.hasBoard) || b.calls - a.calls)[0] ??
        null;
    } else if (rankedStations.length > 0) {
      relatedStation = rankedStations.find((x) => !usedIds.has(`st:${x.st.id}`))?.st ?? null;
    }

    if (relatedStation && picks.length < 3) {
      picks.push({
        kind: 'station',
        tag: isId ? 'Stasiun terkait' : 'Related station',
        title: `${relatedStation.name} (${relatedStation.id})`,
        sub: relatedStation.routes.map((r) => t(this.locale).routes[r]).join(' · '),
        color: ROUTE_COLORS[relatedStation.routes[0] || 'BOGOR'],
        station: relatedStation,
      });
      usedIds.add(`st:${relatedStation.id}`);
    }

    // Backfill up to 3 suggestions if slot 2 had no approaching train
    if (picks.length < 3) {
      for (const cand of rankedStations) {
        if (picks.length >= 3) break;
        if (usedIds.has(`st:${cand.st.id}`)) continue;
        picks.push({
          kind: 'station',
          tag: isId ? 'Stasiun terkait' : 'Related station',
          title: `${cand.st.name} (${cand.st.id})`,
          sub: cand.st.routes.map((r) => t(this.locale).routes[r]).join(' · '),
          color: ROUTE_COLORS[cand.st.routes[0] || 'BOGOR'],
          station: cand.st,
        });
        usedIds.add(`st:${cand.st.id}`);
      }
    }

    el.innerHTML = '';
    if (picks.length === 0) {
      el.classList.add('hidden');
      return;
    }

    for (let idx = 0; idx < Math.min(4, picks.length); idx++) {
      const item = picks[idx];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'search-result-item';
      btn.setAttribute('role', 'option');
      btn.style.setProperty('--accent', item.color);

      const rowMain = document.createElement('div');
      rowMain.className = 'search-result-row';

      const iconBadge =
        item.kind === 'preset' && item.preset
          ? (() => {
              const s = document.createElement('span');
              s.className = 'jp-search-preset-ico';
              s.innerHTML = PRESET_ICON_SVGS[item.preset.icon] || PRESET_ICON_SVGS.pin;
              return s;
            })()
          : createSquircleIcon(
              item.kind === 'train' ? 'train' : item.kind === 'route' ? 'track' : 'station',
              item.color,
              'md',
            );
      const textCol = document.createElement('div');
      textCol.className = 'search-result-text';

      const ttl = document.createElement('span');
      ttl.className = 'search-result-title';
      ttl.textContent = item.title;

      const sub = document.createElement('span');
      sub.className = 'search-result-sub';
      sub.textContent = item.sub;

      textCol.append(ttl, sub);
      rowMain.append(iconBadge, textCol);

      if (item.tag) {
        const tag = document.createElement('span');
        tag.className = 'search-result-tag';
        tag.textContent = item.tag;
        rowMain.append(tag);
      } else if (idx === 0) {
        const chev = createTransitIcon('chevronRight', undefined, 16);
        chev.classList.add('search-result-chevron');
        rowMain.append(chev);
      }

      btn.append(rowMain);
      btn.addEventListener('click', () => {
        el.classList.add('hidden');
        this.sheetExpanded = false;
        this.sidebarEl.classList.remove('is-expanded');
        if (item.kind === 'station' && item.station) {
          if (this.searchInputEl) this.searchInputEl.value = item.station.name;
          this.callbacks.onSelectStation(item.station, true);
        } else if (item.kind === 'train' && item.train) {
          if (this.searchInputEl) this.searchInputEl.value = item.train.trainNumber;
          this.callbacks.onSelectTrain(item.train);
        } else if (item.kind === 'route' && item.routeId) {
          if (this.searchInputEl) this.searchInputEl.value = item.title;
          this.callbacks.onRouteFilterChange(item.routeId);
        } else if (item.kind === 'preset' && item.preset) {
          if (this.searchInputEl) this.searchInputEl.value = item.preset.name;
          this.callbacks.onSelectSavedPreset?.(item.preset);
        }
      });
      el.append(btn);
    }

    el.classList.remove('hidden');
  }

  private renderRecentHistoryDropdown(el: HTMLElement): void {
    if (this.recentHistory.length === 0) {
      el.classList.add('hidden');
      el.innerHTML = '';
      return;
    }
    el.innerHTML = '';
    const head = document.createElement('div');
    head.className = 'search-history-head';
    head.textContent = this.locale === 'id' ? 'Terakhir dilihat' : 'Recently viewed';
    el.append(head);

    for (const item of this.recentHistory.slice(0, MAX_RECENT_HISTORY)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'search-result-item';
      btn.setAttribute('role', 'option');
      btn.style.setProperty('--accent', item.color);

      const rowMain = document.createElement('div');
      rowMain.className = 'search-result-row';
      const iconKind = item.kind === 'station' ? 'station' : item.kind === 'train' ? 'train' : 'track';
      const iconBadge = createSquircleIcon(iconKind, item.color, 'md');

      const textCol = document.createElement('div');
      textCol.className = 'search-result-text';
      const ttl = document.createElement('span');
      ttl.className = 'search-result-title';
      ttl.textContent = item.title;
      const sub = document.createElement('span');
      sub.className = 'search-result-sub';
      sub.textContent = item.sub;
      textCol.append(ttl, sub);

      const chev = createTransitIcon('chevronRight', undefined, 16);
      chev.classList.add('search-result-chevron');
      rowMain.append(iconBadge, textCol, chev);
      btn.append(rowMain);

      btn.addEventListener('click', () => {
        el.classList.add('hidden');
        this.setSheetExpanded(false);
        if (item.kind === 'station') {
          const st = this.stations.find((s) => s.id === item.stationId);
          if (st) this.callbacks.onSelectStation(st, true);
        } else if (item.kind === 'train') {
          this.callbacks.onSelectDepartureTrip(item.tripId, item.routeId);
        } else if (item.kind === 'route') {
          this.callbacks.onRouteFilterChange(item.routeId);
        } else if (item.kind === 'lane') {
          this.callbacks.onSelectBoardLaneById(item.boardCode, item.laneId);
        }
      });
      el.append(btn);
    }

    el.classList.remove('hidden');
  }

  private renderStationList(query: string): void {
    if (!this.stationListEl) return;
    const q = query.trim().toLowerCase();
    const filtered = q
      ? this.stations.filter((s) => s.name.toLowerCase().includes(q) || s.id.toLowerCase().includes(q)).slice(0, 10)
      : this.stations.filter((s) => s.hasBoard).sort((a, b) => b.calls - a.calls);

    this.stationListEl.innerHTML = '';

    if (q && this.latestTrains.length > 0) {
      const matchingTrains = this.latestTrains
        .filter((tr) => tr.trainNumber.toLowerCase().includes(q) || tr.headsign.toLowerCase().includes(q))
        .slice(0, 6);
      for (const tr of matchingTrains) {
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'station-row';
        const left = document.createElement('div');
        left.className = 'station-row-left';
        const name = document.createElement('span');
        name.className = 'station-row-name';
        name.textContent = `KA ${tr.trainNumber} · ${tr.headsign}`;
        left.append(createSquircleIcon('train', ROUTE_COLORS[tr.routeId], 'sm'), name);

        const meta = document.createElement('span');
        meta.className = 'station-row-meta';
        meta.textContent = tr.toStationId;
        row.append(left, meta);
        row.addEventListener('click', () => {
          this.sheetExpanded = false;
          this.sidebarEl.classList.remove('is-expanded');
          this.callbacks.onSelectTrain(tr);
        });
        this.stationListEl.append(row);
      }
    }

    for (const st of filtered) {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'station-row';
      const left = document.createElement('div');
      const name = document.createElement('span');
      name.className = 'station-row-name';
      name.textContent = st.name;
      const dots = document.createElement('span');
      dots.className = 'station-row-dots';
      for (const r of st.routes) {
        const d = document.createElement('span');
        d.className = 'route-dot';
        d.style.background = ROUTE_COLORS[r];
        dots.append(d);
      }
      left.className = 'station-row-left';
      left.append(createSquircleIcon('station', ROUTE_COLORS[st.routes[0] || 'BOGOR'], 'sm'), name, dots);

      const meta = document.createElement('span');
      meta.className = 'station-row-meta';
      meta.textContent = st.id;
      row.append(left, meta);
      row.addEventListener('click', () => {
        this.sheetExpanded = false;
        this.sidebarEl.classList.remove('is-expanded');
        this.callbacks.onSelectStation(st);
      });
      this.stationListEl.append(row);
    }
  }

  private syncRouteFilterUI(): void {
    this.sidebarEl.querySelectorAll<HTMLButtonElement>('.route-card').forEach((card) => {
      card.classList.toggle('is-selected', card.dataset.route === this.routeFilter);
    });
  }
}
