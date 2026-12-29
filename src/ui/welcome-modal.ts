import {
  DEFAULT_ENABLED_ROUTES,
  getRouteMode,
  ROUTE_COLORS,
  ROUTE_ORDER,
  TRANSIT_MODES,
  type Locale,
  type RouteId,
  type TransitMode,
} from '../data/types.js';
import { t } from '../lib/i18n.js';

const STORAGE_KEY = 'trakarta-v2-intro-dismissed-at';
const WEEKEND_STORAGE_KEY = 'trakarta-v2-weekend-dismissed-at';
const ONBOARDING_DONE_KEY = 'trakarta-v2-onboarding-done';
export const INTRO_RESET_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

const WIZARD_MODE_SVGS: Record<TransitMode, string> = {
  KRL:
    '<svg class="mode-logo-svg" viewBox="0 0 24 20" aria-hidden="true">' +
    '<path d="M18.8 1.5C11.4 1.2 4.6 5.2 2.4 10.6 0.6 15.1 4.2 18.8 10.6 18.8c2.6 0 4.6-.4 6-1l1.2-3.4c-1.8.8-3.8 1.2-5.9 1.2-3.6 0-5.4-1.6-4.5-4.4 1-3 4.8-5.6 9.8-5.7l1.6-4Z" fill="#E31E24"/>' +
    '<path d="M19.8 2.4 14.2 7.2l4.2.5 1.4-5.3Z" fill="#FDB913"/>' +
    '</svg>',
  MRT:
    '<svg class="mode-logo-svg" viewBox="0 0 26 20" aria-hidden="true">' +
    '<path d="M2.2 17.8 5.4 5.2C6 2.8 7.5 1.8 9.2 1.8c1.6 0 2.6 1 2.2 3.1L9.6 13c-.3 1.3.1 2.1 1 2.1.8 0 1.4-.7 1.8-2.1l1.9-7.8c.6-2.4 2.1-3.4 3.8-3.4 1.6 0 2.6 1 2.2 3.1L18.5 12h-3l1.7-6.6c.2-.9-.1-1.4-.8-1.4-.6 0-1.1.5-1.4 1.5l-1.9 7.8c-.7 2.8-2.3 4.4-4.6 4.4-1.9 0-3-1.4-2.5-3.8l1.6-6.5c.2-.9-.1-1.4-.8-1.4-.6 0-1.1.5-1.4 1.5L3.8 17.8H2.2Z" fill="#0055A5"/>' +
    '<path d="M15.1 13.4h3l-.5 1.9c-.3 1.2.1 1.9 1.1 1.9 1.1 0 1.8-.8 2.2-2.4L23.8 2.2h3l-3.1 12.6c-.8 3.2-2.6 4.8-5.3 4.8-2.4 0-3.8-1.6-3.3-4.2l.4-2Z" fill="#39B54A"/>' +
    '</svg>',
  LRT:
    '<svg class="mode-logo-svg" viewBox="0 0 28 18" aria-hidden="true">' +
    '<path d="M7.6 3.2c-3 0-5.4 2.5-5.4 5.8s2.4 5.8 5.4 5.8c2.2 0 4-1.3 5.8-3.6l1.2-1.5 1.2 1.5c1.8 2.3 3.6 3.6 5.8 3.6 3 0 5.4-2.5 5.4-5.8S24.6 3.2 21.6 3.2c-2.2 0-4 1.3-5.8 3.6l-1.2 1.5-1.2-1.5C11.6 4.5 9.8 3.2 7.6 3.2Zm0 2.7c1.2 0 2.3.8 3.8 2.8l.4.5-.4.5c-1.5 2-2.6 2.8-3.8 2.8-1.6 0-2.8-1.4-2.8-3.3s1.2-3.3 2.8-3.3Zm14 0c1.6 0 2.8 1.4 2.8 3.3s-1.2 3.3-2.8 3.3c-1.2 0-2.3-.8-3.8-2.8l-.4-.5.4-.5c1.5-2 2.6-2.8 3.8-2.8Z" fill="#E31E24"/>' +
    '</svg>',
};

export interface WelcomeModalOptions {
  getEnabledRoutes?: () => readonly RouteId[];
  onApplyEnabledRoutes?: (routes: readonly RouteId[]) => void;
}

/**
 * Editable community & donation links.
 * Replace `feedbackUrl`, `officialDataUrl`, and drop your QRIS image at `public/qris.png`
 * whenever ready.
 */
export const COMMUNITY_LINKS = {
  /** Thread / Discord URL for general feedback & bug reports */
  feedbackUrl: 'https://www.threads.com/@iputra07',
  /** Thread / Discord URL for helping with official API/data access */
  officialDataUrl: 'https://www.threads.com/@iputra07',
  /** Public GitHub repository */
  githubUrl: 'https://github.com/kabouls/trakarta',
  /** Relative path to your QRIS QR code image placed in `public/qris.png` */
  qrisImagePath: './qris.png',
};

const PUBLIC_SOURCES = [
  {
    nameId: 'DJKA Kemenhub (GAPEKA Jawa 2026 Resmi)',
    nameEn: 'DJKA Kemenhub (Official GAPEKA 2026 Decree)',
    descId: 'Lampiran II KP-DJKA 116/2026 (berlaku 1 Des 2026 · 1.159 perjalanan KRL).',
    descEn: 'Annex II KP-DJKA 116/2026 (effective 1 Dec 2026 · 1,159 KRL trips).',
    url: 'https://djka.kemenhub.go.id/uploads/202611/KP%20DJKA%20116%20TAHUN%202026%20GAPEKA%20JAWA.pdf',
    host: 'djka.kemenhub.go.id',
  },
  {
    nameId: 'KAI Commuter (Info Layanan KRL)',
    nameEn: 'KAI Commuter (KRL Service Info)',
    descId: 'Portal jadwal & pengumuman operasional resmi KAI Commuter.',
    descEn: 'Official KAI Commuter timetable & service announcements.',
    url: 'https://commuterline.id/',
    host: 'commuterline.id',
  },
  {
    nameId: 'PT MRT Jakarta (Referensi Headway Lin Utara–Selatan)',
    nameEn: 'PT MRT Jakarta (North–South Line Headway Reference)',
    descId: 'Estimasi jadwal berbasis headway resmi (5 mnt sibuk / 10 mnt reguler · 13 stasiun).',
    descEn: 'Schedule estimate from published headways (5 min peak / 10 min off-peak · 13 stations).',
    url: 'https://jakartamrt.co.id/id/peta-jalur-dan-jadwal',
    host: 'jakartamrt.co.id',
  },
  {
    nameId: 'OpenStreetMap (Geometri Rel & Stasiun)',
    nameEn: 'OpenStreetMap (Track & Station Geometry)',
    descId: 'Data peta terbuka untuk jalur kandidat & lokasi stasiun.',
    descEn: 'Open map data for candidate rail geometry & stations.',
    url: 'https://www.openstreetmap.org/',
    host: 'openstreetmap.org',
  },
  {
    nameId: 'OpenFreeMap / OpenMapTiles (Peta Dasar)',
    nameEn: 'OpenFreeMap / OpenMapTiles (Vector Basemap)',
    descId: 'Peta dasar vektor ringan gratis untuk tampilan wilayah.',
    descEn: 'Free lightweight vector basemap tiles.',
    url: 'https://openfreemap.org/',
    host: 'openfreemap.org',
  },
] as const;

export function isOnboardingCompleted(): boolean {
  try {
    return localStorage.getItem(ONBOARDING_DONE_KEY) === '1';
  } catch {
    return false;
  }
}

export function markOnboardingCompleted(): void {
  try {
    localStorage.setItem(ONBOARDING_DONE_KEY, '1');
  } catch {
    // Ignore storage quota / private-mode restrictions
  }
}

export function shouldShowWelcomeModal(nowMs = Date.now()): boolean {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return true;
    const dismissedAt = Number(raw);
    if (!Number.isFinite(dismissedAt)) return true;
    return nowMs - dismissedAt >= INTRO_RESET_MS;
  } catch {
    return true;
  }
}

export function markWelcomeDismissed(neverShowFor7Days: boolean, nowMs = Date.now()): void {
  try {
    if (neverShowFor7Days) {
      localStorage.setItem(STORAGE_KEY, String(nowMs));
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota / private-mode restrictions
  }
}

export function shouldShowWeekendModal(isWeekend: boolean, nowMs = Date.now()): boolean {
  if (!isWeekend) return false;
  try {
    const raw = localStorage.getItem(WEEKEND_STORAGE_KEY);
    if (!raw) return true;
    const dismissedAt = Number(raw);
    if (!Number.isFinite(dismissedAt)) return true;
    return nowMs - dismissedAt >= INTRO_RESET_MS;
  } catch {
    return true;
  }
}

export function markWeekendDismissed(neverShowFor7Days: boolean, nowMs = Date.now()): void {
  try {
    if (neverShowFor7Days) {
      localStorage.setItem(WEEKEND_STORAGE_KEY, String(nowMs));
    } else {
      localStorage.removeItem(WEEKEND_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota / private-mode restrictions
  }
}

export class WelcomeModal {
  private locale: Locale;
  private backdropEl: HTMLDivElement | null = null;
  private showingQris = false;
  private step: 'onboarding' | 'welcome' = 'welcome';
  private startedInWizard = false;
  private draftRoutes: RouteId[] = [...DEFAULT_ENABLED_ROUTES];
  private neverShowChecked = false;
  private onCloseCb: (() => void) | null = null;
  private options: WelcomeModalOptions;
  private onKeyDownBound: (e: KeyboardEvent) => void;

  constructor(locale: Locale, onClose?: () => void, options: WelcomeModalOptions = {}) {
    this.locale = locale;
    this.onCloseCb = onClose ?? null;
    this.options = options;
    this.onKeyDownBound = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && this.backdropEl) {
        if (this.showingQris) {
          this.showingQris = false;
          this.renderContent();
        } else if (this.step === 'onboarding') {
          this.finishOnboardingAndAdvance();
        } else {
          this.close(false);
        }
      }
    };
  }

  public setLocale(locale: Locale): void {
    this.locale = locale;
    if (this.backdropEl) {
      this.renderContent();
    }
  }

  public openQris(): void {
    this.open(true);
    this.showingQris = true;
    this.renderContent();
  }

  public open(force = false): void {
    const needsOnboarding = !force && !isOnboardingCompleted();
    const needsWelcome = force || shouldShowWelcomeModal();
    if (!needsOnboarding && !needsWelcome) return;

    if (needsOnboarding) {
      this.step = 'onboarding';
      this.startedInWizard = true;
      const cur = this.options.getEnabledRoutes?.() ?? DEFAULT_ENABLED_ROUTES;
      this.draftRoutes = [...cur];
    } else {
      this.step = 'welcome';
      this.startedInWizard = false;
    }

    if (this.backdropEl) {
      this.showingQris = false;
      this.renderContent();
      return;
    }

    this.showingQris = false;
    this.neverShowChecked = false;

    const backdrop = document.createElement('div');
    backdrop.className = 'welcome-backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-labelledby', 'welcome-modal-title');
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) {
        if (this.showingQris) {
          this.showingQris = false;
          this.renderContent();
        } else if (this.step === 'onboarding') {
          this.finishOnboardingAndAdvance();
        } else {
          this.close(false);
        }
      }
    });

    this.backdropEl = backdrop;
    document.body.append(backdrop);
    document.addEventListener('keydown', this.onKeyDownBound);
    this.renderContent();
  }

  private finishOnboardingAndAdvance(): void {
    markOnboardingCompleted();
    this.options.onApplyEnabledRoutes?.(this.draftRoutes);
    if (shouldShowWelcomeModal()) {
      this.step = 'welcome';
      this.renderContent();
    } else {
      this.close(false);
    }
  }

  public isOpen(): boolean {
    return this.backdropEl !== null;
  }

  public close(savePreference: boolean): void {
    if (savePreference) {
      markWelcomeDismissed(this.neverShowChecked);
    }
    if (this.backdropEl) {
      this.backdropEl.remove();
      this.backdropEl = null;
    }
    document.removeEventListener('keydown', this.onKeyDownBound);
    this.onCloseCb?.();
  }

  private renderContent(): void {
    if (!this.backdropEl) return;
    const isId = this.locale === 'id';
    this.backdropEl.innerHTML = '';

    const card = document.createElement('div');
    card.className = 'welcome-card';

    if (this.showingQris) {
      this.renderQrisView(card, isId);
      this.backdropEl.append(card);
      return;
    }

    if (this.step === 'onboarding') {
      this.renderOnboardingView(card, isId);
      this.backdropEl.append(card);
      return;
    }

    // ── Header ──
    const head = document.createElement('div');
    head.className = 'welcome-header';
    const badgeRow = document.createElement('div');
    badgeRow.className = 'welcome-badge-row';
    const badge = document.createElement('span');
    badge.className = 'welcome-badge';
    badge.textContent = this.startedInWizard
      ? isId
        ? '2 / 2 · SIMULASI · BUKAN LIVE'
        : '2 / 2 · SIMULATION · NOT LIVE'
      : isId
        ? 'SIMULASI · BUKAN LIVE'
        : 'SIMULATION · NOT LIVE';
    badgeRow.append(badge);
    if (this.startedInWizard) {
      const backStepBtn = document.createElement('button');
      backStepBtn.type = 'button';
      backStepBtn.className = 'welcome-step-back';
      backStepBtn.textContent = isId ? '← Ubah Lintas' : '← Edit Lines';
      backStepBtn.addEventListener('click', () => {
        this.step = 'onboarding';
        this.renderContent();
      });
      badgeRow.append(backStepBtn);
    }

    const title = document.createElement('h2');
    title.id = 'welcome-modal-title';
    title.className = 'welcome-title';
    title.textContent = isId ? 'Selamat Datang di Trakarta' : 'Welcome to Trakarta';

    const intro = document.createElement('p');
    intro.className = 'welcome-lead';
    intro.textContent = isId
      ? 'Peta ini bukan pelacakan live atau GPS. Posisi kereta yang tampil adalah estimasi simulasi berdasarkan data jadwal publik KRL, MRT & LRT Jabodetabek.'
      : 'This map is not live GPS tracking. Train positions are schedule-based simulations estimated from public Jabodetabek KRL, MRT & LRT timetable data.';

    head.append(badgeRow, title, intro);

    // ── Public Data Sources + External Link Warning ──
    const srcSec = document.createElement('div');
    srcSec.className = 'welcome-section';

    const srcHead = document.createElement('div');
    srcHead.className = 'welcome-section-title';
    srcHead.textContent = isId ? 'Sumber Data Publik yang Digunakan' : 'Public Data Sources Used';

    const extWarn = document.createElement('div');
    extWarn.className = 'welcome-ext-warning';
    extWarn.textContent = isId
      ? 'Perhatian: Mengetuk tautan di bawah akan membuka situs eksternal di luar Trakarta.'
      : 'Notice: Clicking any link below opens an external website outside Trakarta.';

    const srcList = document.createElement('div');
    srcList.className = 'welcome-source-list';
    for (const s of PUBLIC_SOURCES) {
      const a = document.createElement('a');
      a.className = 'welcome-source-item';
      a.href = s.url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';

      const left = document.createElement('div');
      left.className = 'welcome-source-text';
      const nm = document.createElement('strong');
      nm.textContent = isId ? s.nameId : s.nameEn;
      const ds = document.createElement('span');
      ds.textContent = isId ? s.descId : s.descEn;
      left.append(nm, ds);

      const ext = document.createElement('span');
      ext.className = 'welcome-ext-tag';
      ext.textContent = `${s.host} ↗`;

      a.append(left, ext);
      srcList.append(a);
    }
    srcSec.append(srcHead, extWarn, srcList);

    // ── Official Data Help, Feedback/Bug & Small QRIS Donation ──
    const helpSec = document.createElement('div');
    helpSec.className = 'welcome-help-box';

    const helpText = document.createElement('p');
    helpText.className = 'welcome-help-text';
    helpText.textContent = isId
      ? 'Kami sedang berupaya mengajukan akses data/API resmi. Jika kamu bisa membantu, punya saran, atau menemukan bug, silakan kirim masukan lewat tautan di bawah.'
      : 'We are actively working on requesting official data/API access. If you can help, have feedback, or spotted a bug, please reach out below.';

    const actionRow = document.createElement('div');
    actionRow.className = 'welcome-actions-row';

    const officialBtn = document.createElement('a');
    officialBtn.className = 'welcome-action-btn';
    officialBtn.href = COMMUNITY_LINKS.officialDataUrl;
    officialBtn.target = '_blank';
    officialBtn.rel = 'noopener noreferrer';
    officialBtn.textContent = isId ? 'Bantu Data Resmi ↗' : 'Help Official API ↗';

    const feedbackBtn = document.createElement('a');
    feedbackBtn.className = 'welcome-action-btn';
    feedbackBtn.href = COMMUNITY_LINKS.feedbackUrl;
    feedbackBtn.target = '_blank';
    feedbackBtn.rel = 'noopener noreferrer';
    feedbackBtn.textContent = isId ? 'Masukan & Lapor Bug ↗' : 'Feedback & Bugs ↗';

    const qrisBtn = document.createElement('button');
    qrisBtn.type = 'button';
    qrisBtn.className = 'welcome-action-btn is-donate';
    qrisBtn.textContent = isId ? '♡ Dukung (QRIS)' : '♡ Support (QRIS)';
    qrisBtn.addEventListener('click', () => {
      this.showingQris = true;
      this.renderContent();
    });

    actionRow.append(officialBtn, feedbackBtn, qrisBtn);
    helpSec.append(helpText, actionRow);

    // ── Footer: 7-day Never Show Toggle + Close Button ──
    const footer = document.createElement('div');
    footer.className = 'welcome-footer';

    const toggleLabel = document.createElement('label');
    toggleLabel.className = 'welcome-toggle-row';
    const toggleTextWrap = document.createElement('div');
    toggleTextWrap.className = 'welcome-toggle-text';
    const toggleMain = document.createElement('span');
    toggleMain.textContent = isId ? 'Jangan tampilkan lagi' : "Don't show again";
    const toggleSub = document.createElement('small');
    toggleSub.textContent = isId ? 'Otomatis muncul lagi tiap 7 hari' : 'Resets automatically every 7 days';
    toggleTextWrap.append(toggleMain, toggleSub);

    const toggleInput = document.createElement('input');
    toggleInput.type = 'checkbox';
    toggleInput.className = 'sim-toggle-input';
    toggleInput.checked = this.neverShowChecked;
    toggleInput.addEventListener('change', () => {
      this.neverShowChecked = toggleInput.checked;
    });
    const toggleSwitch = document.createElement('span');
    toggleSwitch.className = 'sim-toggle-switch';
    toggleLabel.append(toggleInput, toggleSwitch, toggleTextWrap);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'welcome-close-btn';
    closeBtn.textContent = isId ? 'Mengerti, Tutup' : 'Got it, Close';
    closeBtn.addEventListener('click', () => this.close(true));

    footer.append(toggleLabel, closeBtn);

    card.className = 'welcome-card has-sticky-footer';
    const scrollBody = document.createElement('div');
    scrollBody.className = 'welcome-scroll-body';
    scrollBody.append(head, srcSec, helpSec);

    card.append(scrollBody, footer);
    this.backdropEl.append(card);
  }

  private renderOnboardingView(card: HTMLElement, isId: boolean): void {
    const str = t(this.locale);
    card.className = 'welcome-card has-sticky-footer';

    const scrollBody = document.createElement('div');
    scrollBody.className = 'welcome-scroll-body';

    const head = document.createElement('div');
    head.className = 'welcome-header';

    const badgeRow = document.createElement('div');
    badgeRow.className = 'welcome-badge-row';
    const stepBadge = document.createElement('span');
    stepBadge.className = 'welcome-badge is-step';
    stepBadge.textContent = isId ? 'LANGKAH 1 / 2 · PREFERENSI AWAL' : 'STEP 1 / 2 · INITIAL SETUP';
    badgeRow.append(stepBadge);

    const title = document.createElement('h2');
    title.id = 'welcome-modal-title';
    title.className = 'welcome-title';
    title.textContent = isId ? 'Pilih Moda & Lintas Kereta' : 'Choose Modes & Rail Lines';

    const lead = document.createElement('p');
    lead.className = 'welcome-lead';
    lead.textContent = isId
      ? 'Semua lintas aktif secara bawaan. Ketuk untuk mematikan moda atau lintas yang tidak ingin ditampilkan — tersimpan permanen dan bisa diubah kapan saja.'
      : 'All lines are enabled by default. Tap to turn off any mode or line you do not follow — saved automatically and editable anytime from the top bar.';

    head.append(badgeRow, title, lead);

    const modesWrap = document.createElement('div');
    modesWrap.className = 'onboarding-modes';

    const MODE_TITLES: Record<TransitMode, string> = {
      KRL: 'KRL Commuter Line',
      MRT: 'MRT Jakarta',
      LRT: 'LRT Jabodebek & LRT Jakarta',
    };

    const syncLive = () => {
      this.options.onApplyEnabledRoutes?.(this.draftRoutes);
      this.renderContent();
    };

    for (const mode of TRANSIT_MODES) {
      const modeRoutes = ROUTE_ORDER.filter((r) => getRouteMode(r) === mode);
      const anyOn = modeRoutes.some((r) => this.draftRoutes.includes(r));

      const box = document.createElement('div');
      box.className = `onboarding-mode-card${anyOn ? ' is-active' : ''}`;

      const topRow = document.createElement('label');
      topRow.className = 'onboarding-mode-head';

      const leftInfo = document.createElement('div');
      leftInfo.className = 'onboarding-mode-title';
      leftInfo.innerHTML = WIZARD_MODE_SVGS[mode];
      const nameSpan = document.createElement('span');
      nameSpan.textContent = MODE_TITLES[mode];
      leftInfo.append(nameSpan);

      const masterInput = document.createElement('input');
      masterInput.type = 'checkbox';
      masterInput.className = 'sim-toggle-input';
      masterInput.checked = anyOn;
      masterInput.addEventListener('change', () => {
        if (masterInput.checked) {
          this.draftRoutes = [...new Set([...this.draftRoutes, ...modeRoutes])];
        } else {
          this.draftRoutes = this.draftRoutes.filter((r) => !modeRoutes.includes(r));
        }
        syncLive();
      });
      const masterSwitch = document.createElement('span');
      masterSwitch.className = 'sim-toggle-switch';

      topRow.append(leftInfo, masterInput, masterSwitch);
      box.append(topRow);

      if (modeRoutes.length > 1) {
        const chips = document.createElement('div');
        chips.className = 'onboarding-route-chips';
        for (const r of modeRoutes) {
          const isOn = this.draftRoutes.includes(r);
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.className = `onboarding-route-chip${isOn ? ' is-on' : ''}`;
          chip.style.setProperty('--chip-color', ROUTE_COLORS[r]);
          chip.setAttribute('aria-pressed', isOn ? 'true' : 'false');

          const dot = document.createElement('span');
          dot.className = 'onboarding-route-dot';
          dot.style.background = ROUTE_COLORS[r];

          const txt = document.createElement('span');
          txt.textContent = str.routes[r];

          chip.append(dot, txt);
          chip.addEventListener('click', () => {
            if (this.draftRoutes.includes(r)) {
              this.draftRoutes = this.draftRoutes.filter((x) => x !== r);
            } else {
              this.draftRoutes = [...this.draftRoutes, r];
            }
            syncLive();
          });
          chips.append(chip);
        }
        box.append(chips);
      }

      modesWrap.append(box);
    }

    scrollBody.append(head, modesWrap);

    const footer = document.createElement('div');
    footer.className = 'welcome-footer';

    const leftMeta = document.createElement('div');
    leftMeta.className = 'onboarding-footer-meta';
    const countTxt = document.createElement('span');
    countTxt.className = 'onboarding-count-text';
    countTxt.textContent = isId
      ? `${this.draftRoutes.length} / ${ROUTE_ORDER.length} lintas aktif`
      : `${this.draftRoutes.length} / ${ROUTE_ORDER.length} lines enabled`;
    leftMeta.append(countTxt);

    if (this.draftRoutes.length < ROUTE_ORDER.length) {
      const enableAllBtn = document.createElement('button');
      enableAllBtn.type = 'button';
      enableAllBtn.className = 'welcome-step-back';
      enableAllBtn.textContent = isId ? 'Aktifkan semua' : 'Enable all';
      enableAllBtn.addEventListener('click', () => {
        this.draftRoutes = [...ROUTE_ORDER];
        syncLive();
      });
      leftMeta.append(enableAllBtn);
    }

    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'welcome-close-btn';
    nextBtn.textContent = isId ? 'Lanjut →' : 'Next →';
    nextBtn.addEventListener('click', () => this.finishOnboardingAndAdvance());

    footer.append(leftMeta, nextBtn);
    card.append(scrollBody, footer);
  }

  private renderQrisView(card: HTMLElement, isId: boolean): void {
    const top = document.createElement('div');
    top.className = 'welcome-qris-top';
    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'welcome-action-btn';
    backBtn.textContent = isId ? '← Kembali' : '← Back';
    backBtn.addEventListener('click', () => {
      this.showingQris = false;
      this.renderContent();
    });
    const title = document.createElement('h3');
    title.className = 'welcome-qris-title';
    title.textContent = isId ? 'Dukung Trakarta via QRIS' : 'Support Trakarta via QRIS';
    top.append(backBtn, title);

    const desc = document.createElement('p');
    desc.className = 'welcome-lead';
    desc.textContent = isId
      ? 'Trakarta gratis dan bebas iklan. Dukungan sukarela membantu biaya pengembangan dan operasional. (Nama merchant QRIS tertera DECENT APP - SOFTWARE — proyek pengembang yang sama.)'
      : 'Trakarta is free and ad-free. Voluntary support helps cover development and hosting costs. (QRIS merchant name appears as DECENT APP - SOFTWARE — same developer.)';

    const qrBox = document.createElement('div');
    qrBox.className = 'welcome-qris-box';

    const img = document.createElement('img');
    img.src = COMMUNITY_LINKS.qrisImagePath;
    img.alt = 'QRIS Trakarta';
    img.className = 'welcome-qris-img';
    img.addEventListener('error', () => {
      img.remove();
      const placeholder = document.createElement('div');
      placeholder.className = 'welcome-qris-placeholder';
      placeholder.textContent = isId
        ? 'Kode QRIS belum terpasang. Letakkan gambar QRIS di public/qris.png.'
        : 'QRIS image not added yet. Place your QRIS image at public/qris.png.';
      qrBox.append(placeholder);
    });
    qrBox.append(img);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'welcome-close-btn is-full';
    closeBtn.textContent = isId ? 'Tutup' : 'Close';
    closeBtn.addEventListener('click', () => this.close(true));

    card.append(top, desc, qrBox, closeBtn);
  }
}

/**
 * Weekend-only pop-up overlay warning users that the bundled GTFS reference snapshot
 * covers weekday schedules only, with an independent 7-day mute toggle.
 */
export class WeekendModal {
  private locale: Locale;
  private backdropEl: HTMLDivElement | null = null;
  private neverShowChecked = false;
  private onKeyDownBound: (e: KeyboardEvent) => void;

  constructor(locale: Locale) {
    this.locale = locale;
    this.onKeyDownBound = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && this.backdropEl) {
        this.close(false);
      }
    };
  }

  public setLocale(locale: Locale): void {
    this.locale = locale;
    if (this.backdropEl) this.renderContent();
  }

  public openIfWeekend(isWeekend: boolean, force = false): void {
    if (!force && !shouldShowWeekendModal(isWeekend)) return;
    if (this.backdropEl) {
      this.renderContent();
      return;
    }

    this.neverShowChecked = false;
    const backdrop = document.createElement('div');
    backdrop.className = 'welcome-backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-labelledby', 'weekend-modal-title');
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) this.close(false);
    });

    this.backdropEl = backdrop;
    document.body.append(backdrop);
    document.addEventListener('keydown', this.onKeyDownBound);
    this.renderContent();
  }

  public isOpen(): boolean {
    return this.backdropEl !== null;
  }

  public close(savePreference: boolean): void {
    if (savePreference) {
      markWeekendDismissed(this.neverShowChecked);
    }
    if (this.backdropEl) {
      this.backdropEl.remove();
      this.backdropEl = null;
    }
    document.removeEventListener('keydown', this.onKeyDownBound);
  }

  private renderContent(): void {
    if (!this.backdropEl) return;
    const isId = this.locale === 'id';
    this.backdropEl.innerHTML = '';

    const card = document.createElement('div');
    card.className = 'welcome-card';

    const head = document.createElement('div');
    head.className = 'welcome-header';

    const badge = document.createElement('span');
    badge.className = 'welcome-badge';
    badge.textContent = isId ? 'AKHIR PEKAN · JADWAL HARI KERJA' : 'WEEKEND · WEEKDAY SCHEDULE';

    const title = document.createElement('h2');
    title.id = 'weekend-modal-title';
    title.className = 'welcome-title';
    title.textContent = isId ? 'Peringatan Jadwal Akhir Pekan' : 'Weekend Schedule Notice';

    const lead = document.createElement('p');
    lead.className = 'welcome-lead';
    lead.textContent = isId
      ? 'Hari ini akhir pekan (Sabtu/Minggu). Simulasi Trakarta memakai jadwal dasar GAPEKA 2026 (KP-DJKA 116/2026), namun perjalanan fakultatif (F) atau penyesuaian operasional akhir pekan KAI Commuter dapat berbeda dari simulasi.'
      : 'Today is a weekend (Saturday/Sunday). Trakarta simulates from the base GAPEKA 2026 decree (KP-DJKA 116/2026), but facultative (F) trains or weekend operational adjustments by KAI Commuter may differ.';

    const clarify = document.createElement('div');
    clarify.className = 'welcome-ext-warning';
    clarify.textContent = isId
      ? 'Catatan: Layanan KRL tetap beroperasi di akhir pekan. Untuk jadwal resmi akhir pekan, silakan cek situs KAI Commuter atau aplikasi C-Access.'
      : 'Note: KRL service still runs on weekends. For official weekend timetables, please check KAI Commuter or the C-Access app.';

    const linkRow = document.createElement('div');
    linkRow.className = 'welcome-actions-row';
    const kciLink = document.createElement('a');
    kciLink.className = 'welcome-action-btn';
    kciLink.href = 'https://commuterline.id/perjalanan-krl/jadwal-kereta';
    kciLink.target = '_blank';
    kciLink.rel = 'noopener noreferrer';
    kciLink.textContent = isId ? 'Cek Jadwal Resmi KCI ↗' : 'Check Official KCI Schedule ↗';
    linkRow.append(kciLink);

    head.append(badge, title, lead, clarify, linkRow);

    const footer = document.createElement('div');
    footer.className = 'welcome-footer';

    const toggleLabel = document.createElement('label');
    toggleLabel.className = 'welcome-toggle-row';
    const toggleTextWrap = document.createElement('div');
    toggleTextWrap.className = 'welcome-toggle-text';
    const toggleMain = document.createElement('span');
    toggleMain.textContent = isId ? 'Jangan tampilkan peringatan akhir pekan' : "Don't show weekend warning";
    const toggleSub = document.createElement('small');
    toggleSub.textContent = isId ? 'Otomatis muncul lagi tiap 7 hari' : 'Resets automatically every 7 days';
    toggleTextWrap.append(toggleMain, toggleSub);

    const toggleInput = document.createElement('input');
    toggleInput.type = 'checkbox';
    toggleInput.className = 'sim-toggle-input';
    toggleInput.checked = this.neverShowChecked;
    toggleInput.addEventListener('change', () => {
      this.neverShowChecked = toggleInput.checked;
    });
    const toggleSwitch = document.createElement('span');
    toggleSwitch.className = 'sim-toggle-switch';
    toggleLabel.append(toggleInput, toggleSwitch, toggleTextWrap);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'welcome-close-btn';
    closeBtn.textContent = isId ? 'Mengerti, Tutup' : 'Got it, Close';
    closeBtn.addEventListener('click', () => this.close(true));

    footer.append(toggleLabel, closeBtn);
    card.className = 'welcome-card has-sticky-footer';
    const scrollBody = document.createElement('div');
    scrollBody.className = 'welcome-scroll-body';
    scrollBody.append(head);

    card.append(scrollBody, footer);
    this.backdropEl.append(card);
  }
}
