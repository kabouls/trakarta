import type { Locale } from '../data/types.js';

const STORAGE_KEY = 'trakarta-v2-intro-dismissed-at';
const WEEKEND_STORAGE_KEY = 'trakarta-v2-weekend-dismissed-at';
export const INTRO_RESET_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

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
  private neverShowChecked = false;
  private onCloseCb: (() => void) | null = null;
  private onKeyDownBound: (e: KeyboardEvent) => void;

  constructor(locale: Locale, onClose?: () => void) {
    this.locale = locale;
    this.onCloseCb = onClose ?? null;
    this.onKeyDownBound = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && this.backdropEl) {
        if (this.showingQris) {
          this.showingQris = false;
          this.renderContent();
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
    if (!force && !shouldShowWelcomeModal()) return;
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

    // ── Header ──
    const head = document.createElement('div');
    head.className = 'welcome-header';
    const badge = document.createElement('span');
    badge.className = 'welcome-badge';
    badge.textContent = isId ? 'SIMULASI · BUKAN LIVE' : 'SIMULATION · NOT LIVE';

    const title = document.createElement('h2');
    title.id = 'welcome-modal-title';
    title.className = 'welcome-title';
    title.textContent = isId ? 'Selamat Datang di Trakarta' : 'Welcome to Trakarta';

    const intro = document.createElement('p');
    intro.className = 'welcome-lead';
    intro.textContent = isId
      ? 'Peta ini bukan pelacakan live atau GPS. Posisi kereta yang tampil adalah estimasi simulasi berdasarkan data jadwal publik KRL Jabodetabek.'
      : 'This map is not live GPS tracking. Train positions are schedule-based simulations estimated from public Jabodetabek KRL timetable data.';

    head.append(badge, title, intro);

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

    card.append(head, srcSec, helpSec, footer);
    this.backdropEl.append(card);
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
    card.append(head, footer);
    this.backdropEl.append(card);
  }
}
