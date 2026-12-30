import { submitJourneyFeedback, type CrowdSnapshot, type CrowdTargetType } from '../data/live-feed.js';
import { getPedestrianTransferById, type WalkStepIcon } from '../data/pedestrian-transfers.js';
import { getRouteMode, ROUTE_COLORS, TRANSIT_MODES, type Locale, type RouteId, type StationInfo, type TransitMode } from '../data/types.js';
import { formatClock, t } from '../lib/i18n.js';
import { createTrainMotionGlyph } from './train-motion-icon.js';
import type { LaneRailModel } from '../schedule/rail-model.js';
import {
  DEFAULT_AUTO_RULES,
  formatRp,
  MAX_SAVED_PRESETS,
  resolveActiveVariantForPreset,
  triggerHaptic,
  type ActiveGuidedSession,
  type JourneyHistoryEntry,
  type JourneyVariant,
  type JourneyVariantOption,
  type PresetAutoRules,
  type PresetIconId,
  type SavedJourneyPreset,
} from '../schedule/journey-planner.js';
import {
  ALL_JOURNEY_MODE_PREFS,
  DEFAULT_JOURNEY_MODE_PREFS,
  getRouteModePref,
  getWibNow,
  type JourneyLeg,
  type JourneyModePref,
  type JourneyOption,
} from '../schedule/transit-queries.js';
import { COMMUNITY_LINKS } from './welcome-modal.js';

export const PRESET_ICON_IDS: readonly PresetIconId[] = ['home', 'work', 'edu', 'flight', 'pin', 'star'] as const;

export const PRESET_ICON_SVGS: Record<PresetIconId, string> = {
  home: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.8V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.8"/></svg>',
  work: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M3 12h18"/></svg>',
  edu: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m2 10 10-5 10 5-10 5-10-5Z"/><path d="M6 12v5c3 2 9 2 12 0v-5"/></svg>',
  flight: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2Z"/></svg>',
  pin: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s-6-5.3-6-10.5a6 6 0 1 1 12 0C18 15.7 12 21 12 21Z"/><circle cx="12" cy="10.5" r="2.2"/></svg>',
  star: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.1 8.3 22 9.3 17 14.1 18.2 21 12 17.7 5.8 21 7 14.1 2 9.3 8.9 8.3 12 2"/></svg>',
};

const PRESET_ICON_COLORS: Record<PresetIconId, { bg: string; fg: string }> = {
  home: { bg: '#DCFCE7', fg: '#15803D' },
  work: { bg: '#FEE2E2', fg: '#B91C1C' },
  edu: { bg: '#FEF3C7', fg: '#B45309' },
  flight: { bg: '#E0E7FF', fg: '#3730A3' },
  pin: { bg: '#F0FDFA', fg: '#0F766E' },
  star: { bg: '#F3E8FF', fg: '#7E22CE' },
};

export function variantLabel(v: JourneyVariant, locale: Locale): string {
  if (v === 'fastest') return locale === 'id' ? 'Tercepat' : 'Fastest';
  if (v === 'cheapest') return locale === 'id' ? 'Termurah' : 'Cheapest';
  return locale === 'id' ? 'Ternyaman' : 'Comfiest';
}

export function modePrefLabel(m: JourneyModePref, locale: Locale): string {
  if (m === 'BASOETTA') return locale === 'id' ? 'KA Bandara' : 'Airport Rail';
  return m;
}

export interface GuidedStepDescriptor {
  kind: 'WAIT_PLATFORM' | 'ON_BOARD' | 'TRANSFER_WALK' | 'ARRIVED';
  legIndex: number;
  transferIndex?: number;
  labelId: string;
  labelEn: string;
}

export function buildGuidedSteps(option: JourneyOption): GuidedStepDescriptor[] {
  const steps: GuidedStepDescriptor[] = [];
  const legs = option.legs;
  const transfers = option.transfers || [];

  for (let i = 0; i < legs.length; i++) {
    steps.push({
      kind: 'WAIT_PLATFORM',
      legIndex: i,
      labelId: i === 0 ? 'Peron' : `Peron ${i + 1}`,
      labelEn: i === 0 ? 'Platform' : `Platform ${i + 1}`,
    });
    steps.push({
      kind: 'ON_BOARD',
      legIndex: i,
      labelId: getRouteModePref(legs[i].routeId) === 'BASOETTA' ? 'KA Bandara' : getRouteModePref(legs[i].routeId),
      labelEn: getRouteModePref(legs[i].routeId) === 'BASOETTA' ? 'Airport' : getRouteModePref(legs[i].routeId),
    });
    if (i < legs.length - 1) {
      const tr = transfers[i];
      steps.push({
        kind: 'TRANSFER_WALK',
        legIndex: i,
        transferIndex: i,
        labelId: tr && tr.walkMin > 0 ? 'Jalan Kaki' : 'Transit',
        labelEn: tr && tr.walkMin > 0 ? 'Walk' : 'Transfer',
      });
    }
  }
  steps.push({
    kind: 'ARRIVED',
    legIndex: Math.max(0, legs.length - 1),
    labelId: 'Tiba',
    labelEn: 'Arrived',
  });
  return steps;
}

export interface JourneyPanelCallbacks {
  getLocale: () => Locale;
  getStations: () => StationInfo[];
  getCrowdSnapshot: () => CrowdSnapshot | null;
  getPresets: () => SavedJourneyPreset[];
  getHistory: () => JourneyHistoryEntry[];
  computeVariants: (
    originId: string,
    destId: string,
    preferredModes: readonly JourneyModePref[],
  ) => JourneyVariantOption[];
  onSavePreset: (preset: SavedJourneyPreset) => void;
  onDeletePreset: (presetId: string) => void;
  onSetPresetDefaultVariant: (presetId: string, variant: JourneyVariant) => void;
  onStartGuidedJourney: (params: {
    source: 'preset' | 'instant';
    preset?: SavedJourneyPreset;
    reversed?: boolean;
    originId: string;
    destId: string;
    variant: JourneyVariant;
    preferredModes: JourneyModePref[];
    option: JourneyOption;
    estimatedFareRp: number;
  }) => void;
  onDeleteHistoryEntry: (entryId: string) => void;
  onClearHistory: () => void;
  onOpenQris: () => void;
  onPreviewJourneyOption?: (option: JourneyOption | null, expandPanel?: boolean) => void;
  getLegIntermediateStops?: (leg: JourneyLeg) => string[];
  getLegStopDetails?: (leg: JourneyLeg) => {
    stops: Array<{ id: string; name: string }>;
    incoming: Array<{
      trainNumber: string;
      departSec: number;
      etaMin: number;
      atStation: boolean;
      headsign: string;
    }>;
  };
}

export type PerjalananSubView =
  | { kind: 'home' }
  | { kind: 'instant'; originId: string; destId: string; preferredModes: JourneyModePref[]; selectedVariant: JourneyVariant }
  | { kind: 'customize'; presetId: string; reversed: boolean; preferredModes: JourneyModePref[]; selectedVariant: JourneyVariant }
  | { kind: 'history'; expandedGroupKey: string | null }
  | { kind: 'history_detail'; entryId: string };

export class JourneyUiController {
  private cb: JourneyPanelCallbacks;
  private subView: PerjalananSubView = { kind: 'home' };
  private wizardBackdrop: HTMLDivElement | null = null;
  private wizardEscCleanup: (() => void) | null = null;
  private hostContainer: HTMLElement | null = null;
  private lastPreviewSig = '';
  private expandedRibbonLegKey: string | null = null;
  private lastRibbonScrollLeft = 0;

  constructor(cb: JourneyPanelCallbacks) {
    this.cb = cb;
  }

  public isRoutePreviewActive(): boolean {
    if (this.subView.kind === 'customize') return true;
    if (this.subView.kind === 'instant') {
      return Boolean(this.subView.originId && this.subView.destId && this.subView.originId !== this.subView.destId);
    }
    return false;
  }

  public clearPreview(): void {
    if (this.lastPreviewSig) {
      this.lastPreviewSig = '';
      this.cb.onPreviewJourneyOption?.(null, false);
    }
  }

  private emitPreview(option: JourneyOption | null, expandPanel = false): void {
    const sig = option ? option.legs.map((l) => `${l.tripId}:${l.fromId}->${l.toId}`).join('|') : '';
    if (sig === this.lastPreviewSig && !expandPanel) return;
    this.lastPreviewSig = sig;
    this.cb.onPreviewJourneyOption?.(option, expandPanel);
  }

  public openInstantView(originId = '', destId = '', preferredModes?: JourneyModePref[]): void {
    this.subView = {
      kind: 'instant',
      originId,
      destId,
      preferredModes: preferredModes && preferredModes.length ? [...preferredModes] : [...DEFAULT_JOURNEY_MODE_PREFS],
      selectedVariant: 'fastest',
    };
    this.rerender();
  }

  public openCustomizePreset(preset: SavedJourneyPreset, reversed = false): void {
    const resolved = resolveActiveVariantForPreset(preset, getWibNow());
    this.subView = {
      kind: 'customize',
      presetId: preset.id,
      reversed,
      preferredModes: [...preset.preferredModes],
      selectedVariant: resolved.variant,
    };
    this.rerender();
  }

  public openHistoryDrawer(): void {
    this.clearPreview();
    this.subView = { kind: 'history', expandedGroupKey: null };
    this.rerender();
  }

  public resetToHome(): void {
    this.clearPreview();
    this.subView = { kind: 'home' };
    this.rerender();
  }

  public rerender(): void {
    if (this.hostContainer) {
      const prevBodyScrollTop =
        this.hostContainer.querySelector<HTMLElement>('.jp-scroll-body')?.scrollTop ?? 0;
      const prevRibbonScrollLeft =
        this.hostContainer.querySelector<HTMLElement>('.jp-ribbon-strip')?.scrollLeft;
      if (prevRibbonScrollLeft !== undefined) {
        this.lastRibbonScrollLeft = prevRibbonScrollLeft;
      }
      this.renderPerjalananTab(this.hostContainer);
      const nextBody = this.hostContainer.querySelector<HTMLElement>('.jp-scroll-body');
      if (nextBody && prevBodyScrollTop > 0) {
        nextBody.scrollTop = prevBodyScrollTop;
      }
      const nextRibbon = this.hostContainer.querySelector<HTMLElement>('.jp-ribbon-strip');
      if (nextRibbon && this.lastRibbonScrollLeft > 0) {
        nextRibbon.scrollLeft = this.lastRibbonScrollLeft;
      }
    }
  }

  public renderPerjalananTab(container: HTMLElement): void {
    this.hostContainer = container;
    container.innerHTML = '';

    if (this.subView.kind === 'instant') {
      this.renderInstantView(container, this.subView);
    } else if (this.subView.kind === 'customize') {
      this.renderCustomizePresetView(container, this.subView);
    } else if (this.subView.kind === 'history') {
      this.renderHistoryView(container, this.subView);
    } else if (this.subView.kind === 'history_detail') {
      this.renderHistoryDetailView(container, this.subView.entryId);
    } else {
      this.renderHomeView(container);
    }
  }

  // ── Screen 01: Saved Presets (max 5) + Wide Instant CTA + Swipe-Up History Handle ──
  private renderHomeView(container: HTMLElement): void {
    const locale = this.cb.getLocale();
    const isId = locale === 'id';
    const presets = this.cb.getPresets();
    const history = this.cb.getHistory();
    const stById = new Map(this.cb.getStations().map((s) => [s.id, s]));
    const wib = getWibNow();

    const wrap = document.createElement('div');
    wrap.className = 'jp-panel-shell jp-home-wrap';

    const scrollBody = document.createElement('div');
    scrollBody.className = 'jp-scroll-body';

    // Section header: RUTE TERSIMPAN (N / 5) + [+ Buat Rute]
    const head = document.createElement('div');
    head.className = 'jp-sec-head';
    const lbl = document.createElement('span');
    lbl.className = 'jp-sec-title';
    lbl.textContent = isId
      ? `RUTE TERSIMPAN (${presets.length} / ${MAX_SAVED_PRESETS})`
      : `SAVED ROUTES (${presets.length} / ${MAX_SAVED_PRESETS})`;
    head.append(lbl);

    if (presets.length < MAX_SAVED_PRESETS) {
      const addBtn = document.createElement('button');
      addBtn.type = 'button';
      addBtn.className = 'jp-pill-cta';
      addBtn.textContent = isId ? '+ Buat Rute' : '+ New Route';
      addBtn.addEventListener('click', () => {
        triggerHaptic('tap');
        this.openPresetWizard();
      });
      head.append(addBtn);
    }
    scrollBody.append(head);

    if (presets.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'jp-empty-card is-hero';
      const plusBox = document.createElement('div');
      plusBox.className = 'jp-empty-plus';
      plusBox.textContent = '+';
      const ttl = document.createElement('div');
      ttl.className = 'jp-empty-title';
      ttl.textContent = isId ? 'Buat Rute Harian Pertamamu' : 'Create Your First Daily Route';
      const sub = document.createElement('div');
      sub.className = 'jp-empty-sub';
      sub.textContent = isId
        ? 'Simpan hingga 5 rute favorit (Kantor, Kampus, Rumah) untuk mulai cepat sekali ketuk.'
        : 'Save up to 5 daily routes (Work, Campus, Home) for 1-tap launch.';
      const createBtn = document.createElement('button');
      createBtn.type = 'button';
      createBtn.className = 'jp-btn-soft';
      createBtn.textContent = isId ? '+ Buat Rute Rutin' : '+ Create Routine Route';
      createBtn.addEventListener('click', () => {
        triggerHaptic('tap');
        this.openPresetWizard();
      });
      empty.append(plusBox, ttl, sub, createBtn);
      scrollBody.append(empty);
    } else {
      const list = document.createElement('div');
      list.className = 'jp-preset-list';

      for (const preset of presets) {
        const origName = stById.get(preset.originId)?.name || preset.originId;
        const destName = stById.get(preset.destId)?.name || preset.destId;
        const resolved = resolveActiveVariantForPreset(preset, wib);
        const variants = this.cb.computeVariants(preset.originId, preset.destId, preset.preferredModes);
        const chosenVar =
          variants.find((v) => v.variant === resolved.variant || v.alsoBadges.includes(resolved.variant)) ||
          variants[0] ||
          null;
        const colors = PRESET_ICON_COLORS[preset.icon] || PRESET_ICON_COLORS.pin;

        const card = document.createElement('div');
        card.className = 'jp-preset-card';

        const top = document.createElement('div');
        top.className = 'jp-preset-top';

        const ico = document.createElement('span');
        ico.className = 'jp-preset-ico';
        ico.style.background = colors.bg;
        ico.style.color = colors.fg;
        ico.innerHTML = PRESET_ICON_SVGS[preset.icon] || PRESET_ICON_SVGS.pin;

        const info = document.createElement('div');
        info.className = 'jp-preset-info';
        const nm = document.createElement('div');
        nm.className = 'jp-preset-name';
        nm.textContent = preset.name;
        const rt = document.createElement('div');
        rt.className = 'jp-preset-route';
        rt.textContent = `${origName} → ${destName}`;
        info.append(nm, rt);

        const etaPill = document.createElement('span');
        etaPill.className = 'jp-eta-badge';
        etaPill.textContent = chosenVar
          ? `~${chosenVar.option.totalDurationMin} ${isId ? 'mnt' : 'min'}`
          : '—';

        top.append(ico, info, etaPill);

        const bot = document.createElement('div');
        bot.className = 'jp-preset-bot';

        const metaTxt = document.createElement('span');
        metaTxt.className = 'jp-preset-meta';
        const modeTxt = preset.preferredModes.map((m) => modePrefLabel(m, locale)).join(' + ');
        metaTxt.textContent = `${modeTxt} · ${variantLabel(resolved.variant, locale)}`;

        const acts = document.createElement('div');
        acts.className = 'jp-preset-acts';

        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'jp-btn-soft';
        editBtn.textContent = isId ? 'Sesuaikan' : 'Customize';
        editBtn.addEventListener('click', () => {
          triggerHaptic('tap');
          this.openCustomizePreset(preset, false);
        });

        const startBtn = document.createElement('button');
        startBtn.type = 'button';
        startBtn.className = 'jp-btn-dark';
        startBtn.textContent = isId ? 'Mulai →' : 'Start →';
        startBtn.disabled = !chosenVar;
        startBtn.addEventListener('click', () => {
          if (!chosenVar) return;
          triggerHaptic('tap');
          this.cb.onStartGuidedJourney({
            source: 'preset',
            preset,
            reversed: false,
            originId: preset.originId,
            destId: preset.destId,
            variant: resolved.variant,
            preferredModes: preset.preferredModes,
            option: chosenVar.option,
            estimatedFareRp: chosenVar.estimatedFareRp,
          });
        });

        acts.append(editBtn, startBtn);
        bot.append(metaTxt, acts);
        card.append(top, bot);
        list.append(card);
      }

      scrollBody.append(list);
    }

    // Sticky Bottom Footer: Wide Instant Journey CTA + Swipe-Up/Tap Journey History Handle
    const dock = document.createElement('div');
    dock.className = 'jp-sticky-footer jp-bottom-dock';

    const instantBtn = document.createElement('button');
    instantBtn.type = 'button';
    instantBtn.className = 'jp-instant-wide-btn';
    instantBtn.textContent = isId ? 'Mulai Perjalanan Cepat →' : 'Start Instant Journey →';
    instantBtn.addEventListener('click', () => {
      triggerHaptic('tap');
      this.openInstantView();
    });

    const histHandle = document.createElement('button');
    histHandle.type = 'button';
    histHandle.className = 'jp-history-pull';
    const hLbl = document.createElement('span');
    hLbl.className = 'jp-history-pull-text';
    hLbl.textContent = isId
      ? `⌃ Riwayat Perjalanan (${history.length})`
      : `⌃ Journey History (${history.length})`;
    histHandle.append(hLbl);

    // Support both tap AND swipe-up on mobile!
    let touchStartY = 0;
    histHandle.addEventListener(
      'touchstart',
      (e) => {
        touchStartY = e.touches[0]?.clientY ?? 0;
      },
      { passive: true },
    );
    histHandle.addEventListener(
      'touchend',
      (e) => {
        const endY = e.changedTouches[0]?.clientY ?? touchStartY;
        if (touchStartY - endY > 18) {
          triggerHaptic('tap');
          this.openHistoryDrawer();
        }
      },
      { passive: true },
    );
    histHandle.addEventListener('click', () => {
      triggerHaptic('tap');
      this.openHistoryDrawer();
    });

    dock.append(instantBtn, histHandle);
    wrap.append(scrollBody, dock);
    container.append(wrap);
  }

  // ── Screen 06: Instant Travel Composer ──
  private renderInstantView(
    container: HTMLElement,
    state: Extract<PerjalananSubView, { kind: 'instant' }>,
  ): void {
    const locale = this.cb.getLocale();
    const isId = locale === 'id';
    const stations = this.cb.getStations();

    const wrap = document.createElement('div');
    wrap.className = 'jp-panel-shell jp-sub-wrap';

    const scrollBody = document.createElement('div');
    scrollBody.className = 'jp-scroll-body';

    const nav = document.createElement('div');
    nav.className = 'jp-sub-nav';
    const back = document.createElement('button');
    back.type = 'button';
    back.className = 'jp-back-link';
    back.textContent = isId ? '← Kembali' : '← Back';
    back.addEventListener('click', () => this.resetToHome());
    const badge = document.createElement('span');
    badge.className = 'jp-tag-neutral';
    badge.textContent = isId ? 'Perjalanan Cepat' : 'Instant Journey';
    nav.append(back, badge);
    scrollBody.append(nav);

    const card = document.createElement('div');
    card.className = 'jp-form-card';

    const origSelect = this.makeStationSelect(
      stations,
      state.originId,
      isId ? 'Pilih stasiun asal...' : 'Select origin station...',
      (id) => {
        state.originId = id;
        this.rerender();
      },
    );
    const destSelect = this.makeStationSelect(
      stations,
      state.destId,
      isId ? 'Pilih stasiun tujuan...' : 'Select destination station...',
      (id) => {
        state.destId = id;
        this.rerender();
      },
    );

    const swapBtn = document.createElement('button');
    swapBtn.type = 'button';
    swapBtn.className = 'jp-swap-mini';
    swapBtn.textContent = isId ? '⇅ Balik' : '⇅ Swap';
    swapBtn.addEventListener('click', () => {
      const tmp = state.originId;
      state.originId = state.destId;
      state.destId = tmp;
      triggerHaptic('tap');
      this.rerender();
    });

    const ioHead = document.createElement('div');
    ioHead.className = 'jp-sec-head';
    const ioLbl = document.createElement('span');
    ioLbl.className = 'jp-field-label';
    ioLbl.textContent = isId ? 'Stasiun Asal & Tujuan' : 'Origin & Destination';
    ioHead.append(ioLbl, swapBtn);

    const modeRow = this.makeModePrefChips(state.preferredModes, locale, (next) => {
      state.preferredModes = next;
      this.rerender();
    });

    card.append(ioHead, origSelect, destSelect, modeRow);
    scrollBody.append(card);

    let footerEl: HTMLDivElement | null = null;
    if (state.originId && state.destId && state.originId !== state.destId) {
      const variants = this.cb.computeVariants(state.originId, state.destId, state.preferredModes);
      if (variants.length === 0) {
        const none = document.createElement('div');
        none.className = 'jp-empty-card';
        none.textContent = isId
          ? 'Belum ditemukan rute terjadwal saat ini untuk pasangan stasiun ini.'
          : 'No scheduled route found right now for this station pair.';
        scrollBody.append(none);
      } else {
        if (!variants.some((v) => v.variant === state.selectedVariant)) {
          state.selectedVariant = variants[0].variant;
        }
        const varList = this.buildVariantCards(variants, state.selectedVariant, null, locale, (v) => {
          state.selectedVariant = v;
          this.rerender();
        });
        scrollBody.append(varList);

        const activeOpt = variants.find((v) => v.variant === state.selectedVariant) || variants[0];
        // Render Case 3 Flex-Cell Route Overview Ribbon directly under variant cards!
        scrollBody.append(this.buildRouteOverviewRibbon(activeOpt.option, locale));
        // Live-preview the selected route on the map and keep the mobile panel expanded!
        this.emitPreview(activeOpt.option, true);
        footerEl = document.createElement('div');
        footerEl.className = 'jp-sticky-footer';
        const actRow = document.createElement('div');
        actRow.className = 'jp-dual-cta';

        if (this.cb.getPresets().length < MAX_SAVED_PRESETS) {
          const saveBtn = document.createElement('button');
          saveBtn.type = 'button';
          saveBtn.className = 'jp-btn-soft';
          saveBtn.textContent = isId ? '+ Simpan Preset' : '+ Save Preset';
          saveBtn.addEventListener('click', () => {
            this.openPresetWizard({
              originId: state.originId,
              destId: state.destId,
              preferredModes: state.preferredModes,
              defaultVariant: state.selectedVariant,
            });
          });
          actRow.append(saveBtn);
        }

        const goBtn = document.createElement('button');
        goBtn.type = 'button';
        goBtn.className = 'jp-instant-wide-btn jp-grow';
        goBtn.textContent = isId ? 'Mulai Panduan Sekarang →' : 'Start Guide Now →';
        goBtn.addEventListener('click', () => {
          triggerHaptic('tap');
          this.cb.onStartGuidedJourney({
            source: 'instant',
            originId: state.originId,
            destId: state.destId,
            variant: activeOpt.variant,
            preferredModes: state.preferredModes,
            option: activeOpt.option,
            estimatedFareRp: activeOpt.estimatedFareRp,
          });
        });
        actRow.append(goBtn);
        footerEl.append(actRow);
      }
    }

    wrap.append(scrollBody);
    if (footerEl) wrap.append(footerEl);
    container.append(wrap);
  }

  // ── Screen 08: Customize Preset for This Trip Only + Swipe/Star Default Pinning ──
  private renderCustomizePresetView(
    container: HTMLElement,
    state: Extract<PerjalananSubView, { kind: 'customize' }>,
  ): void {
    const locale = this.cb.getLocale();
    const isId = locale === 'id';
    const preset = this.cb.getPresets().find((p) => p.id === state.presetId);
    if (!preset) {
      this.resetToHome();
      return;
    }

    const stById = new Map(this.cb.getStations().map((s) => [s.id, s]));
    const origId = state.reversed ? preset.destId : preset.originId;
    const destId = state.reversed ? preset.originId : preset.destId;

    const wrap = document.createElement('div');
    wrap.className = 'jp-panel-shell jp-sub-wrap';

    const scrollBody = document.createElement('div');
    scrollBody.className = 'jp-scroll-body';

    const nav = document.createElement('div');
    nav.className = 'jp-sub-nav';
    const back = document.createElement('button');
    back.type = 'button';
    back.className = 'jp-back-link';
    back.textContent = isId ? '← Kembali' : '← Back';
    back.addEventListener('click', () => this.resetToHome());

    const navRight = document.createElement('div');
    navRight.className = 'jp-preset-acts';
    const revBtn = document.createElement('button');
    revBtn.type = 'button';
    revBtn.className = 'jp-btn-soft';
    revBtn.textContent = isId ? 'Balik Arah' : 'Reverse';
    revBtn.addEventListener('click', () => {
      state.reversed = !state.reversed;
      triggerHaptic('tap');
      this.rerender();
    });
    const editPresetBtn = document.createElement('button');
    editPresetBtn.type = 'button';
    editPresetBtn.className = 'jp-btn-soft';
    editPresetBtn.textContent = isId ? 'Edit Preset' : 'Edit Preset';
    editPresetBtn.addEventListener('click', () => this.openPresetWizard(preset));
    navRight.append(revBtn, editPresetBtn);
    nav.append(back, navRight);
    scrollBody.append(nav);

    const titleBox = document.createElement('div');
    titleBox.className = 'jp-cust-head';
    titleBox.innerHTML = `<div class="jp-cust-kicker">${
      isId ? `PRESET · ${preset.name.toUpperCase()}` : `PRESET · ${preset.name.toUpperCase()}`
    }</div><div class="jp-cust-title">${stById.get(origId)?.name || origId} → ${
      stById.get(destId)?.name || destId
    }</div><div class="jp-oneoff-banner">${
      isId
        ? 'Mode Sekali Pakai — default tersimpan tidak berubah. Geser kartu / ketuk ★ untuk ganti default.'
        : 'One-off mode — saved default stays untouched. Swipe card / tap ★ to change default.'
    }</div>`;
    scrollBody.append(titleBox);

    const modeRow = this.makeModePrefChips(state.preferredModes, locale, (next) => {
      state.preferredModes = next;
      this.rerender();
    });
    scrollBody.append(modeRow);

    let footerEl: HTMLDivElement | null = null;
    const variants = this.cb.computeVariants(origId, destId, state.preferredModes);
    if (variants.length > 0) {
      if (!variants.some((v) => v.variant === state.selectedVariant)) {
        state.selectedVariant = variants[0].variant;
      }
      const varList = this.buildVariantCards(
        variants,
        state.selectedVariant,
        preset.defaultVariant,
        locale,
        (v) => {
          state.selectedVariant = v;
          this.rerender();
        },
        (pinVariant) => {
          triggerHaptic('pin');
          this.cb.onSetPresetDefaultVariant(preset.id, pinVariant);
          this.rerender();
        },
      );
      scrollBody.append(varList);

      const activeOpt = variants.find((v) => v.variant === state.selectedVariant) || variants[0];
      // Render Case 3 Flex-Cell Route Overview Ribbon directly under variant cards!
      scrollBody.append(this.buildRouteOverviewRibbon(activeOpt.option, locale));
      // Live-preview the preset route on the map right before starting!
      this.emitPreview(activeOpt.option, true);
      footerEl = document.createElement('div');
      footerEl.className = 'jp-sticky-footer';
      const hint = document.createElement('div');
      hint.className = 'jp-fare-hint is-center';
      hint.textContent = isId
        ? 'Estimasi tarif referensi · perubahan tidak mengubah default'
        : 'Reference fare estimate · changes will not alter default';
      const startBtn = document.createElement('button');
      startBtn.type = 'button';
      startBtn.className = 'jp-instant-wide-btn';
      startBtn.textContent = isId
        ? `Mulai Tanpa Ubah Default (${variantLabel(activeOpt.variant, locale)}) →`
        : `Start This Trip (${variantLabel(activeOpt.variant, locale)}) →`;
      startBtn.addEventListener('click', () => {
        triggerHaptic('tap');
        this.cb.onStartGuidedJourney({
          source: 'preset',
          preset,
          reversed: state.reversed,
          originId: origId,
          destId: destId,
          variant: activeOpt.variant,
          preferredModes: state.preferredModes,
          option: activeOpt.option,
          estimatedFareRp: activeOpt.estimatedFareRp,
        });
      });
      footerEl.append(hint, startBtn);
    }

    wrap.append(scrollBody);
    if (footerEl) wrap.append(footerEl);
    container.append(wrap);
  }

  // ── Screen 09: Grouped Journey History (by Preset + Sekali Jalan) ──
  private renderHistoryView(
    container: HTMLElement,
    state: Extract<PerjalananSubView, { kind: 'history' }>,
  ): void {
    const locale = this.cb.getLocale();
    const isId = locale === 'id';
    const history = this.cb.getHistory();

    const wrap = document.createElement('div');
    wrap.className = 'jp-panel-shell jp-sub-wrap';
    const scrollBody = document.createElement('div');
    scrollBody.className = 'jp-scroll-body';

    const nav = document.createElement('div');
    nav.className = 'jp-sub-nav';
    const back = document.createElement('button');
    back.type = 'button';
    back.className = 'jp-back-link';
    back.textContent = isId ? '← Kembali' : '← Back';
    back.addEventListener('click', () => this.resetToHome());
    nav.append(back);

    if (history.length > 0) {
      const clearBtn = document.createElement('button');
      clearBtn.type = 'button';
      clearBtn.className = 'jp-danger-link';
      clearBtn.textContent = isId ? 'Hapus semua' : 'Clear all';
      clearBtn.addEventListener('click', () => {
        this.cb.onClearHistory();
        this.rerender();
      });
      nav.append(clearBtn);
    }
    scrollBody.append(nav);

    const title = document.createElement('div');
    title.className = 'jp-sec-title';
    title.textContent = isId ? 'RIWAYAT PERJALANAN' : 'JOURNEY HISTORY';
    scrollBody.append(title);

    if (history.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'jp-empty-card';
      empty.textContent = isId
        ? 'Belum ada riwayat perjalanan. Mulai panduan dari Preset atau Perjalanan Cepat untuk mencatat riwayat.'
        : 'No journeys recorded yet. Start any Preset or Instant Journey to see it here.';
      scrollBody.append(empty);
      wrap.append(scrollBody);
      container.append(wrap);
      return;
    }

    // Group entries by presetId (or 'instant')
    const groups = new Map<
      string,
      { key: string; title: string; subtitle: string; icon: PresetIconId; entries: JourneyHistoryEntry[] }
    >();
    for (const e of history) {
      const key = e.source === 'preset' && e.presetId ? `preset:${e.presetId}` : 'instant';
      if (!groups.has(key)) {
        groups.set(key, {
          key,
          title:
            key === 'instant'
              ? isId
                ? 'Sekali Jalan (Instant)'
                : 'Instant Journeys'
              : e.presetName || 'Preset',
          subtitle: key === 'instant' ? '' : `${e.originName} → ${e.destName}`,
          icon: e.presetIcon || 'pin',
          entries: [],
        });
      }
      groups.get(key)!.entries.push(e);
    }

    // Auto-expand first group if none explicitly selected
    const groupList = [...groups.values()];
    if (state.expandedGroupKey === null && groupList.length > 0) {
      state.expandedGroupKey = groupList[0].key;
    }

    for (const grp of groupList) {
      const expanded = state.expandedGroupKey === grp.key;
      const box = document.createElement('div');
      box.className = 'jp-hist-group';

      const gHead = document.createElement('button');
      gHead.type = 'button';
      gHead.className = 'jp-hist-group-head';
      const colors = PRESET_ICON_COLORS[grp.icon] || PRESET_ICON_COLORS.pin;

      const left = document.createElement('div');
      left.className = 'jp-hist-group-left';
      const ico = document.createElement('span');
      ico.className = 'jp-preset-ico is-sm';
      ico.style.background = colors.bg;
      ico.style.color = colors.fg;
      ico.innerHTML = PRESET_ICON_SVGS[grp.icon];

      const txt = document.createElement('div');
      txt.className = 'jp-preset-info';
      const nm = document.createElement('div');
      nm.className = 'jp-preset-name';
      nm.textContent = grp.title;
      const sb = document.createElement('div');
      sb.className = 'jp-preset-route';
      sb.textContent = grp.subtitle ? `${grp.subtitle} · ${grp.entries.length}x` : `${grp.entries.length}x`;
      txt.append(nm, sb);
      left.append(ico, txt);

      const tog = document.createElement('span');
      tog.className = 'jp-eta-badge';
      tog.textContent = expanded ? (isId ? 'Tutup ▴' : 'Hide ▴') : isId ? 'Lihat ▾' : 'Show ▾';

      gHead.append(left, tog);
      gHead.addEventListener('click', () => {
        state.expandedGroupKey = expanded ? '' : grp.key;
        this.rerender();
      });
      box.append(gHead);

      if (expanded) {
        const items = document.createElement('div');
        items.className = 'jp-hist-items';
        for (const entry of grp.entries) {
          const row = document.createElement('button');
          row.type = 'button';
          row.className = 'jp-hist-row';

          const rLeft = document.createElement('div');
          rLeft.className = 'jp-hist-row-left';
          const dt = new Date(entry.startedAtMs);
          const timeStr = `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
          const dateStr = dt.toLocaleDateString(isId ? 'id-ID' : 'en-US', { day: 'numeric', month: 'short' });
          const rTitle = document.createElement('div');
          rTitle.className = 'jp-hist-row-title';
          rTitle.textContent = `${dateStr} ${timeStr} · ${variantLabel(entry.variant, locale)}`;
          const rSub = document.createElement('div');
          rSub.className = 'jp-hist-row-sub';
          rSub.textContent =
            grp.key === 'instant'
              ? `${entry.originName} → ${entry.destName}`
              : `${entry.totalDurationMin} ${isId ? 'mnt' : 'min'}${entry.reversed ? (isId ? ' · Rute Pulang' : ' · Return') : ''}`;
          rLeft.append(rTitle, rSub);

          const rRight = document.createElement('div');
          rRight.className = 'jp-hist-row-right';
          const fare = document.createElement('span');
          fare.className = 'jp-fare-txt';
          fare.textContent = formatRp(entry.estimatedFareRp);
          const det = document.createElement('span');
          det.className = 'jp-detail-link';
          det.textContent = isId ? 'Detail ›' : 'Details ›';
          rRight.append(fare, det);

          row.append(rLeft, rRight);
          row.addEventListener('click', () => {
            this.subView = { kind: 'history_detail', entryId: entry.id };
            this.rerender();
          });
          items.append(row);
        }
        box.append(items);
      }

      scrollBody.append(box);
    }

    wrap.append(scrollBody);
    container.append(wrap);
  }

  // ── Screen 10: Detailed History View (+ Save Instant Trip to Preset) ──
  private renderHistoryDetailView(container: HTMLElement, entryId: string): void {
    const locale = this.cb.getLocale();
    const isId = locale === 'id';
    const entry = this.cb.getHistory().find((e) => e.id === entryId);
    if (!entry) {
      this.openHistoryDrawer();
      return;
    }

    const wrap = document.createElement('div');
    wrap.className = 'jp-panel-shell jp-sub-wrap';

    const scrollBody = document.createElement('div');
    scrollBody.className = 'jp-scroll-body';

    const nav = document.createElement('div');
    nav.className = 'jp-sub-nav';
    const back = document.createElement('button');
    back.type = 'button';
    back.className = 'jp-back-link';
    back.textContent = isId ? '← Riwayat' : '← History';
    back.addEventListener('click', () => this.openHistoryDrawer());

    const tag = document.createElement('span');
    tag.className = 'jp-tag-neutral';
    tag.textContent =
      entry.source === 'preset' ? entry.presetName || 'Preset' : isId ? 'Sekali Jalan' : 'Instant';
    nav.append(back, tag);
    scrollBody.append(nav);

    const head = document.createElement('div');
    head.className = 'jp-cust-head';
    const dt = new Date(entry.startedAtMs);
    head.innerHTML = `<div class="jp-cust-title">${entry.originName} → ${entry.destName}</div><div class="jp-cust-note">${dt.toLocaleDateString(
      isId ? 'id-ID' : 'en-US',
      { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' },
    )} · ${variantLabel(entry.variant, locale)}</div>`;
    scrollBody.append(head);

    const stats = document.createElement('div');
    stats.className = 'jp-stats-row';
    const trCount = Math.max(0, entry.legs.length - 1);
    for (const [val, lbl] of [
      [`${entry.totalDurationMin} ${isId ? 'mnt' : 'min'}`, isId ? 'Durasi' : 'Duration'],
      [formatRp(entry.estimatedFareRp), isId ? 'Est. Tarif' : 'Ref. Fare'],
      [`${trCount}x`, 'Transit'],
    ]) {
      const box = document.createElement('div');
      box.className = 'jp-stat-box';
      box.innerHTML = `<strong>${val}</strong><span>${lbl}</span>`;
      stats.append(box);
    }
    scrollBody.append(stats);

    // Leg-by-leg breakdown with route-colored tinted pills
    const legsCard = document.createElement('div');
    legsCard.className = 'jp-form-card';
    const lHead = document.createElement('div');
    lHead.className = 'jp-sec-title';
    lHead.textContent = isId ? 'RINCIAN SEGMEN PERJALANAN' : 'JOURNEY SEGMENTS';
    legsCard.append(lHead);

    const str = t(locale);
    entry.legs.forEach((leg, idx) => {
      const row = document.createElement('div');
      row.className = 'jp-leg-row';
      row.style.setProperty('--g-accent', ROUTE_COLORS[leg.routeId]);
      const badge = document.createElement('span');
      badge.className = 'jp-leg-badge';
      badge.style.background = ROUTE_COLORS[leg.routeId];
      badge.textContent = modePrefLabel(getRouteModePref(leg.routeId), locale);

      const txt = document.createElement('div');
      txt.className = 'jp-leg-txt';
      txt.innerHTML = `<strong>${str.routes[leg.routeId]} · KA ${leg.trainNumber}</strong><span>${
        leg.fromName
      } (${formatClock(leg.departSec).slice(0, 5)}) → ${leg.toName} (${formatClock(leg.arriveSec).slice(
        0,
        5,
      )})</span>`;
      row.append(badge, txt);
      legsCard.append(row);

      const tr = entry.transfers[idx];
      if (tr) {
        const tRow = document.createElement('div');
        tRow.className = 'jp-leg-row is-walk';
        const wBadge = document.createElement('span');
        wBadge.className = 'jp-leg-badge is-walk';
        wBadge.textContent = tr.walkMin > 0 ? (isId ? 'JALAN' : 'WALK') : 'TRANSIT';
        const wTxt = document.createElement('div');
        wTxt.className = 'jp-leg-txt';
        const wName =
          (isId ? tr.pedestrianNameId : tr.pedestrianNameEn) ||
          (tr.fromStationId === tr.toStationId ? tr.fromStationName : `${tr.fromStationName} → ${tr.toStationName}`);
        wTxt.innerHTML = `<strong>${wName}</strong><span>${
          tr.walkMin > 0 ? `~${tr.walkMin} ${isId ? 'mnt jalan' : 'min walk'} · ` : ''
        }${isId ? 'tunggu' : 'wait'} ~${tr.waitMin} ${isId ? 'mnt' : 'min'}</span>`;
        tRow.append(wBadge, wTxt);
        legsCard.append(tRow);
      }
    });
    scrollBody.append(legsCard);

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'jp-danger-link is-center';
    delBtn.textContent = isId ? 'Hapus entri ini' : 'Delete this entry';
    delBtn.addEventListener('click', () => {
      this.cb.onDeleteHistoryEntry(entry.id);
      this.openHistoryDrawer();
    });
    scrollBody.append(delBtn);

    // Sticky bottom footer: [+ Simpan Preset] (for instant) + [Ulangi Rute →]
    const footer = document.createElement('div');
    footer.className = 'jp-sticky-footer';
    const actRow = document.createElement('div');
    actRow.className = 'jp-dual-cta';

    if (entry.source === 'instant' && this.cb.getPresets().length < MAX_SAVED_PRESETS) {
      const pBtn = document.createElement('button');
      pBtn.type = 'button';
      pBtn.className = 'jp-btn-soft';
      pBtn.textContent = isId ? '+ Simpan Preset' : '+ Save Preset';
      pBtn.addEventListener('click', () => {
        this.openPresetWizard({
          originId: entry.originId,
          destId: entry.destId,
          preferredModes: entry.preferredModes,
          defaultVariant: entry.variant,
        });
      });
      actRow.append(pBtn);
    }

    const repeatBtn = document.createElement('button');
    repeatBtn.type = 'button';
    repeatBtn.className = 'jp-instant-wide-btn jp-grow';
    repeatBtn.textContent = isId ? 'Ulangi Rute →' : 'Repeat Route →';
    repeatBtn.addEventListener('click', () => {
      const variants = this.cb.computeVariants(entry.originId, entry.destId, entry.preferredModes);
      const pick =
        variants.find((v) => v.variant === entry.variant || v.alsoBadges.includes(entry.variant)) || variants[0];
      if (!pick) return;
      triggerHaptic('tap');
      const preset = entry.presetId ? this.cb.getPresets().find((p) => p.id === entry.presetId) : undefined;
      this.cb.onStartGuidedJourney({
        source: entry.source,
        preset,
        reversed: entry.reversed,
        originId: entry.originId,
        destId: entry.destId,
        variant: pick.variant,
        preferredModes: entry.preferredModes,
        option: pick.option,
        estimatedFareRp: pick.estimatedFareRp,
      });
    });
    actRow.append(repeatBtn);
    footer.append(actRow);

    wrap.append(scrollBody, footer);
    container.append(wrap);
  }

  // ── Screen 07: Travel Setup Wizard Modal (Create / Edit Preset) ──
  public openPresetWizard(initial?: Partial<SavedJourneyPreset>): void {
    this.closeWizard();
    const locale = this.cb.getLocale();
    const isId = locale === 'id';
    const stations = this.cb.getStations();
    const isEdit = Boolean(initial?.id);

    let draftName = initial?.name || '';
    let draftIcon: PresetIconId = initial?.icon || 'work';
    let draftOrig = initial?.originId || '';
    let draftDest = initial?.destId || '';
    let draftModes: JourneyModePref[] =
      initial?.preferredModes && initial.preferredModes.length
        ? [...initial.preferredModes]
        : [...DEFAULT_JOURNEY_MODE_PREFS];
    let draftVariant: JourneyVariant = initial?.defaultVariant || 'fastest';
    let draftAutoEnabled = Boolean(initial?.autoRulesEnabled);
    let draftAutoRules: PresetAutoRules = { ...(initial?.autoRules || DEFAULT_AUTO_RULES) };

    const backdrop = document.createElement('div');
    backdrop.className = 'welcome-backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) this.closeWizard();
    });
    this.wizardBackdrop = backdrop;

    const renderModal = () => {
      backdrop.innerHTML = '';
      const card = document.createElement('div');
      card.className = 'welcome-card has-sticky-footer';

      const body = document.createElement('div');
      body.className = 'welcome-scroll-body';

      const head = document.createElement('div');
      head.className = 'jp-sec-head';
      const hLeft = document.createElement('div');
      const kicker = document.createElement('div');
      kicker.className = 'jp-cust-kicker';
      kicker.textContent = isEdit
        ? isId
          ? 'EDIT PRESET'
          : 'EDIT PRESET'
        : isId
          ? `PRESET BARU (${this.cb.getPresets().length + 1} / ${MAX_SAVED_PRESETS})`
          : `NEW PRESET (${this.cb.getPresets().length + 1} / ${MAX_SAVED_PRESETS})`;
      const ttl = document.createElement('h2');
      ttl.className = 'welcome-title';
      ttl.textContent = isId ? 'Atur Rute Rutin' : 'Set Up Commute Preset';
      hLeft.append(kicker, ttl);

      const xBtn = document.createElement('button');
      xBtn.type = 'button';
      xBtn.className = 'callout-close';
      xBtn.textContent = '×';
      xBtn.addEventListener('click', () => this.closeWizard());
      head.append(hLeft, xBtn);
      body.append(head);

      // 1. Name & Generic SVG Icon
      const sec1 = document.createElement('div');
      sec1.className = 'jp-wiz-sec';
      const l1 = document.createElement('div');
      l1.className = 'jp-field-label';
      l1.textContent = isId ? '1. Nama & Ikon' : '1. Name & Icon';
      const nameInput = document.createElement('input');
      nameInput.type = 'text';
      nameInput.className = 'jp-text-input';
      nameInput.maxLength = 28;
      nameInput.placeholder = isId ? 'Mis. Kantor, Kampus, Bandara...' : 'e.g. Work, Campus, Airport...';
      nameInput.value = draftName;
      nameInput.addEventListener('input', () => {
        draftName = nameInput.value;
      });

      const icoRow = document.createElement('div');
      icoRow.className = 'jp-icon-picker';
      for (const ic of PRESET_ICON_IDS) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `jp-icon-tile${draftIcon === ic ? ' is-selected' : ''}`;
        b.innerHTML = PRESET_ICON_SVGS[ic];
        b.addEventListener('click', () => {
          draftIcon = ic;
          triggerHaptic('tap');
          renderModal();
        });
        icoRow.append(b);
      }
      sec1.append(l1, nameInput, icoRow);
      body.append(sec1);

      // 2. Origin & Destination
      const sec2 = document.createElement('div');
      sec2.className = 'jp-wiz-sec';
      const l2 = document.createElement('div');
      l2.className = 'jp-field-label';
      l2.textContent = isId ? '2. Stasiun Asal & Tujuan' : '2. Origin & Destination';
      sec2.append(
        l2,
        this.makeStationSelect(stations, draftOrig, isId ? 'Stasiun asal...' : 'Origin station...', (id) => {
          draftOrig = id;
          renderModal();
        }),
        this.makeStationSelect(stations, draftDest, isId ? 'Stasiun tujuan...' : 'Destination station...', (id) => {
          draftDest = id;
          renderModal();
        }),
      );
      body.append(sec2);

      // 3. Mode Preferences & Default Variant
      const sec3 = document.createElement('div');
      sec3.className = 'jp-wiz-sec';
      const l3 = document.createElement('div');
      l3.className = 'jp-field-label';
      l3.textContent = isId ? '3. Preferensi Moda & Varian Default' : '3. Mode Preference & Default Variant';
      sec3.append(
        l3,
        this.makeModePrefChips(draftModes, locale, (next) => {
          draftModes = next;
          renderModal();
        }),
      );

      const vRow = document.createElement('div');
      vRow.className = 'jp-prio-row';
      for (const v of ['fastest', 'cheapest', 'comfiest'] as const) {
        const vb = document.createElement('button');
        vb.type = 'button';
        vb.className = `jp-prio-chip${draftVariant === v ? ' is-active' : ''}`;
        vb.textContent = variantLabel(v, locale);
        vb.addEventListener('click', () => {
          draftVariant = v;
          triggerHaptic('tap');
          renderModal();
        });
        vRow.append(vb);
      }
      sec3.append(vRow);
      body.append(sec3);

      // Optional Advanced Auto Rules (collapsed unless enabled)
      const advWrap = document.createElement('div');
      advWrap.className = 'jp-adv-box';
      const advToggle = document.createElement('label');
      advToggle.className = 'jp-adv-head';
      const advTxt = document.createElement('span');
      advTxt.textContent = isId ? 'Aturan Otomatis per Hari/Jam (Opsional)' : 'Day/Time Auto Rules (Optional)';
      const advInp = document.createElement('input');
      advInp.type = 'checkbox';
      advInp.className = 'sim-toggle-input';
      advInp.checked = draftAutoEnabled;
      advInp.addEventListener('change', () => {
        draftAutoEnabled = advInp.checked;
        renderModal();
      });
      const advSw = document.createElement('span');
      advSw.className = 'sim-toggle-switch';
      advToggle.append(advTxt, advInp, advSw);
      advWrap.append(advToggle);

      if (draftAutoEnabled) {
        const slots: Array<{ key: keyof PresetAutoRules; label: string }> = [
          { key: 'weekdayMorning', label: isId ? 'Sen–Jum · 06:00–10:00' : 'Mon–Fri · 06:00–10:00' },
          { key: 'weekdayEvening', label: isId ? 'Sen–Jum · 16:00–20:00' : 'Mon–Fri · 16:00–20:00' },
          { key: 'weekend', label: isId ? 'Sabtu–Minggu' : 'Sat–Sun' },
        ];
        for (const sl of slots) {
          const r = document.createElement('div');
          r.className = 'jp-rule-row';
          const rl = document.createElement('span');
          rl.textContent = sl.label;
          const seg = document.createElement('div');
          seg.className = 'jp-rule-seg';
          for (const v of ['fastest', 'cheapest', 'comfiest'] as const) {
            const vb = document.createElement('button');
            vb.type = 'button';
            vb.className = `jp-rule-btn${draftAutoRules[sl.key] === v ? ' is-active' : ''}`;
            vb.textContent = variantLabel(v, locale);
            vb.addEventListener('click', () => {
              draftAutoRules[sl.key] = v;
              triggerHaptic('tap');
              renderModal();
            });
            seg.append(vb);
          }
          r.append(rl, seg);
          advWrap.append(r);
        }
      }
      body.append(advWrap);

      // Live route preview
      if (draftOrig && draftDest && draftOrig !== draftDest) {
        const previewVars = this.cb.computeVariants(draftOrig, draftDest, draftModes);
        const best = previewVars.find((v) => v.variant === draftVariant) || previewVars[0];
        if (best) {
          const prev = document.createElement('div');
          prev.className = 'jp-preview-box';
          prev.innerHTML = `<strong>${
            isId ? 'ESTIMASI RUTE' : 'ROUTE PREVIEW'
          } · ~${best.option.totalDurationMin} ${isId ? 'MNT' : 'MIN'} · ${formatRp(
            best.estimatedFareRp,
          )}</strong><span>${isId ? best.summaryId : best.summaryEn}</span>`;
          body.append(prev);
        }
      }

      // Pinned Footer
      const footer = document.createElement('div');
      footer.className = 'welcome-footer';
      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'jp-btn-soft';
      cancelBtn.textContent = isId ? 'Batal' : 'Cancel';
      cancelBtn.addEventListener('click', () => this.closeWizard());

      if (isEdit && initial?.id) {
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'jp-danger-link';
        delBtn.textContent = isId ? 'Hapus' : 'Delete';
        delBtn.addEventListener('click', () => {
          this.cb.onDeletePreset(initial.id!);
          this.closeWizard();
          this.resetToHome();
        });
        footer.append(delBtn);
      }

      const saveBtn = document.createElement('button');
      saveBtn.type = 'button';
      saveBtn.className = 'welcome-close-btn';
      const canSave = Boolean(draftOrig && draftDest && draftOrig !== draftDest);
      saveBtn.disabled = !canSave;
      saveBtn.textContent = isEdit
        ? isId
          ? 'Simpan Perubahan'
          : 'Save Changes'
        : isId
          ? `Simpan Preset (${this.cb.getPresets().length + 1}/${MAX_SAVED_PRESETS})`
          : `Save Preset (${this.cb.getPresets().length + 1}/${MAX_SAVED_PRESETS})`;
      saveBtn.addEventListener('click', () => {
        if (!canSave) return;
        const stById = new Map(stations.map((s) => [s.id, s]));
        const fallbackName = stById.get(draftDest)?.name || draftDest;
        const saved: SavedJourneyPreset = {
          id: initial?.id || `preset-${Date.now()}`,
          name: draftName.trim() || fallbackName,
          icon: draftIcon,
          originId: draftOrig,
          destId: draftDest,
          preferredModes: draftModes,
          defaultVariant: draftVariant,
          autoRulesEnabled: draftAutoEnabled,
          autoRules: draftAutoRules,
          createdAtMs: initial?.createdAtMs || Date.now(),
        };
        triggerHaptic('pin');
        this.cb.onSavePreset(saved);
        this.closeWizard();
        this.resetToHome();
      });

      footer.append(cancelBtn, saveBtn);
      card.append(body, footer);
      backdrop.append(card);
    };

    document.body.append(backdrop);
    const onWizKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') this.closeWizard();
    };
    document.addEventListener('keydown', onWizKey);
    this.wizardEscCleanup = () => document.removeEventListener('keydown', onWizKey);
    renderModal();
  }

  public closeWizard(): void {
    if (this.wizardEscCleanup) {
      this.wizardEscCleanup();
      this.wizardEscCleanup = null;
    }
    if (this.wizardBackdrop) {
      this.wizardBackdrop.remove();
      this.wizardBackdrop = null;
    }
  }

  private makeModeShapeBadge(routeId: RouteId): HTMLSpanElement {
    const mode = getRouteMode(routeId);
    const color = ROUTE_COLORS[routeId] || '#0f172a';
    const el = document.createElement('span');
    if (mode === 'MRT') {
      el.className = 'jp-mode-shape is-mrt';
      el.style.color = color;
      el.innerHTML =
        '<svg width="10" height="10" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="M5.15 2.05a1 1 0 0 1 1.7 0l3.7 6.45a1 1 0 0 1-.85 1.5H2.3a1 1 0 0 1-.85-1.5l3.7-6.45Z" fill="currentColor"/></svg>';
    } else if (mode === 'LRT') {
      el.className = 'jp-mode-shape is-lrt';
      el.style.background = color;
    } else {
      // KRL & KA Bandara -> rounded square
      el.className = 'jp-mode-shape is-krl';
      el.style.background = color;
    }
    return el;
  }

  private makeStationSelect(
    stations: StationInfo[],
    selectedId: string,
    placeholder: string,
    onChange: (id: string) => void,
  ): HTMLButtonElement {
    const selected = stations.find((s) => s.id === selectedId) || null;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `jp-picker-trigger${selected ? ' has-value' : ''}`;

    const left = document.createElement('span');
    left.className = 'jp-picker-trigger-left';

    const shape = selected
      ? this.makeModeShapeBadge(selected.routes[0] || 'BOGOR')
      : (() => {
          const d = document.createElement('span');
          d.className = 'jp-picker-dot';
          d.style.background = '#94a3b8';
          return d;
        })();

    const txt = document.createElement('span');
    txt.className = 'jp-picker-label';
    txt.textContent = selected ? selected.name : placeholder;
    left.append(shape, txt);

    if (selected) {
      const code = document.createElement('span');
      code.className = 'jp-picker-code';
      code.textContent = selected.id;
      left.append(code);
    }

    const chev = document.createElement('span');
    chev.className = 'jp-picker-chev';
    chev.setAttribute('aria-hidden', 'true');
    chev.innerHTML =
      '<svg width="13" height="13" viewBox="0 0 12 12" fill="none"><path d="M2.5 4.25 6 7.75l3.5-3.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';

    btn.append(left, chev);
    btn.addEventListener('click', () => {
      triggerHaptic('tap');
      this.openStationPickerModal(stations, selectedId, placeholder, onChange);
    });
    return btn;
  }

  private openStationPickerModal(
    stations: StationInfo[],
    selectedId: string,
    titleText: string,
    onSelect: (id: string) => void,
  ): void {
    const locale = this.cb.getLocale();
    const isId = locale === 'id';
    const sorted = [...stations].sort((a, b) => a.name.localeCompare(b.name));
    let query = '';
    let activeModes = new Set<TransitMode>(['KRL', 'MRT', 'LRT']);

    const backdrop = document.createElement('div');
    backdrop.className = 'welcome-backdrop jp-picker-backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');

    const close = () => {
      backdrop.remove();
      document.removeEventListener('keydown', onKey);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) close();
    });
    document.addEventListener('keydown', onKey);

    const card = document.createElement('div');
    card.className = 'welcome-card has-sticky-footer jp-picker-card';

    // Top sticky header: title + search input + multi-select KRL/MRT/LRT pills
    const topWrap = document.createElement('div');
    topWrap.className = 'jp-picker-top';

    const headRow = document.createElement('div');
    headRow.className = 'jp-sec-head';
    const ttl = document.createElement('strong');
    ttl.className = 'jp-picker-title';
    ttl.textContent = titleText.replace(/\.+$/, '');
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'callout-close';
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', close);
    headRow.append(ttl, closeBtn);

    const searchInp = document.createElement('input');
    searchInp.type = 'search';
    searchInp.className = 'jp-text-input jp-picker-search';
    searchInp.placeholder = isId ? 'Cari nama atau kode stasiun...' : 'Search station name or code...';
    searchInp.autocomplete = 'off';

    const modeRow = document.createElement('div');
    modeRow.className = 'jp-picker-modes';

    const listEl = document.createElement('div');
    listEl.className = 'welcome-scroll-body jp-picker-list';

    const renderModeButtons = () => {
      modeRow.innerHTML = '';
      for (const m of TRANSIT_MODES) {
        const isOn = activeModes.has(m);
        const mb = document.createElement('button');
        mb.type = 'button';
        mb.className = `jp-mode-chip${isOn ? ' is-on' : ''}`;
        mb.dataset.pref = m;
        mb.setAttribute('aria-pressed', isOn ? 'true' : 'false');
        mb.textContent = m;
        mb.addEventListener('click', () => {
          triggerHaptic('tap');
          if (isOn) {
            if (activeModes.size <= 1) return; // keep at least 1 mode selected
            activeModes.delete(m);
          } else {
            activeModes.add(m);
          }
          renderModeButtons();
          renderList();
        });
        modeRow.append(mb);
      }
      const countLbl = document.createElement('span');
      countLbl.className = 'jp-picker-count';
      modeRow.append(countLbl);
    };

    const renderList = () => {
      const q = query.trim().toLowerCase();
      const filtered = sorted.filter((st) => {
        const stModes = st.routes.map((r) => getRouteMode(r));
        if (!stModes.some((m) => activeModes.has(m))) return false;
        if (!q) return true;
        return st.name.toLowerCase().includes(q) || st.id.toLowerCase().includes(q);
      });

      const countLbl = modeRow.querySelector('.jp-picker-count');
      if (countLbl) {
        countLbl.textContent = isId ? `${filtered.length} stasiun` : `${filtered.length} stations`;
      }

      listEl.innerHTML = '';
      if (filtered.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'jp-empty-card';
        empty.textContent = isId ? 'Tidak ada stasiun yang cocok.' : 'No matching stations.';
        listEl.append(empty);
        return;
      }

      for (const st of filtered) {
        const isSel = st.id === selectedId;
        const row = document.createElement('button');
        row.type = 'button';
        row.className = `jp-picker-row${isSel ? ' is-selected' : ''}`;

        const rLeft = document.createElement('div');
        rLeft.className = 'jp-picker-row-left';

        const dots = document.createElement('span');
        dots.className = 'jp-picker-dots';
        for (const r of st.routes.slice(0, 4)) {
          dots.append(this.makeModeShapeBadge(r));
        }

        const nm = document.createElement('span');
        nm.className = 'jp-picker-row-name';
        nm.textContent = st.name;

        rLeft.append(dots, nm);

        const rRight = document.createElement('span');
        rRight.className = 'jp-picker-row-right';
        const code = document.createElement('span');
        code.className = 'jp-picker-code';
        code.textContent = st.id;
        rRight.append(code);
        if (isSel) {
          const chk = document.createElement('span');
          chk.className = 'jp-picker-check';
          chk.textContent = '✓';
          rRight.append(chk);
        }

        row.append(rLeft, rRight);
        row.addEventListener('click', () => {
          triggerHaptic('tap');
          close();
          onSelect(st.id);
        });
        listEl.append(row);
      }
    };

    searchInp.addEventListener('input', () => {
      query = searchInp.value;
      renderList();
    });

    topWrap.append(headRow, searchInp, modeRow);
    card.append(topWrap, listEl);
    backdrop.append(card);
    document.body.append(backdrop);

    renderModeButtons();
    renderList();
    if (window.innerWidth > 768) {
      requestAnimationFrame(() => searchInp.focus());
    }
  }

  private makeModePrefChips(
    selected: JourneyModePref[],
    locale: Locale,
    onChange: (next: JourneyModePref[]) => void,
  ): HTMLElement {
    const row = document.createElement('div');
    row.className = 'jp-mode-chips';
    for (const m of ALL_JOURNEY_MODE_PREFS) {
      const isOn = selected.includes(m);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `jp-mode-chip${isOn ? ' is-on' : ''}`;
      b.dataset.pref = m;
      b.textContent = modePrefLabel(m, locale);
      b.addEventListener('click', () => {
        triggerHaptic('tap');
        if (isOn) {
          if (selected.length <= 1) return; // keep at least 1 preferred mode
          onChange(selected.filter((x) => x !== m));
        } else {
          onChange([...selected, m]);
        }
      });
      row.append(b);
    }
    return row;
  }

  private buildVariantCards(
    variants: JourneyVariantOption[],
    selected: JourneyVariant,
    pinnedDefault: JourneyVariant | null,
    locale: Locale,
    onSelect: (v: JourneyVariant) => void,
    onPinDefault?: (v: JourneyVariant) => void,
  ): HTMLElement {
    const isId = locale === 'id';
    const wrap = document.createElement('div');
    wrap.className = 'jp-variant-list';

    for (const item of variants) {
      const isSel = item.variant === selected;
      const isDef = pinnedDefault !== null && (item.variant === pinnedDefault || item.alsoBadges.includes(pinnedDefault));

      const card = document.createElement('div');
      card.className = `jp-variant-card${isSel ? ' is-selected' : ''}`;
      card.setAttribute('role', 'button');
      card.tabIndex = 0;

      // Mobile swipe-right gesture to pin Default!
      if (onPinDefault && !isDef) {
        let startX = 0;
        card.addEventListener(
          'touchstart',
          (e) => {
            startX = e.touches[0]?.clientX ?? 0;
          },
          { passive: true },
        );
        card.addEventListener(
          'touchend',
          (e) => {
            const dx = (e.changedTouches[0]?.clientX ?? startX) - startX;
            if (dx > 48) {
              onPinDefault(item.variant);
            }
          },
          { passive: true },
        );
      }

      const top = document.createElement('div');
      top.className = 'jp-variant-top';

      const left = document.createElement('div');
      left.className = 'jp-variant-title-row';
      const title = document.createElement('strong');
      title.textContent = [item.variant, ...item.alsoBadges].map((v) => variantLabel(v, locale)).join(' · ');
      left.append(title);

      if (isDef) {
        const defBadge = document.createElement('span');
        defBadge.className = 'jp-def-badge';
        defBadge.textContent = 'Default';
        left.append(defBadge);
      } else if (onPinDefault) {
        const starBtn = document.createElement('button');
        starBtn.type = 'button';
        starBtn.className = 'jp-star-pin';
        starBtn.title = isId ? 'Jadikan Default' : 'Set as Default';
        starBtn.textContent = '☆';
        starBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          onPinDefault(item.variant);
        });
        left.append(starBtn);
      }

      const dur = document.createElement('span');
      dur.className = 'jp-variant-dur';
      dur.textContent = `${item.option.totalDurationMin} ${isId ? 'mnt' : 'min'}`;
      top.append(left, dur);

      const bot = document.createElement('div');
      bot.className = 'jp-variant-bot';
      const sub = document.createElement('span');
      sub.textContent = isId ? item.summaryId : item.summaryEn;
      const fare = document.createElement('span');
      fare.className = 'jp-fare-txt';
      fare.textContent = formatRp(item.estimatedFareRp);
      bot.append(sub, fare);

      card.append(top, bot);
      if (item.option.usedFallbackModes && item.option.usedFallbackModes.length > 0) {
        const fb = document.createElement('div');
        fb.className = 'jp-fallback-note';
        const mNames = item.option.usedFallbackModes.map((m) => modePrefLabel(m, locale)).join(', ');
        fb.textContent = isId
          ? `Menggunakan ${mNames} pada segmen wajib karena stasiun khusus moda tersebut.`
          : `Uses ${mNames} on required segment because that station is served only by it.`;
        card.append(fb);
      }

      card.addEventListener('click', () => {
        triggerHaptic('tap');
        onSelect(item.variant);
      });
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          triggerHaptic('tap');
          onSelect(item.variant);
        }
      });
      wrap.append(card);
    }

    return wrap;
  }

  // ── Case 3 (Figma Section E): Zero-Overlap Flex-Cell Route Overview Ribbon + Tap-to-Peek Stops ──
  private buildRouteOverviewRibbon(option: JourneyOption, locale: Locale): HTMLElement {
    const isId = locale === 'id';
    const str = t(locale);
    const legs = option.legs;
    const transfers = option.transfers || [];
    const isDirect = legs.length === 1;

    const box = document.createElement('div');
    box.className = 'jp-ribbon-card';

    const head = document.createElement('div');
    head.className = 'jp-ribbon-head';
    const hTitle = document.createElement('span');
    hTitle.className = 'jp-sec-title';
    hTitle.textContent = isDirect
      ? isId
        ? 'ALUR RUTE'
        : 'ROUTE OVERVIEW'
      : isId
        ? 'ALUR RUTE · GESER →'
        : 'ROUTE OVERVIEW · SCROLL →';
    const firstDep = legs[0]?.departSec ?? 0;
    const lastArr = legs[legs.length - 1]?.arriveSec ?? 0;
    const hTime = document.createElement('span');
    hTime.className = 'jp-ribbon-time';
    hTime.textContent = `${formatClock(firstDep).slice(0, 5)} → ${formatClock(lastArr).slice(0, 5)} WIB`;
    head.append(hTitle, hTime);
    box.append(head);

    const scroller = document.createElement('div');
    scroller.className = `jp-ribbon-strip${isDirect ? ' is-direct' : ''}`;
    scroller.addEventListener(
      'scroll',
      () => {
        this.lastRibbonScrollLeft = scroller.scrollLeft;
      },
      { passive: true },
    );

    // Native touch swipe works via touch-action: pan-x; also enable smooth mouse drag-to-scroll on desktop
    let dragActive = false;
    let dragStartX = 0;
    let dragStartScroll = 0;
    let dragMoved = false;
    scroller.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') return; // let native mobile/WebView momentum swipe handle touch
      dragActive = true;
      dragMoved = false;
      dragStartX = e.clientX;
      dragStartScroll = scroller.scrollLeft;
      scroller.classList.add('is-dragging');
    });
    scroller.addEventListener('pointermove', (e) => {
      if (!dragActive) return;
      const dx = e.clientX - dragStartX;
      if (Math.abs(dx) > 5) dragMoved = true;
      scroller.scrollLeft = dragStartScroll - dx;
    });
    const endMouseDrag = () => {
      if (!dragActive) return;
      dragActive = false;
      scroller.classList.remove('is-dragging');
    };
    scroller.addEventListener('pointerup', endMouseDrag);
    scroller.addEventListener('pointercancel', endMouseDrag);
    scroller.addEventListener('pointerleave', endMouseDrag);
    scroller.addEventListener(
      'click',
      (e) => {
        if (dragMoved) {
          e.preventDefault();
          e.stopPropagation();
          dragMoved = false;
        }
      },
      true,
    );

    const makeStationCell = (opts: {
      topText: string;
      topBadge?: boolean;
      name: string;
      dotColor: string;
      isTransit?: boolean;
      leftLine?: string;
      rightLine?: string;
      leftDash?: boolean;
      rightDash?: boolean;
    }) => {
      const col = document.createElement('div');
      col.className = `jp-rib-station${opts.isTransit ? ' is-transit' : ''}`;
      const top = document.createElement('div');
      top.className = 'jp-rib-top';
      const tSpan = document.createElement('span');
      tSpan.className = opts.topBadge ? 'jp-rib-transit-pill' : 'jp-rib-clock';
      tSpan.textContent = opts.topText;
      top.append(tSpan);

      const mid = document.createElement('div');
      mid.className = 'jp-rib-mid';
      if (opts.leftLine) {
        const ll = document.createElement('span');
        ll.className = 'jp-rib-half is-left';
        ll.style.background = opts.leftLine;
        mid.append(ll);
      } else if (opts.leftDash) {
        const ll = document.createElement('span');
        ll.className = 'jp-rib-half is-left is-dash';
        mid.append(ll);
      }
      if (opts.rightLine) {
        const rl = document.createElement('span');
        rl.className = 'jp-rib-half is-right';
        rl.style.background = opts.rightLine;
        mid.append(rl);
      } else if (opts.rightDash) {
        const rl = document.createElement('span');
        rl.className = 'jp-rib-half is-right is-dash';
        mid.append(rl);
      }
      const dot = document.createElement('span');
      dot.className = `jp-rib-dot${opts.isTransit ? ' is-transit' : ''}`;
      dot.style.setProperty('--g-accent', opts.dotColor);
      mid.append(dot);

      const nm = document.createElement('span');
      nm.className = 'jp-rib-name';
      nm.textContent = opts.name;

      col.append(top, mid, nm);
      return col;
    };

    let expandedLegInfo: { leg: JourneyLeg; stops: string[]; color: string } | null = null;

    legs.forEach((leg, i) => {
      const color = ROUTE_COLORS[leg.routeId];
      const legKey = `${leg.tripId}:${leg.fromId}:${leg.toId}`;
      const interStops = this.cb.getLegIntermediateStops ? this.cb.getLegIntermediateStops(leg) : [];
      const stopCount = Math.max(1, interStops.length + 1);
      const legDurMin = Math.max(1, Math.round((leg.arriveSec - leg.departSec) / 60));
      const isExpanded = this.expandedRibbonLegKey === legKey && interStops.length > 0;
      if (isExpanded) {
        expandedLegInfo = { leg, stops: interStops, color };
      }

      // Origin station cell of this leg (skip if already rendered as shared same-station transit!)
      const prevTr = i > 0 ? transfers[i - 1] : undefined;
      const isSharedPrev = Boolean(prevTr && prevTr.fromStationId === prevTr.toStationId && prevTr.walkMin === 0);
      if (!isSharedPrev) {
        scroller.append(
          makeStationCell({
            topText: formatClock(leg.departSec).slice(0, 5),
            name: leg.fromName,
            dotColor: color,
            leftDash: i > 0,
            rightLine: color,
          }),
        );
      }

      // Rail Leg Connector cell (Route pill top + Stop-count pill on line + optional tap-to-peek toggle)
      const conn = document.createElement('button');
      conn.type = 'button';
      conn.className = `jp-rib-leg${isExpanded ? ' is-expanded' : ''}${interStops.length === 0 ? ' is-static' : ''}`;
      conn.style.setProperty('--g-accent', color);

      const cTop = document.createElement('div');
      cTop.className = 'jp-rib-top';
      const rPill = document.createElement('span');
      rPill.className = 'jp-rib-route-pill';
      rPill.textContent = str.routes[leg.routeId];
      cTop.append(rPill);

      const cMid = document.createElement('div');
      cMid.className = 'jp-rib-mid';
      const cLine = document.createElement('span');
      cLine.className = 'jp-rib-full-line';
      const sPill = document.createElement('span');
      sPill.className = 'jp-rib-stops-pill';
      sPill.textContent = isId
        ? `${stopCount} stasiun · ${legDurMin}m`
        : `${stopCount} stops · ${legDurMin}m`;
      cMid.append(cLine, sPill);

      const cBot = document.createElement('span');
      cBot.className = 'jp-rib-toggle';
      cBot.textContent =
        interStops.length === 0
          ? isId
            ? 'Langsung'
            : 'Direct'
          : isExpanded
            ? isId
              ? 'Tutup ▴'
              : 'Hide ▴'
            : isId
              ? 'Lihat stasiun ▾'
              : 'Stops ▾';

      conn.append(cTop, cMid, cBot);
      if (interStops.length > 0) {
        conn.addEventListener('click', () => {
          triggerHaptic('tap');
          this.lastRibbonScrollLeft = scroller.scrollLeft;
          this.expandedRibbonLegKey = isExpanded ? null : legKey;
          this.rerender();
        });
      }
      scroller.append(conn);

      // End of leg: either final Destination, shared Same-Station Transit, or Walk Transfer!
      const nextTr = transfers[i];
      const nextLeg = legs[i + 1];
      if (!nextLeg) {
        scroller.append(
          makeStationCell({
            topText: formatClock(leg.arriveSec).slice(0, 5),
            name: leg.toName,
            dotColor: color,
            leftLine: color,
          }),
        );
      } else if (nextTr && nextTr.fromStationId === nextTr.toStationId && nextTr.walkMin === 0) {
        const nextCol = ROUTE_COLORS[nextLeg.routeId];
        scroller.append(
          makeStationCell({
            topText: nextTr.waitMin > 0 ? `Transit ${nextTr.waitMin}m` : 'Transit',
            topBadge: true,
            name: leg.toName,
            dotColor: '#0f172a',
            isTransit: true,
            leftLine: color,
            rightLine: nextCol,
          }),
        );
      } else {
        // Multimodal walking transfer: end station -> dashed walk connector -> next leg's origin
        scroller.append(
          makeStationCell({
            topText: 'Transit',
            topBadge: true,
            name: leg.toName,
            dotColor: color,
            isTransit: true,
            leftLine: color,
            rightDash: true,
          }),
        );
        const walkCol = document.createElement('div');
        walkCol.className = 'jp-rib-walk';
        const wTop = document.createElement('div');
        wTop.className = 'jp-rib-top';
        const wPill = document.createElement('span');
        wPill.className = 'jp-rib-walk-pill';
        wPill.innerHTML = `${WALK_STEP_ICON_SVGS.straight}<span>${
          nextTr && nextTr.walkMin > 0 ? `${nextTr.walkMin} ${isId ? 'mnt' : 'm'}` : isId ? 'Jalan' : 'Walk'
        }</span>`;
        wTop.append(wPill);

        const wMid = document.createElement('div');
        wMid.className = 'jp-rib-mid';
        const wLine = document.createElement('span');
        wLine.className = 'jp-rib-dash-line';
        wMid.append(wLine);

        const wName = document.createElement('span');
        wName.className = 'jp-rib-walk-name';
        const wPath = nextTr?.pedestrianTransferId ? getPedestrianTransferById(nextTr.pedestrianTransferId) : undefined;
        wName.textContent =
          wPath?.shortLabel ||
          (isId ? nextTr?.pedestrianNameId : nextTr?.pedestrianNameEn) ||
          (isId ? 'Jalan kaki' : 'Walk');
        walkCol.append(wTop, wMid, wName);
        scroller.append(walkCol);
      }
    });

    box.append(scroller);

    // Expanded Vertical Track Schematic (Image 2 style: 2 arriving trains on top of Origin + only relevant leg stations)
    if (expandedLegInfo) {
      const info = expandedLegInfo as { leg: JourneyLeg; stops: string[]; color: string };
      const details = this.cb.getLegStopDetails ? this.cb.getLegStopDetails(info.leg) : null;
      const legStops =
        details && details.stops.length >= 2
          ? details.stops
          : [
              { id: info.leg.fromId, name: info.leg.fromName },
              ...info.stops.map((nm, idx) => ({ id: `${idx}`, name: nm })),
              { id: info.leg.toId, name: info.leg.toName },
            ];
      const incoming = details?.incoming ?? [];

      const peek = document.createElement('div');
      peek.className = 'jp-rib-vert-card';
      peek.style.setProperty('--g-accent', info.color);

      // Vertical station list (Image 2 style: Origin -> 2 arriving trains along spine -> intermediate -> Transit/Dest)
      const list = document.createElement('div');
      list.className = 'jp-rib-vert-list';
      legStops.forEach((st, sIdx) => {
        const isFirst = sIdx === 0;
        const isLast = sIdx === legStops.length - 1;
        const row = document.createElement('div');
        row.className = `jp-rib-vert-row${isFirst ? ' is-first' : ''}${isLast ? ' is-last' : ''}`;

        const railCol = document.createElement('span');
        railCol.className = 'jp-rib-vert-rail';
        if (!isFirst) {
          const topSeg = document.createElement('span');
          topSeg.className = 'jp-rib-vert-line is-top';
          railCol.append(topSeg);
        }
        if (!isLast) {
          const botSeg = document.createElement('span');
          botSeg.className = 'jp-rib-vert-line is-bot';
          railCol.append(botSeg);
        }
        const dot = document.createElement('span');
        dot.className = `jp-rib-vert-dot${isFirst || isLast ? ' is-end' : ''}`;
        railCol.append(dot);

        const nm = document.createElement('span');
        nm.className = `jp-rib-vert-name${isFirst || isLast ? ' is-end' : ''}`;
        nm.textContent = st.name;

        const code = document.createElement('span');
        code.className = 'jp-rib-vert-code';
        code.textContent = st.id;

        row.append(railCol, nm, code);
        list.append(row);

        // Render the next 2 trains about to arrive at Origin right below Origin along the vertical rail spine!
        if (isFirst && incoming.length > 0) {
          const incRow = document.createElement('div');
          incRow.className = 'jp-rib-vert-inc-slot';
          const spine = document.createElement('span');
          spine.className = 'jp-rib-vert-rail';
          const fullSeg = document.createElement('span');
          fullSeg.className = 'jp-rib-vert-line is-full';
          spine.append(fullSeg);

          const incStack = document.createElement('div');
          incStack.className = 'jp-rib-vert-incoming';
          for (const inc of incoming.slice(0, 2)) {
            const r = document.createElement('div');
            r.className = 'jp-rib-vert-train-row';
            const badge = document.createElement('span');
            badge.className = 'jp-rib-vert-train-pill';
            const bTxt = document.createElement('span');
            bTxt.textContent = inc.atStation
              ? (isId ? 'Di stasiun' : 'At station')
              : `${inc.etaMin} ${isId ? 'mnt' : 'm'}`;
            const bState = inc.atStation ? 'STOPPED' : inc.etaMin <= 1 ? 'TRANSITION' : 'MOVING';
            badge.append(bTxt, createTrainMotionGlyph(bState));
            const meta = document.createElement('span');
            meta.className = 'jp-rib-vert-train-meta';
            meta.textContent = `KA ${inc.trainNumber} · ${formatClock(inc.departSec).slice(0, 5)} · ↓ ${info.leg.toName}`;
            r.append(badge, meta);
            incStack.append(r);
          }
          incRow.append(spine, incStack);
          list.append(incRow);
        }
      });
      peek.append(list);
      box.append(peek);
    }

    return box;
  }
}

// ─── Active Passive Guided Commute Overlay (Figma Section C Spec) ─────────

const WALK_STEP_ICON_SVGS: Record<WalkStepIcon, string> = {
  exit: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>',
  escalator: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 18h4l8-10h4"/><circle cx="10" cy="7" r="2"/><path d="M6 18h14"/></svg>',
  straight: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="5" r="2"/><path d="m9 20 2-5 3 2v4"/><path d="m7 14 3-4 4 1 3 3"/></svg>',
  turn: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 10 20 15 15 20"/><path d="M4 4v7a4 4 0 0 0 4 4h12"/></svg>',
  arrive: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="3" width="14" height="14" rx="3"/><path d="M5 11h14"/><path d="m9 17-2 4"/><path d="m15 17 2 4"/></svg>',
};

const HUD_ROTATE_SVG =
  '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><polyline points="21 3 21 9 15 9"/></svg>';
const HUD_CLOSE_SVG =
  '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
const SNAP_CROSSHAIR_SVG =
  '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="7"/><line x1="12" y1="2" x2="12" y2="5"/><line x1="12" y1="19" x2="12" y2="22"/><line x1="2" y1="12" x2="5" y2="12"/><line x1="19" y1="12" x2="22" y2="12"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/></svg>';
const CHEV_DOWN_SVG =
  '<svg width="13" height="13" viewBox="0 0 12 12" fill="none"><path d="M2.5 4.25 6 7.75l3.5-3.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';

export interface GuidedOnBoardStopNode {
  stationId: string;
  name: string;
  /** Offset in stop-units relative to centered train (-1 = 1 stop behind, 0 = at train, +1 = 1 stop ahead) */
  offsetStops: number;
  etaMin: number;
  /** Estimated seconds until departure when train is currently stopped at this station */
  departCountdownSec?: number;
  isPassed: boolean;
  isTarget: boolean;
}

export interface GuidedOnBoardTrackModel {
  status: 'DEPARTING' | 'MOVING' | 'ARRIVING' | 'STOPPED';
  statusLabelId: string;
  statusLabelEn: string;
  nextStationName: string;
  nextEtaMin: number;
  stops: GuidedOnBoardStopNode[];
}

export interface GuidedIncomingTrain {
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
}

export interface GuidedOverlayCallbacks {
  onSelectStep: (stepIndex: number, explicitConfirm?: boolean) => void;
  onConfirmAtPlatform: (stepKey: string) => void;
  onSubmitCrowd: (targetType: CrowdTargetType, targetId: string, level: number) => Promise<boolean>;
  onToggleCameraMode: () => void;
  onShiftTrain: (delta: -1 | 1) => void;
  onPeekTrain: (tripId: string) => void;
  onReturnToStation: () => void;
  onSnapBack: () => void;
  onReverseTrip: () => void;
  onExit: () => void;
  onOpenQris: () => void;
}

export class GuidedJourneyOverlay {
  private topBarEl: HTMLDivElement;
  private snapBtnEl: HTMLButtonElement;
  private sheetEl: HTMLDivElement;
  private exitConfirmBackdrop: HTMLDivElement | null = null;
  private exitConfirmEscCleanup: (() => void) | null = null;
  private ratedSessionKey = '';
  private renderedArrivalKey = '';
  private lastTopSig = '';
  private lastSnapSig = '';
  private lastSheetSig = '';
  private selectedRating = 0;
  private expandedWalkStepIdx = 0;
  private lastWalkStepKey = '';
  private submittedCrowdKeys = new Set<string>();

  constructor() {
    this.topBarEl = document.createElement('div');
    this.topBarEl.className = 'guided-top-bar hidden';

    this.snapBtnEl = document.createElement('button');
    this.snapBtnEl.type = 'button';
    this.snapBtnEl.className = 'guided-snap-btn hidden';

    this.sheetEl = document.createElement('div');
    this.sheetEl.className = 'guided-sheet hidden';

    document.body.append(this.topBarEl, this.snapBtnEl, this.sheetEl);
  }

  public hide(): void {
    this.closeExitConfirm();
    this.renderedArrivalKey = '';
    this.lastTopSig = '';
    this.lastSnapSig = '';
    this.lastSheetSig = '';
    this.lastWalkStepKey = '';
    this.expandedWalkStepIdx = 0;
    this.submittedCrowdKeys.clear();
    this.topBarEl.classList.add('hidden');
    this.snapBtnEl.classList.add('hidden');
    this.sheetEl.classList.add('hidden');
    this.sheetEl.classList.remove('is-arrival');
    this.topBarEl.innerHTML = '';
    this.snapBtnEl.innerHTML = '';
    this.sheetEl.innerHTML = '';
    document.body.classList.remove('has-guided-journey');
  }

  public promptExitConfirm(locale: Locale, onConfirmExit: () => void): void {
    this.closeExitConfirm();
    const isId = locale === 'id';
    const backdrop = document.createElement('div');
    backdrop.className = 'welcome-backdrop jp-confirm-backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) this.closeExitConfirm();
    });

    const box = document.createElement('div');
    box.className = 'jp-confirm-card';
    const ttl = document.createElement('h3');
    ttl.className = 'jp-confirm-title';
    ttl.textContent = isId ? 'Hentikan panduan perjalanan?' : 'Stop guided journey?';
    const sub = document.createElement('p');
    sub.className = 'jp-confirm-sub';
    sub.textContent = isId
      ? 'Progres panduan aktif akan ditutup dan peta kembali ke tampilan normal.'
      : 'Your active guidance will close and the map will return to normal view.';

    const acts = document.createElement('div');
    acts.className = 'jp-dual-cta';
    const keepBtn = document.createElement('button');
    keepBtn.type = 'button';
    keepBtn.className = 'jp-btn-soft jp-grow';
    keepBtn.textContent = isId ? 'Lanjutkan' : 'Keep Going';
    keepBtn.addEventListener('click', () => {
      triggerHaptic('tap');
      this.closeExitConfirm();
    });

    const stopBtn = document.createElement('button');
    stopBtn.type = 'button';
    stopBtn.className = 'jp-btn-dark jp-grow';
    stopBtn.textContent = isId ? 'Ya, Hentikan' : 'Yes, Stop';
    stopBtn.addEventListener('click', () => {
      triggerHaptic('tap');
      this.closeExitConfirm();
      onConfirmExit();
    });

    acts.append(keepBtn, stopBtn);
    box.append(ttl, sub, acts);
    backdrop.append(box);
    document.body.append(backdrop);
    this.exitConfirmBackdrop = backdrop;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') this.closeExitConfirm();
    };
    document.addEventListener('keydown', onEsc);
    this.exitConfirmEscCleanup = () => document.removeEventListener('keydown', onEsc);
  }

  public closeExitConfirm(): void {
    if (this.exitConfirmEscCleanup) {
      this.exitConfirmEscCleanup();
      this.exitConfirmEscCleanup = null;
    }
    if (this.exitConfirmBackdrop) {
      this.exitConfirmBackdrop.remove();
      this.exitConfirmBackdrop = null;
    }
  }

  public render(
    session: ActiveGuidedSession,
    locale: Locale,
    context: {
      platformText: string | null;
      approachDirectionText: string | null;
      etaMin: number | null;
      stopsRemaining: number | null;
      serviceSeconds: number;
      waitRail?: LaneRailModel | null;
      onBoardTrack?: GuidedOnBoardTrackModel | null;
      incomingTrains?: GuidedIncomingTrain[];
      peekingTrainId?: string | null;
      userRoamed?: boolean;
      stepConfirmed?: boolean;
    },
    cb: GuidedOverlayCallbacks,
  ): void {
    const isId = locale === 'id';
    const str = t(locale);
    const steps = buildGuidedSteps(session.option);
    const stepIdx = Math.max(0, Math.min(steps.length - 1, session.stepIndex));
    const curStep = steps[stepIdx];
    const leg = session.option.legs[curStep.legIndex];
    const stepConfirmKey = `${session.savedAtMs}:${stepIdx}`;
    const routeAccent =
      (curStep.kind === 'WAIT_PLATFORM' || curStep.kind === 'ON_BOARD') && leg
        ? ROUTE_COLORS[leg.routeId]
        : '#0f172a';
    const routeShortName = leg ? str.routes[leg.routeId] : '';

    document.body.classList.add('has-guided-journey');
    this.topBarEl.classList.remove('hidden');
    this.sheetEl.classList.remove('hidden');
    this.sheetEl.classList.toggle('is-arrival', curStep.kind === 'ARRIVED');

    // 1. Floating Obsidian HUD Top Bar (Option C style, color-harmonized with route telemetry badge)
    let hudEyebrow = `${session.title.toUpperCase()} · ${stepIdx + 1}/${steps.length}`;
    let hudHeadline = session.title;
    let hudBadge = '';
    let hudBadgeBg = '#ffffff';
    let hudBadgeFg = '#0f172a';
    const showRotate = curStep.kind !== 'ARRIVED';

    if (curStep.kind === 'WAIT_PLATFORM' && leg) {
      if (context.peekingTrainId) {
        const peekTr = context.incomingTrains?.find((x) => x.tripId === context.peekingTrainId);
        const notOnTrackYet = peekTr && !peekTr.isActiveOnMap;
        hudEyebrow = notOnTrackYet
          ? isId
            ? `JADWAL BERANGKAT · KA ${peekTr.trainNumber}`
            : `SCHEDULED DEPARTURE · KA ${peekTr.trainNumber}`
          : isId
            ? `MELIHAT POSISI · KA ${peekTr?.trainNumber ?? leg.trainNumber}`
            : `PEEKING · KA ${peekTr?.trainNumber ?? leg.trainNumber}`;
        hudHeadline = notOnTrackYet && peekTr.isOriginatingHere
          ? isId
            ? `Berangkat dari ${leg.fromName} (${routeShortName})`
            : `Originates at ${leg.fromName} (${routeShortName})`
          : isId
            ? `Menuju ${leg.fromName} (${routeShortName})`
            : `Heading to ${leg.fromName} (${routeShortName})`;
        const pEta = peekTr?.etaMin ?? context.etaMin;
        hudBadge = pEta !== null ? (pEta <= 0 ? (isId ? 'Tiba' : 'Now') : `${pEta} ${isId ? 'mnt' : 'm'}`) : '';
        hudBadgeBg = routeAccent;
        hudBadgeFg = '#ffffff';
      } else {
        hudEyebrow = `${session.title.toUpperCase()} · ${routeShortName.toUpperCase()}`;
        hudHeadline =
          context.approachDirectionText ||
          (isId ? `Peron ${leg.fromName} → ${leg.headsign}` : `${leg.fromName} → ${leg.headsign}`);
        hudBadge =
          context.etaMin !== null
            ? context.etaMin <= 0
              ? isId
                ? 'Tiba'
                : 'Now'
              : `${context.etaMin} ${isId ? 'mnt' : 'm'}`
            : '';
        hudBadgeBg = routeAccent;
        hudBadgeFg = '#ffffff';
      }
    } else if (curStep.kind === 'ON_BOARD' && leg) {
      hudEyebrow = isId
        ? `DI DALAM KA ${leg.trainNumber} · ${routeShortName.toUpperCase()}`
        : `ON BOARD KA ${leg.trainNumber} · ${routeShortName.toUpperCase()}`;
      hudHeadline =
        context.stopsRemaining !== null
          ? isId
            ? `Turun di ${leg.toName} (${context.stopsRemaining} stasiun)`
            : `Alight at ${leg.toName} (${context.stopsRemaining} stops)`
          : isId
            ? `Menuju ${leg.toName}`
            : `Heading to ${leg.toName}`;
      const arrLeft = Math.max(0, Math.round((leg.arriveSec - context.serviceSeconds) / 60));
      hudBadge = arrLeft <= 0 ? (isId ? 'Tiba' : 'Now') : `${arrLeft} ${isId ? 'mnt' : 'm'}`;
      hudBadgeBg = routeAccent;
      hudBadgeFg = '#ffffff';
    } else if (curStep.kind === 'TRANSFER_WALK' && curStep.transferIndex !== undefined) {
      const tr = session.option.transfers?.[curStep.transferIndex];
      const walkPath = tr?.pedestrianTransferId ? getPedestrianTransferById(tr.pedestrianTransferId) : undefined;
      hudEyebrow = isId ? 'TRANSIT JALAN KAKI' : 'PEDESTRIAN TRANSFER';
      hudHeadline =
        (isId ? walkPath?.nameId || tr?.pedestrianNameId : walkPath?.nameEn || tr?.pedestrianNameEn) ||
        (tr ? `${tr.fromStationName} → ${tr.toStationName}` : isId ? 'Transit Stasiun' : 'Station Transfer');
      hudBadge = walkPath ? `${walkPath.distanceM} m` : tr && tr.walkMin > 0 ? `~${tr.walkMin} ${isId ? 'mnt' : 'm'}` : '';
      hudBadgeBg = '#ffffff';
      hudBadgeFg = '#0f172a';
    } else if (curStep.kind === 'ARRIVED') {
      const lastLeg = session.option.legs[session.option.legs.length - 1];
      hudEyebrow = isId ? `PERJALANAN SELESAI · ${session.title.toUpperCase()}` : `ARRIVED · ${session.title.toUpperCase()}`;
      hudHeadline = isId ? `Tiba di ${lastLeg?.toName || session.destId}` : `Arrived at ${lastLeg?.toName || session.destId}`;
      hudBadge = `✓ ${session.option.totalDurationMin}${isId ? 'm' : 'm'}`;
      hudBadgeBg = '#ffffff';
      hudBadgeFg = '#0f172a';
    }

    const topSig = `${hudEyebrow}|${hudHeadline}|${hudBadge}|${hudBadgeBg}|${session.cameraMode}|${showRotate}`;
    if (topSig !== this.lastTopSig || this.topBarEl.childElementCount === 0) {
      this.lastTopSig = topSig;
      this.topBarEl.innerHTML = '';

      const left = document.createElement('div');
      left.className = 'guided-hud-left';
      const eb = document.createElement('span');
      eb.className = 'guided-hud-eyebrow';
      eb.textContent = hudEyebrow;
      const hl = document.createElement('strong');
      hl.className = 'guided-hud-headline';
      hl.textContent = hudHeadline;
      left.append(eb, hl);

      const right = document.createElement('div');
      right.className = 'guided-hud-right';
      if (hudBadge) {
        const badgeEl = document.createElement('span');
        badgeEl.className = 'guided-hud-badge';
        badgeEl.style.background = hudBadgeBg;
        badgeEl.style.color = hudBadgeFg;
        badgeEl.textContent = hudBadge;
        right.append(badgeEl);
      }
      if (showRotate) {
        const camBtn = document.createElement('button');
        camBtn.type = 'button';
        camBtn.className = 'guided-hud-icon-btn';
        camBtn.innerHTML = HUD_ROTATE_SVG;
        camBtn.title =
          session.cameraMode === 'platform'
            ? isId
              ? 'Mode: Arah Peron (ketuk ubah)'
              : 'Mode: Platform View (tap to switch)'
            : session.cameraMode === 'forward'
              ? isId
                ? 'Mode: Arah Kereta (ketuk ubah)'
                : 'Mode: Heading Up (tap to switch)'
              : isId
                ? 'Mode: Utara (ketuk ubah)'
                : 'Mode: North Up (tap to switch)';
        camBtn.setAttribute('aria-label', camBtn.title);
        camBtn.addEventListener('click', () => {
          triggerHaptic('tap');
          cb.onToggleCameraMode();
        });
        right.append(camBtn);
      }

      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'guided-hud-icon-btn is-close';
      closeBtn.innerHTML = HUD_CLOSE_SVG;
      closeBtn.title = isId ? 'Tutup Panduan' : 'Exit Guide';
      closeBtn.setAttribute('aria-label', closeBtn.title);
      closeBtn.addEventListener('click', () => {
        triggerHaptic('tap');
        if (curStep.kind === 'ARRIVED') {
          cb.onExit();
        } else {
          this.promptExitConfirm(locale, cb.onExit);
        }
      });
      right.append(closeBtn);

      this.topBarEl.append(left, right);
    }

    // 2. Floating Map Snap-Back Pill (visible when user roamed freely around the map OR is peeking a far train)
    const showSnap = curStep.kind !== 'ARRIVED' && Boolean(context.userRoamed || context.peekingTrainId);
    const snapLabel = context.peekingTrainId
      ? isId
        ? `Kembali ke ${leg?.fromName || 'Stasiun'}`
        : `Back to ${leg?.fromName || 'Station'}`
      : curStep.kind === 'ON_BOARD'
        ? isId
          ? 'Fokus ke Kereta'
          : 'Focus Train'
        : curStep.kind === 'TRANSFER_WALK'
          ? isId
            ? 'Kembali ke Jalur'
            : 'Focus Walkway'
          : isId
            ? 'Kembali ke Peron'
            : 'Back to Platform';
    const snapSig = `${showSnap}:${snapLabel}`;
    if (snapSig !== this.lastSnapSig) {
      this.lastSnapSig = snapSig;
      if (showSnap) {
        this.snapBtnEl.classList.remove('hidden');
        this.snapBtnEl.innerHTML = `${SNAP_CROSSHAIR_SVG}<span>${snapLabel}</span>`;
        this.snapBtnEl.onclick = () => {
          triggerHaptic('tap');
          if (context.peekingTrainId) {
            cb.onReturnToStation();
          } else {
            cb.onSnapBack();
          }
        };
      } else {
        this.snapBtnEl.classList.add('hidden');
      }
    }

    // Screen 12: Arrival Celebration + Rating + Donate (taller finished state + sticky footer)
    if (curStep.kind === 'ARRIVED') {
      const arrivalKey = `${session.savedAtMs}:${session.destId}:${locale}`;
      if (this.renderedArrivalKey === arrivalKey && this.sheetEl.childElementCount > 0) {
        return;
      }
      this.renderedArrivalKey = arrivalKey;
      this.lastSheetSig = arrivalKey;
      this.sheetEl.innerHTML = '';
      this.renderArrivalCard(session, steps, locale, cb);
      return;
    }

    this.renderedArrivalKey = '';
    if (curStep.kind === 'TRANSFER_WALK') {
      const wKey = `${session.savedAtMs}:${stepIdx}`;
      if (this.lastWalkStepKey !== wKey) {
        this.lastWalkStepKey = wKey;
        this.expandedWalkStepIdx = 0;
      }
    }
    const railTrainSig = (context.waitRail?.trains || []).map((x) => `${x.tripId}@${Math.round(x.positionPct)}`).join(',');
    const obSig = context.onBoardTrack
      ? `${context.onBoardTrack.status}:${context.onBoardTrack.stops.map((s) => `${s.stationId}@${s.offsetStops.toFixed(2)}`).join(',')}`
      : '';
    const crowdSubmitted = this.submittedCrowdKeys.has(stepConfirmKey);
    const sheetSig = `${session.savedAtMs}:${stepIdx}:${locale}:${leg?.tripId ?? ''}:${context.etaMin ?? ''}:${context.stopsRemaining ?? ''}:${context.platformText ?? ''}:${context.peekingTrainId ?? ''}:${context.stepConfirmed ? 1 : 0}:${crowdSubmitted ? 1 : 0}:${this.expandedWalkStepIdx}:${railTrainSig}:${obSig}`;
    if (sheetSig === this.lastSheetSig && this.sheetEl.childElementCount > 0) {
      // Fast-path: patch the live departure countdown text in-place (zero DOM rebuild!)
      const depStop = context.onBoardTrack?.stops.find((s) => s.departCountdownSec !== undefined);
      const depEl = this.sheetEl.querySelector('.guided-ob-eta.is-departing');
      if (depStop && depEl) {
        const sec = Math.max(0, Math.round(depStop.departCountdownSec!));
        if (sec <= 3) {
          depEl.textContent = isId ? 'Est. berangkat...' : 'Est. departing...';
        } else if (sec < 60) {
          depEl.textContent = isId ? `Berangkat ~${sec}` : `Departs ~${sec}`;
        } else {
          const m = Math.floor(sec / 60);
          const rem = sec % 60;
          depEl.textContent = isId
            ? rem > 0 ? `Berangkat ~${m}m ${rem}` : `Berangkat ~${m}m`
            : rem > 0 ? `Departs ~${m}m ${rem}` : `Departs ~${m}m`;
        }
      }
      return;
    }
    this.lastSheetSig = sheetSig;
    this.sheetEl.innerHTML = '';

    // 3. Standardized Sheet: Scrollable Body + Sticky Bottom Footer (Tip above CTA!)
    const bodyEl = document.createElement('div');
    bodyEl.className = 'guided-sheet-body';
    const footerEl = document.createElement('div');
    footerEl.className = 'guided-sheet-footer';

    // Continuous Milestone Progress Bar (clickable milestones for passive sync)
    bodyEl.append(this.buildMilestoneBar(steps, stepIdx, routeAccent, locale, cb));

    if (curStep.kind === 'WAIT_PLATFORM' && leg) {
      const isPeeking = Boolean(context.peekingTrainId);
      const peekTrain = isPeeking
        ? context.incomingTrains?.find((x) => x.tripId === context.peekingTrainId)
        : null;

      // Route-colored pastel Hero Boarding Card
      const hero = document.createElement('div');
      hero.className = 'guided-hero-card';
      hero.style.setProperty('--g-accent', routeAccent);

      const hTop = document.createElement('div');
      hTop.className = 'guided-hero-top';
      const hTitle = document.createElement('strong');
      const peekNotSpawned = Boolean(isPeeking && peekTrain && !peekTrain.isActiveOnMap);
      hTitle.textContent = isPeeking
        ? peekTrain?.isOriginatingHere && peekTrain.isActiveOnMap
          ? isId
            ? `KA ${peekTrain.trainNumber} · Persiapan di ${leg.fromName}`
            : `KA ${peekTrain.trainNumber} · Preparing at ${leg.fromName}`
          : peekNotSpawned && peekTrain?.isOriginatingHere
            ? isId
              ? `KA ${peekTrain.trainNumber} · Berangkat dari Sini`
              : `KA ${peekTrain.trainNumber} · Originates Here`
            : peekNotSpawned
              ? isId
                ? `KA ${peekTrain?.trainNumber ?? leg.trainNumber} · Belum Berangkat`
                : `KA ${peekTrain?.trainNumber ?? leg.trainNumber} · Not Yet Departed`
              : isId
                ? `KA ${peekTrain?.trainNumber ?? leg.trainNumber} · Posisi Estimasi`
                : `KA ${peekTrain?.trainNumber ?? leg.trainNumber} · Estimated Position`
        : isId
          ? `Siap di ${leg.fromName}`
          : `Ready at ${leg.fromName}`;
      const hBadge = document.createElement('span');
      hBadge.className = 'guided-hero-badge';
      hBadge.textContent = isPeeking
        ? peekTrain?.isOriginatingHere && peekTrain.isActiveOnMap
          ? isId
            ? 'Persiapan'
            : 'Boarding'
          : peekNotSpawned
            ? isId
              ? 'Jadwal'
              : 'Scheduled'
            : isId
              ? 'Sedang dilihat'
              : 'Viewing'
        : `KA ${leg.trainNumber}`;
      hTop.append(hTitle, hBadge);

      const hSub = document.createElement('div');
      hSub.className = 'guided-hero-sub';
      const depTime = formatClock(peekTrain?.departSec ?? leg.departSec).slice(0, 5);
      hSub.textContent = isPeeking
        ? peekNotSpawned && peekTrain?.isOriginatingHere
          ? isId
            ? `Kereta ini mulai perjalanan dari ${leg.fromName} pukul ${depTime} WIB (${peekTrain.etaMin} mnt lagi · belum tampil di jalur)`
            : `This train starts from ${leg.fromName} at ${depTime} WIB (${peekTrain.etaMin} min · not on track yet)`
          : peekNotSpawned && peekTrain?.firstStationName
            ? isId
              ? `Belum beroperasi · mulai dari ${peekTrain.firstStationName} pukul ${formatClock(peekTrain.firstDepartSec ?? peekTrain.departSec).slice(0, 5)} WIB`
              : `Not running yet · starts from ${peekTrain.firstStationName} at ${formatClock(peekTrain.firstDepartSec ?? peekTrain.departSec).slice(0, 5)} WIB`
            : isId
              ? `Estimasi tiba di ${leg.fromName} pukul ${depTime} WIB (${peekTrain?.etaMin ?? context.etaMin ?? 0} mnt lagi)`
              : `Est. arrival at ${leg.fromName} at ${depTime} WIB (${peekTrain?.etaMin ?? context.etaMin ?? 0} min away)`
        : context.platformText
          ? `${context.platformText} · est. ${depTime} WIB`
          : isId
            ? `${routeShortName} arah ${leg.headsign} · est. ${depTime} WIB`
            : `${routeShortName} toward ${leg.headsign} · est. ${depTime} WIB`;

      hero.append(hTop, hSub);
      bodyEl.append(hero);

      // Always keep the 4-node upstream approach rail visible (even while viewing a train's location!)
      if (context.waitRail && context.waitRail.nodes.length > 0) {
        const wRail = context.waitRail;
        const hasStaggered = wRail.trains.some((tr) => tr.staggerRow === 1);
        const railWrap = document.createElement('div');
        railWrap.className = `callout-rail guided-wait-rail${hasStaggered ? ' has-staggered' : ''}${wRail.isOriginMode ? ' is-origin-mode' : ''}`;
        railWrap.style.setProperty('--accent', routeAccent);

        const track = document.createElement('div');
        track.className = 'callout-rail-track';
        const line = document.createElement('div');
        line.className = 'callout-rail-line';
        track.append(line);

        wRail.nodes.forEach((node, nIdx) => {
          const isFirst = nIdx === 0 && !node.isTarget;
          const isLast = nIdx === wRail.nodes.length - 1 && !node.isTarget;
          const stopEl = document.createElement('div');
          stopEl.className = `callout-rail-stop${node.isTarget ? ' is-target' : ''}${isFirst ? ' is-first' : ''}${isLast ? ' is-last' : ''}`;
          stopEl.style.left = `${node.positionPct}%`;
          const dotEl = document.createElement('span');
          dotEl.className = 'callout-rail-dot';
          const lblEl = document.createElement('span');
          lblEl.className = 'callout-rail-stop-label';
          lblEl.textContent = node.label;
          stopEl.append(dotEl, lblEl);
          track.append(stopEl);
        });

        for (const tr of wRail.trains) {
          const alignRight = !tr.isOutsideWindow && !tr.isDeparting && ((!wRail.isOriginMode && tr.atTarget) || tr.positionPct >= 82);
          const alignLeft = !tr.isOutsideWindow && !tr.isDeparting && !alignRight && ((wRail.isOriginMode && tr.atTarget) || tr.positionPct <= 18);
          const badge = document.createElement('button');
          badge.type = 'button';
          badge.className =
            `callout-rail-train${tr.staggerRow === 1 ? ' is-staggered' : ''}` +
            `${tr.isOutsideWindow ? ' is-outside' : ''}` +
            `${tr.isStandby ? ' is-standby' : ''}` +
            `${tr.isDeparting ? ' is-departing' : ''}` +
            `${alignRight ? ' is-align-right' : ''}` +
            `${alignLeft ? ' is-align-left' : ''}`;
          if (!tr.isOutsideWindow && !alignRight && !alignLeft) {
            badge.style.left = `${Math.max(18, Math.min(82, tr.positionPct))}%`;
          }
          const mins = Math.max(1, Math.round(tr.etaSec / 60));
          const bTxt = document.createElement('span');
          if (tr.isDeparting) {
            bTxt.textContent = isId ? 'Berangkat' : 'Departing';
          } else if (tr.isStandby && tr.isTerminating) {
            bTxt.textContent = isId ? 'Balik arah' : 'Turnaround';
          } else if (tr.isStandby) {
            bTxt.textContent = `Standby · ${mins} ${isId ? 'mnt' : 'm'}`;
          } else if (tr.isOriginating && !tr.atTarget) {
            bTxt.textContent = `${isId ? 'Siap' : 'Ready'} · ${mins} ${isId ? 'mnt' : 'm'}`;
          } else if (tr.atTarget) {
            bTxt.textContent = tr.isOriginating ? (isId ? 'Berangkat' : 'Boarding') : (isId ? 'Tiba' : 'Here');
          } else {
            bTxt.textContent = `${mins} ${isId ? 'mnt' : 'm'}`;
          }
          if (tr.isOutsideWindow) {
            badge.append(createTrainMotionGlyph('OUTSIDE'), bTxt);
          } else if (tr.isStandby) {
            badge.append(createTrainMotionGlyph('STANDBY'), bTxt);
          } else {
            badge.append(bTxt, createTrainMotionGlyph(tr.motionPhase));
          }
          badge.title = `KA ${tr.trainNumber} · ${tr.headsign}`;
          badge.addEventListener('click', () => {
            triggerHaptic('tap');
            cb.onPeekTrain(tr.tripId);
          });
          track.append(badge);
        }

        railWrap.append(track);
        const standbyTr = wRail.trains.find((tr) => tr.isStandby);
        if (standbyTr) {
          const hint = document.createElement('div');
          hint.className = 'callout-rail-standby-hint';
          hint.textContent = standbyTr.isTerminating
            ? isId
              ? 'Perjalanan berakhir di stasiun ini · Penumpang turun sebelum balik arah (estimasi jadwal)'
              : 'Trip ends here · Train empties before turnaround (schedule estimate)'
            : isId
              ? 'Menunggu jadwal keberangkatan berikutnya · Pembukaan pintu mengikuti petugas (estimasi jadwal)'
              : 'Waiting for next scheduled departure · Door opening follows station staff (schedule estimate)';
          railWrap.append(hint);
        }
        bodyEl.append(railWrap);
      }

      // 2 incoming train peek cards (route-colored link accent)
      if (context.incomingTrains && context.incomingTrains.length > 0) {
        const incList = document.createElement('div');
        incList.className = 'guided-incoming-list';
        for (const inc of context.incomingTrains.slice(0, 2)) {
          const isCurPeek = context.peekingTrainId === inc.tripId;
          const card = document.createElement('button');
          card.type = 'button';
          card.className = `guided-incoming-card${isCurPeek ? ' is-peeking' : ''}`;
          card.style.setProperty('--g-accent', routeAccent);
          const etaLabel =
            inc.etaMin <= 0 ? (isId ? 'Segera tiba' : 'Now') : `${inc.etaMin} ${isId ? 'mnt' : 'min'}`;
          const actionHint = isCurPeek
            ? formatClock(inc.departSec).slice(0, 5)
            : inc.isActiveOnMap && inc.isOriginatingHere
              ? isId
                ? 'Persiapan · Lihat ›'
                : 'Boarding · View ›'
              : !inc.isActiveOnMap && inc.isOriginatingHere
                ? isId
                  ? 'Mulai dr sini'
                  : 'Starts here'
                : !inc.isActiveOnMap
                  ? isId
                    ? 'Jadwal ›'
                    : 'Scheduled ›'
                  : isId
                    ? 'Lihat ›'
                    : 'Peek ›';
          card.innerHTML = `<div class="guided-inc-left"><strong>KA ${inc.trainNumber}${
            isCurPeek ? (isId ? ' · Aktif' : ' · Active') : ''
          }</strong><span class="guided-inc-meta">${etaLabel} · ${actionHint}</span></div>`;
          card.addEventListener('click', () => {
            triggerHaptic('tap');
            cb.onPeekTrain(inc.tripId);
          });
          incList.append(card);
        }
        bodyEl.append(incList);
      }

      // Subtle station/platform confirmation -> inline crowd report strip (only if explicitly confirmed!)
      bodyEl.append(
        this.buildConfirmedCrowdStrip({
          stepConfirmKey,
          confirmed: Boolean(context.stepConfirmed),
          targetType: 'station',
          targetId: leg.fromId,
          confirmPrompt: isId ? `Sudah di peron ${leg.fromName}?` : `At ${leg.fromName} platform?`,
          confirmCta: isId ? 'Ya, di peron' : 'Yes, here',
          crowdPrompt: isId ? 'Kepadatan peron?' : 'Platform crowd?',
          locale,
          onConfirm: () => cb.onConfirmAtPlatform(stepConfirmKey),
          onSubmitCrowd: cb.onSubmitCrowd,
        }),
      );

      // Sticky Footer: Tip ABOVE button — big black CTA ALWAYS remains the boarding confirmation button!
      const activeBoardTrainNum = peekTrain?.trainNumber ?? leg.trainNumber;
      const tip = document.createElement('div');
      tip.className = 'guided-footer-tip';
      tip.textContent = isPeeking
        ? isId
          ? `Menampilkan posisi KA ${activeBoardTrainNum} relatif ke ${leg.fromName} · ketuk tombol hitam jika sudah naik`
          : `Showing KA ${activeBoardTrainNum} relative to ${leg.fromName} · tap black button once on board`
        : isId
          ? 'Ketuk KA di atas untuk lihat posisinya · konfirmasi naik lewat tombol di bawah'
          : 'Tap a train above to view its position · confirm boarding below';
      footerEl.append(tip);

      const actRow = document.createElement('div');
      actRow.className = 'jp-dual-cta';

      const shiftWrap = document.createElement('div');
      shiftWrap.className = 'guided-shift-group';
      const prevT = document.createElement('button');
      prevT.type = 'button';
      prevT.className = 'jp-btn-soft is-icon';
      prevT.textContent = '‹';
      prevT.title = isId ? 'Kereta sebelumnya' : 'Earlier train';
      prevT.setAttribute('aria-label', prevT.title);
      prevT.addEventListener('click', () => {
        triggerHaptic('tap');
        cb.onShiftTrain(-1);
      });
      const nextT = document.createElement('button');
      nextT.type = 'button';
      nextT.className = 'jp-btn-soft is-icon';
      nextT.textContent = '›';
      nextT.title = isId ? 'Kereta berikutnya' : 'Later train';
      nextT.setAttribute('aria-label', nextT.title);
      nextT.addEventListener('click', () => {
        triggerHaptic('tap');
        cb.onShiftTrain(1);
      });
      shiftWrap.append(prevT, nextT);

      const boardBtn = document.createElement('button');
      boardBtn.type = 'button';
      boardBtn.className = 'jp-instant-wide-btn jp-grow';
      boardBtn.textContent = isId
        ? `Naik KA ${activeBoardTrainNum} Sekarang →`
        : `Board KA ${activeBoardTrainNum} Now →`;
      boardBtn.addEventListener('click', () => {
        triggerHaptic('tap');
        cb.onSelectStep(stepIdx + 1, true);
      });
      actRow.append(shiftWrap, boardBtn);
      footerEl.append(actRow);
    } else if (curStep.kind === 'ON_BOARD' && leg) {
      // Dynamic route-colored On-Board Hero Card
      const hero = document.createElement('div');
      hero.className = 'guided-hero-card';
      hero.style.setProperty('--g-accent', routeAccent);

      const hTop = document.createElement('div');
      hTop.className = 'guided-hero-top';
      const hTitle = document.createElement('strong');
      hTitle.textContent = isId ? `Menuju Stasiun ${leg.toName}` : `Heading to ${leg.toName}`;
      const hBadge = document.createElement('span');
      hBadge.className = 'guided-hero-badge';
      hBadge.textContent =
        context.stopsRemaining !== null
          ? isId
            ? `${context.stopsRemaining} stasiun lagi`
            : `${context.stopsRemaining} stops left`
          : `KA ${leg.trainNumber}`;
      hTop.append(hTitle, hBadge);

      const hSub = document.createElement('div');
      hSub.className = 'guided-hero-sub';
      hSub.textContent = isId
        ? `Estimasi tiba ${formatClock(leg.arriveSec).slice(0, 5)} WIB · ${routeShortName} arah ${leg.headsign}`
        : `Est. arrival ${formatClock(leg.arriveSec).slice(0, 5)} WIB · ${routeShortName} toward ${leg.headsign}`;

      hero.append(hTop, hSub);
      bodyEl.append(hero);

      // Train-Centered Live Moving Track Illustration (train locked at center; track & station nodes slide right->left)
      if (context.onBoardTrack && context.onBoardTrack.stops.length > 0) {
        const ob = context.onBoardTrack;
        const obWrap = document.createElement('div');
        obWrap.className = `guided-ob-rail is-${ob.status.toLowerCase()}`;
        obWrap.style.setProperty('--g-accent', routeAccent);

        const stBar = document.createElement('div');
        stBar.className = 'guided-ob-status-row';
        const stLeft = document.createElement('span');
        stLeft.className = 'guided-ob-status-pill';
        const dot = document.createElement('span');
        dot.className = 'guided-ob-status-dot';
        const stTxt = document.createElement('span');
        stTxt.textContent = isId ? ob.statusLabelId : ob.statusLabelEn;
        stLeft.append(dot, stTxt);

        const stRight = document.createElement('span');
        stRight.className = 'guided-ob-next-eta';
        stRight.textContent =
          ob.status === 'STOPPED'
            ? isId
              ? 'Di stasiun'
              : 'At station'
            : ob.nextEtaMin <= 0
              ? isId
                ? 'Segera tiba'
                : 'Arriving'
              : `${ob.nextEtaMin} ${isId ? 'mnt' : 'min'}`;
        stBar.append(stLeft, stRight);

        const viewport = document.createElement('div');
        viewport.className = 'guided-ob-viewport';
        const railLine = document.createElement('div');
        railLine.className = 'guided-ob-line';
        const railPassed = document.createElement('div');
        railPassed.className = 'guided-ob-line-passed';
        viewport.append(railLine, railPassed);

        // Moving station nodes positioned via GPU translate3d relative to centered train (zero layout reflow!)
        for (const sNode of ob.stops) {
          const el = document.createElement('div');
          el.className = `guided-ob-stop${sNode.isPassed ? ' is-passed' : ''}${sNode.isTarget ? ' is-target' : ''}`;
          el.style.transform = `translate3d(${Math.round(sNode.offsetStops * 110)}px, 0, 0) translateX(-50%)`;
          const nd = document.createElement('span');
          nd.className = 'guided-ob-dot';
          const nl = document.createElement('span');
          nl.className = 'guided-ob-label';
          nl.textContent = sNode.name;
          el.append(nd, nl);
          if (sNode.departCountdownSec !== undefined) {
            const ne = document.createElement('span');
            ne.className = 'guided-ob-eta is-departing';
            const sec = Math.max(0, Math.round(sNode.departCountdownSec));
            if (sec <= 3) {
              ne.textContent = isId ? 'Est. berangkat...' : 'Est. departing...';
            } else if (sec < 60) {
              ne.textContent = isId ? `Berangkat ~${sec}` : `Departs ~${sec}`;
            } else {
              const m = Math.floor(sec / 60);
              const rem = sec % 60;
              ne.textContent = isId
                ? rem > 0 ? `Berangkat ~${m}m ${rem}` : `Berangkat ~${m}m`
                : rem > 0 ? `Departs ~${m}m ${rem}` : `Departs ~${m}m`;
            }
            el.append(ne);
          } else if (!sNode.isPassed && sNode.offsetStops > 0.12) {
            const ne = document.createElement('span');
            ne.className = 'guided-ob-eta';
            ne.textContent = sNode.etaMin <= 0 ? (isId ? '<1m' : '<1m') : `${sNode.etaMin}m`;
            el.append(ne);
          }
          viewport.append(el);
        }

        // Centered Train Marker (always locked dead-center!)
        const trainPin = document.createElement('div');
        trainPin.className = 'guided-ob-train-pin';
        const numSpan = document.createElement('span');
        numSpan.className = 'guided-ob-train-num';
        numSpan.textContent = `KA ${leg.trainNumber}`;
        const obMotionState =
          ob.status === 'STOPPED'
            ? 'STOPPED'
            : ob.status === 'DEPARTING' || ob.status === 'ARRIVING'
              ? 'TRANSITION'
              : 'MOVING';
        trainPin.append(numSpan, createTrainMotionGlyph(obMotionState));
        viewport.append(trainPin);

        obWrap.append(stBar, viewport);
        bodyEl.append(obWrap);
      }

      // Subtle inline crowd strip (ONLY shown when user explicitly confirmed boarding!)
      if (context.stepConfirmed) {
        bodyEl.append(
          this.buildConfirmedCrowdStrip({
            stepConfirmKey,
            confirmed: true,
            targetType: 'train',
            targetId: leg.tripId,
            confirmPrompt: '',
            confirmCta: '',
            crowdPrompt: isId ? 'Kepadatan gerbong?' : 'Carriage crowd?',
            locale,
            onConfirm: () => {},
            onSubmitCrowd: cb.onSubmitCrowd,
          }),
        );
      }

      // Sticky Footer: Tip ABOVE button!
      const tip = document.createElement('div');
      tip.className = 'guided-footer-tip';
      tip.textContent = isId
        ? `Mengikuti jadwal KA ${leg.trainNumber} · geser peta bebas kapan saja`
        : `Following KA ${leg.trainNumber} schedule · pan map freely anytime`;
      footerEl.append(tip);

      const nextBtn = document.createElement('button');
      nextBtn.type = 'button';
      nextBtn.className = 'jp-instant-wide-btn';
      const nextStep = steps[stepIdx + 1];
      nextBtn.textContent =
        nextStep?.kind === 'TRANSFER_WALK'
          ? isId
            ? `Sudah Turun di ${leg.toName} →`
            : `Alighted at ${leg.toName} →`
          : isId
            ? `Sudah Tiba di ${leg.toName} →`
            : `Arrived at ${leg.toName} →`;
      nextBtn.addEventListener('click', () => {
        triggerHaptic(nextStep?.kind === 'ARRIVED' ? 'arrive' : 'transfer');
        cb.onSelectStep(stepIdx + 1, true);
      });
      footerEl.append(nextBtn);
    } else if (curStep.kind === 'TRANSFER_WALK' && curStep.transferIndex !== undefined) {
      const tr = session.option.transfers?.[curStep.transferIndex];
      const nextLeg = session.option.legs[curStep.legIndex + 1];
      const walkPath = tr?.pedestrianTransferId ? getPedestrianTransferById(tr.pedestrianTransferId) : undefined;
      const isReverse = Boolean(walkPath && tr && tr.fromStationId === walkPath.toStationId);
      const rawSteps = walkPath
        ? isReverse
          ? walkPath.stepsReverse
          : walkPath.stepsForward
        : [
            {
              icon: 'exit' as WalkStepIcon,
              titleId: `Keluar dari ${tr?.fromStationName || 'peron sebelumnya'}`,
              titleEn: `Exit ${tr?.fromStationName || 'previous platform'}`,
              metaId: tr && tr.walkMin > 0 ? `~${tr.walkMin} mnt` : isId ? 'Transit antar peron' : 'Platform transfer',
              metaEn: tr && tr.walkMin > 0 ? `~${tr.walkMin} min` : 'Platform transfer',
              tagsId: ['Ikuti Papan Penunjuk'],
              tagsEn: ['Follow Signage'],
              id: isId
                ? 'Ikuti papan penunjuk arah resmi di stasiun menuju peron lintas berikutnya.'
                : 'Follow official station signage toward the connecting line platform.',
              en: 'Follow official station signage toward the connecting line platform.',
            },
          ];

      // Expandable Walking Accordion with SVG icons & public landmark details!
      const accList = document.createElement('div');
      accList.className = 'guided-walk-accordion';

      rawSteps.forEach((ws, wIdx) => {
        const isOpen = this.expandedWalkStepIdx === wIdx;
        const item = document.createElement('div');
        item.className = `guided-walk-item${isOpen ? ' is-open' : ''}`;

        const headBtn = document.createElement('button');
        headBtn.type = 'button';
        headBtn.className = 'guided-walk-head';
        headBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');

        const icoBox = document.createElement('span');
        icoBox.className = 'guided-walk-ico';
        icoBox.innerHTML = WALK_STEP_ICON_SVGS[ws.icon] || WALK_STEP_ICON_SVGS.straight;

        const txtCol = document.createElement('div');
        txtCol.className = 'guided-walk-head-txt';
        const titleStr = isId
          ? ws.titleId || `Langkah ${wIdx + 1}`
          : ws.titleEn || `Step ${wIdx + 1}`;
        const metaStr = isId ? ws.metaId || '' : ws.metaEn || '';
        const tStrong = document.createElement('strong');
        tStrong.textContent = `${wIdx + 1}. ${titleStr}`;
        txtCol.append(tStrong);
        if (metaStr) {
          const tMeta = document.createElement('span');
          tMeta.textContent = metaStr;
          txtCol.append(tMeta);
        }

        const chev = document.createElement('span');
        chev.className = 'guided-walk-chev';
        chev.innerHTML = CHEV_DOWN_SVG;

        headBtn.append(icoBox, txtCol, chev);
        headBtn.addEventListener('click', () => {
          triggerHaptic('tap');
          this.expandedWalkStepIdx = isOpen ? -1 : wIdx;
          this.lastSheetSig = '';
          this.render(session, locale, context, cb);
        });
        item.append(headBtn);

        if (isOpen) {
          const det = document.createElement('div');
          det.className = 'guided-walk-body';
          const desc = document.createElement('p');
          desc.textContent = isId ? ws.id : ws.en;
          det.append(desc);

          const tags = isId ? ws.tagsId : ws.tagsEn;
          if (tags && tags.length > 0) {
            const tagRow = document.createElement('div');
            tagRow.className = 'guided-walk-tags';
            for (const tg of tags) {
              const pillEl = document.createElement('span');
              pillEl.className = 'guided-walk-tag';
              pillEl.textContent = tg;
              tagRow.append(pillEl);
            }
            det.append(tagRow);
          }
          item.append(det);
        }
        accList.append(item);
      });
      bodyEl.append(accList);

      // Sticky Footer: Next train tip ABOVE button!
      const tip = document.createElement('div');
      tip.className = 'guided-footer-tip';
      tip.textContent = nextLeg
        ? isId
          ? `Lanjutan: KA ${nextLeg.trainNumber} → ${nextLeg.headsign} (${formatClock(nextLeg.departSec).slice(0, 5)} WIB)`
          : `Next: KA ${nextLeg.trainNumber} → ${nextLeg.headsign} (${formatClock(nextLeg.departSec).slice(0, 5)} WIB)`
        : isId
          ? 'Ketuk langkah di atas untuk detail arah & fasilitas'
          : 'Tap any step above for landmarks & access details';
      footerEl.append(tip);

      const contBtn = document.createElement('button');
      contBtn.type = 'button';
      contBtn.className = 'jp-instant-wide-btn';
      contBtn.textContent = isId
        ? `Sudah Tiba di ${nextLeg?.fromName || 'Stasiun Berikutnya'} →`
        : `Arrived at ${nextLeg?.fromName || 'Next Station'} →`;
      contBtn.addEventListener('click', () => {
        triggerHaptic('tap');
        cb.onSelectStep(stepIdx + 1, true);
      });
      footerEl.append(contBtn);
    }

    this.sheetEl.append(bodyEl, footerEl);
  }

  private buildMilestoneBar(
    steps: GuidedStepDescriptor[],
    activeIdx: number,
    accentColor: string,
    locale: Locale,
    cb: GuidedOverlayCallbacks,
  ): HTMLElement {
    const isId = locale === 'id';
    const wrap = document.createElement('div');
    wrap.className = 'guided-milestone-wrap';
    wrap.style.setProperty('--g-accent', accentColor);

    const track = document.createElement('div');
    track.className = 'guided-milestone-track';
    const fill = document.createElement('div');
    fill.className = 'guided-milestone-fill';
    const pct = steps.length <= 1 ? 100 : Math.max(12, Math.round(((activeIdx + 1) / steps.length) * 100));
    fill.style.width = `${pct}%`;
    track.append(fill);

    const labels = document.createElement('div');
    labels.className = 'guided-milestone-labels';
    steps.forEach((st, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      const isCur = idx === activeIdx;
      const isDone = idx < activeIdx;
      btn.className = `guided-milestone-btn${isCur ? ' is-current' : isDone ? ' is-done' : ''}`;
      btn.textContent = isId ? st.labelId : st.labelEn;
      btn.addEventListener('click', () => {
        triggerHaptic('tap');
        cb.onSelectStep(idx, false);
      });
      labels.append(btn);
    });

    wrap.append(track, labels);
    return wrap;
  }

  private buildConfirmedCrowdStrip(opts: {
    stepConfirmKey: string;
    confirmed: boolean;
    targetType: CrowdTargetType;
    targetId: string;
    confirmPrompt: string;
    confirmCta: string;
    crowdPrompt: string;
    locale: Locale;
    onConfirm: () => void;
    onSubmitCrowd: (targetType: CrowdTargetType, targetId: string, level: number) => Promise<boolean>;
  }): HTMLElement {
    const isId = opts.locale === 'id';
    const strip = document.createElement('div');
    strip.className = 'guided-crowd-strip';

    if (this.submittedCrowdKeys.has(opts.stepConfirmKey)) {
      strip.classList.add('is-done');
      strip.textContent = isId
        ? '✓ Terima kasih · Laporan kepadatan komunitas tercatat'
        : '✓ Thanks · Community crowd report recorded';
      return strip;
    }

    if (!opts.confirmed) {
      const lbl = document.createElement('span');
      lbl.className = 'guided-crowd-label';
      lbl.textContent = opts.confirmPrompt;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'guided-crowd-confirm-btn';
      btn.textContent = opts.confirmCta;
      btn.addEventListener('click', () => {
        triggerHaptic('tap');
        opts.onConfirm();
      });
      strip.append(lbl, btn);
      return strip;
    }

    const lbl = document.createElement('span');
    lbl.className = 'guided-crowd-label';
    lbl.textContent = opts.crowdPrompt;

    const chips = document.createElement('div');
    chips.className = 'guided-crowd-chips';
    const levels: Array<{ level: number; id: string; en: string }> = [
      { level: 1, id: 'Sepi', en: 'Quiet' },
      { level: 2, id: 'Normal', en: 'Normal' },
      { level: 4, id: 'Ramai', en: 'Busy' },
      { level: 5, id: 'Padat', en: 'Packed' },
    ];
    for (const lv of levels) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'guided-crowd-chip';
      b.textContent = isId ? lv.id : lv.en;
      b.addEventListener('click', async () => {
        b.disabled = true;
        triggerHaptic('pin');
        const ok = await opts.onSubmitCrowd(opts.targetType, opts.targetId, lv.level);
        if (ok) {
          this.submittedCrowdKeys.add(opts.stepConfirmKey);
          strip.classList.add('is-done');
          strip.innerHTML = isId
            ? '✓ Terima kasih · Laporan kepadatan komunitas tercatat'
            : '✓ Thanks · Community crowd report recorded';
        } else {
          b.disabled = false;
        }
      });
      chips.append(b);
    }
    strip.append(lbl, chips);
    return strip;
  }

  private renderArrivalCard(
    session: ActiveGuidedSession,
    steps: GuidedStepDescriptor[],
    locale: Locale,
    cb: GuidedOverlayCallbacks,
  ): void {
    const isId = locale === 'id';
    const lastLeg = session.option.legs[session.option.legs.length - 1];
    const destName = lastLeg?.toName || session.destId;
    const sessionKey = `${session.savedAtMs}:${session.destId}`;
    const alreadyRated = this.ratedSessionKey === sessionKey;

    const bodyEl = document.createElement('div');
    bodyEl.className = 'guided-sheet-body guided-arrival-body';
    const footerEl = document.createElement('div');
    footerEl.className = 'guided-sheet-footer';

    bodyEl.append(this.buildMilestoneBar(steps, steps.length - 1, '#0f172a', locale, cb));

    const hero = document.createElement('div');
    hero.className = 'guided-arrival-hero';
    const title = document.createElement('h3');
    title.className = 'guided-arrival-title';
    title.textContent = isId ? `Tiba di ${destName}!` : `Arrived at ${destName}!`;
    const sub = document.createElement('div');
    sub.className = 'guided-arrival-sub';
    sub.textContent = `${session.title} · ${variantLabel(session.variant, locale)} · ${formatRp(
      session.estimatedFareRp,
    )}`;
    hero.append(title, sub);
    bodyEl.append(hero);

    const stats = document.createElement('div');
    stats.className = 'jp-stats-row';
    const transfers = Math.max(0, session.option.legs.length - 1);
    for (const [v, l] of [
      [`${session.option.totalDurationMin} ${isId ? 'mnt' : 'min'}`, isId ? 'Durasi' : 'Duration'],
      [`${session.option.legs.length}`, isId ? 'Kereta' : 'Trains'],
      [`${transfers}x`, 'Transit'],
    ]) {
      const b = document.createElement('div');
      b.className = 'jp-stat-box';
      b.innerHTML = `<strong>${v}</strong><span>${l}</span>`;
      stats.append(b);
    }
    bodyEl.append(stats);

    // 5-star rating + optional feedback input
    const rateBox = document.createElement('div');
    rateBox.className = 'guided-rate-box';
    if (alreadyRated) {
      rateBox.innerHTML = `<div class="guided-rate-thanks">${
        isId ? 'Terima kasih atas penilaian & masukanmu!' : 'Thanks for your rating & feedback!'
      }</div>`;
    } else {
      const rLbl = document.createElement('div');
      rLbl.className = 'guided-rate-label';
      rLbl.textContent = isId ? 'Bagaimana panduan perjalanan ini?' : 'How was this journey guide?';

      const stars = document.createElement('div');
      stars.className = 'guided-stars-row';
      const starBtns: HTMLButtonElement[] = [];
      const refreshStars = () => {
        starBtns.forEach((b, idx) => {
          const lit = idx < this.selectedRating;
          b.classList.toggle('is-lit', lit);
          b.textContent = lit ? '★' : '☆';
        });
      };
      for (let i = 1; i <= 5; i++) {
        const sb = document.createElement('button');
        sb.type = 'button';
        sb.className = 'guided-star-btn';
        sb.setAttribute('aria-label', `${i} / 5`);
        sb.addEventListener('click', () => {
          this.selectedRating = i;
          triggerHaptic('tap');
          refreshStars();
        });
        starBtns.push(sb);
        stars.append(sb);
      }
      refreshStars();

      const noteRow = document.createElement('div');
      noteRow.className = 'guided-note-row';
      const noteInp = document.createElement('input');
      noteInp.type = 'text';
      noteInp.maxLength = 280;
      noteInp.className = 'guided-note-input';
      noteInp.placeholder = isId ? 'Tulis saran singkat (opsional)...' : 'Quick feedback (optional)...';

      const sendBtn = document.createElement('button');
      sendBtn.type = 'button';
      sendBtn.className = 'jp-btn-dark';
      sendBtn.textContent = isId ? 'Kirim' : 'Send';
      sendBtn.addEventListener('click', async () => {
        const rating = this.selectedRating || 5;
        sendBtn.disabled = true;
        triggerHaptic('pin');
        const modes = [...new Set(session.option.legs.map((l) => getRouteModePref(l.routeId)))].join(',');
        const isAndroid =
          typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent);
        await submitJourneyFeedback({
          rating,
          note: noteInp.value.trim(),
          originId: session.originId,
          destId: session.destId,
          variant: session.variant,
          modes,
          source: session.source,
          platform: isAndroid ? 'android' : 'web',
        });
        this.ratedSessionKey = sessionKey;
        this.selectedRating = 0;
        rateBox.innerHTML = `<div class="guided-rate-thanks">${
          isId ? 'Terima kasih atas penilaian & masukanmu!' : 'Thanks for your rating & feedback!'
        }</div>`;
      });

      noteRow.append(noteInp, sendBtn);
      rateBox.append(rLbl, stars, noteRow);
    }
    bodyEl.append(rateBox);

    // Sticky Footer: Rute Pulang / Selesai + Donate & Bug links
    const doneBtns = document.createElement('div');
    doneBtns.className = 'jp-dual-cta';
    const revBtn = document.createElement('button');
    revBtn.type = 'button';
    revBtn.className = 'jp-btn-soft jp-grow';
    revBtn.textContent = isId ? 'Rute Pulang' : 'Return Trip';
    revBtn.addEventListener('click', () => {
      triggerHaptic('tap');
      cb.onReverseTrip();
    });
    const finBtn = document.createElement('button');
    finBtn.type = 'button';
    finBtn.className = 'jp-instant-wide-btn jp-grow';
    finBtn.textContent = isId ? 'Selesai' : 'Done';
    finBtn.addEventListener('click', () => {
      triggerHaptic('tap');
      cb.onExit();
    });
    doneBtns.append(revBtn, finBtn);

    const supportRow = document.createElement('div');
    supportRow.className = 'guided-support-row';
    const qrisBtn = document.createElement('button');
    qrisBtn.type = 'button';
    qrisBtn.className = 'donate-footer-btn is-qris';
    qrisBtn.textContent = isId ? '♡ Dukung (QRIS)' : '♡ Support (QRIS)';
    qrisBtn.addEventListener('click', () => cb.onOpenQris());

    const bugLink = document.createElement('a');
    bugLink.className = 'donate-footer-btn';
    bugLink.href = COMMUNITY_LINKS.feedbackUrl;
    bugLink.target = '_blank';
    bugLink.rel = 'noopener noreferrer';
    bugLink.textContent = isId ? 'Lapor Bug ↗' : 'Report Bug ↗';
    supportRow.append(qrisBtn, bugLink);

    footerEl.append(doneBtns, supportRow);
    this.sheetEl.append(bodyEl, footerEl);
  }
}
