import { ROUTE_COLORS, type Locale, type RouteId } from '../data/types.js';
import {
  formatRelativeTime,
  getSeenAlertIds,
  markAlertsSeen,
  type ServiceAlert,
} from '../data/live-feed.js';

const ROUTE_SHORT_LABELS: Record<RouteId, string> = {
  BOGOR: 'BGR',
  CIKARANG: 'CKR',
  RANGKASBITUNG: 'RKB',
  TANGERANG: 'TNG',
  TANJUNGPRIUK: 'TJP',
  BASOETTA: 'BST',
  MRT_NS: 'MRT',
  LRT_CB: 'CB',
  LRT_BK: 'BK',
  LRT_JKT: 'LRTJ',
};

export interface NotificationFeedCallbacks {
  onFocusStation: (stationId: string) => void;
  onFocusRoute: (routeId: RouteId) => void;
}

const BELL_SVG = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>`;

export class NotificationCenter {
  private locale: Locale;
  private alerts: ServiceAlert[] = [];
  private isOpen = false;
  private triggerBtn: HTMLButtonElement;
  private badgeEl: HTMLSpanElement;
  private popoverEl: HTMLDivElement;
  private cb: NotificationFeedCallbacks;

  constructor(locale: Locale, cb: NotificationFeedCallbacks) {
    this.locale = locale;
    this.cb = cb;

    this.triggerBtn = document.createElement('button');
    this.triggerBtn.type = 'button';
    this.triggerBtn.className = 'notif-trigger-btn';
    this.triggerBtn.setAttribute('aria-haspopup', 'dialog');
    this.triggerBtn.setAttribute('aria-expanded', 'false');
    this.triggerBtn.innerHTML = BELL_SVG;

    this.badgeEl = document.createElement('span');
    this.badgeEl.className = 'notif-badge hidden';
    this.triggerBtn.append(this.badgeEl);

    this.popoverEl = document.createElement('div');
    this.popoverEl.className = 'notif-popover hidden';
    this.popoverEl.setAttribute('role', 'dialog');
    this.popoverEl.setAttribute('aria-label', 'Notifikasi Layanan KRL');

    this.triggerBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggle();
    });

    this.popoverEl.addEventListener('click', (e) => e.stopPropagation());

    document.addEventListener('click', () => {
      if (this.isOpen) this.close();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.isOpen) this.close();
    });

    this.updateLabels();
  }

  public getTriggerElement(): HTMLButtonElement {
    return this.triggerBtn;
  }

  public getPopoverElement(): HTMLDivElement {
    return this.popoverEl;
  }

  public setLocale(locale: Locale): void {
    this.locale = locale;
    this.updateLabels();
    if (this.isOpen) this.renderPopover();
  }

  public setAlerts(alerts: ServiceAlert[]): void {
    this.alerts = alerts;
    this.updateBadge();
    if (this.isOpen) this.renderPopover();
  }

  public toggle(): void {
    if (this.isOpen) this.close();
    else this.open();
  }

  public open(): void {
    this.isOpen = true;
    this.triggerBtn.setAttribute('aria-expanded', 'true');
    this.triggerBtn.classList.add('is-open');
    this.popoverEl.classList.remove('hidden');
    markAlertsSeen(this.alerts.map((a) => a.id));
    this.updateBadge();
    this.renderPopover();
  }

  public close(): void {
    this.isOpen = false;
    this.triggerBtn.setAttribute('aria-expanded', 'false');
    this.triggerBtn.classList.remove('is-open');
    this.popoverEl.classList.add('hidden');
  }

  private updateLabels(): void {
    const label = this.locale === 'id' ? 'Info & Gangguan KRL' : 'KRL Service Alerts';
    this.triggerBtn.setAttribute('aria-label', label);
    this.triggerBtn.title = label;
    this.popoverEl.setAttribute('aria-label', label);
  }

  private updateBadge(): void {
    const seen = getSeenAlertIds();
    const activeDisruptions = this.alerts.filter(
      (a) => a.status === 'ACTIVE' && (a.severity === 'DISRUPTION' || a.severity === 'DELAY')
    );
    const unread = this.alerts.filter((a) => a.status === 'ACTIVE' && !seen.has(a.id));

    this.badgeEl.classList.remove('is-disruption', 'is-delay', 'is-info');

    if (activeDisruptions.length > 0) {
      const hasHigh = activeDisruptions.some((a) => a.severity === 'DISRUPTION');
      this.badgeEl.classList.add(hasHigh ? 'is-disruption' : 'is-delay');
      this.badgeEl.textContent = String(Math.min(9, activeDisruptions.length));
      this.badgeEl.classList.remove('hidden');
    } else if (unread.length > 0) {
      this.badgeEl.classList.add('is-info');
      this.badgeEl.textContent = String(Math.min(9, unread.length));
      this.badgeEl.classList.remove('hidden');
    } else {
      this.badgeEl.classList.add('hidden');
    }
  }

  private renderPopover(): void {
    const isId = this.locale === 'id';
    this.popoverEl.innerHTML = '';

    const head = document.createElement('div');
    head.className = 'notif-head';
    const titleWrap = document.createElement('div');
    const title = document.createElement('strong');
    title.className = 'notif-title';
    title.textContent = isId ? 'Info & Gangguan KRL' : 'KRL Service Feed';
    const sub = document.createElement('div');
    sub.className = 'notif-sub';
    sub.textContent = isId
      ? 'Feed otomatis berita resmi & laporan gangguan'
      : 'Automated official notices & disruption feed';
    titleWrap.append(title, sub);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'callout-close';
    closeBtn.setAttribute('aria-label', isId ? 'Tutup' : 'Close');
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => this.close());

    head.append(titleWrap, closeBtn);
    this.popoverEl.append(head);

    const list = document.createElement('div');
    list.className = 'notif-list';

    if (this.alerts.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'notif-empty';
      empty.textContent = isId
        ? 'Belum ada laporan gangguan KRL Jabodetabek dalam 72 jam terakhir.'
        : 'No Jabodetabek KRL disruption notices in the last 72 hours.';
      list.append(empty);
    } else {
      for (const alert of this.alerts) {
        const card = document.createElement('div');
        card.className = `notif-card is-${alert.severity.toLowerCase()} is-status-${alert.status.toLowerCase()}`;

        const metaRow = document.createElement('div');
        metaRow.className = 'notif-card-meta';

        const pill = document.createElement('span');
        pill.className = `notif-pill is-${alert.severity.toLowerCase()} is-status-${alert.status.toLowerCase()}`;
        const srcTag = alert.sourceKind === 'OFFICIAL_SOCIAL' || alert.sourceKind === 'OFFICIAL_WEB'
          ? (isId ? 'RESMI' : 'OFFICIAL')
          : (isId ? 'MEDIA' : 'NEWS');
        const sevLabel =
          alert.status === 'RESOLVED'
            ? (isId ? 'SELESAI' : 'RESOLVED')
            : alert.status === 'STALE'
              ? (isId ? 'ARSIP' : 'STALE')
              : alert.severity === 'DISRUPTION'
                ? (isId ? 'GANGGUAN' : 'DISRUPTION')
                : alert.severity === 'DELAY'
                  ? (isId ? 'KETERLAMBATAN' : 'DELAY')
                  : 'INFO';
        pill.textContent = `${srcTag} · ${sevLabel}`;

        const timeEl = document.createElement('span');
        timeEl.className = 'notif-time';
        timeEl.textContent = `${alert.sourceName} · ${formatRelativeTime(alert.publishedAt, this.locale)}`;

        metaRow.append(pill, timeEl);

        const titleEl = document.createElement('div');
        titleEl.className = 'notif-card-title';
        titleEl.textContent = alert.title;

        card.append(metaRow, titleEl);

        if (alert.affectedRoutes.length > 0 || alert.affectedStations.length > 0) {
          const chips = document.createElement('div');
          chips.className = 'notif-affected-chips';
          for (const rt of alert.affectedRoutes) {
            const chip = document.createElement('span');
            chip.className = 'notif-route-chip';
            const dot = document.createElement('span');
            dot.className = 'route-dot';
            dot.style.background = ROUTE_COLORS[rt] ?? '#475569';
            chip.append(dot, document.createTextNode(ROUTE_SHORT_LABELS[rt] ?? rt));
            chips.append(chip);
          }
          for (const st of alert.affectedStations.slice(0, 3)) {
            const chip = document.createElement('span');
            chip.className = 'notif-station-chip';
            chip.textContent = st;
            chips.append(chip);
          }
          card.append(chips);
        }

        const actions = document.createElement('div');
        actions.className = 'notif-card-actions';

        if (alert.affectedStations.length > 0) {
          const mapBtn = document.createElement('button');
          mapBtn.type = 'button';
          mapBtn.className = 'notif-link-btn';
          mapBtn.textContent = isId ? 'Lihat di peta' : 'View on map';
          mapBtn.addEventListener('click', () => {
            this.close();
            this.cb.onFocusStation(alert.affectedStations[0]);
          });
          actions.append(mapBtn);
        } else if (alert.affectedRoutes.length > 0) {
          const mapBtn = document.createElement('button');
          mapBtn.type = 'button';
          mapBtn.className = 'notif-link-btn';
          mapBtn.textContent = isId ? 'Lihat lintas' : 'View line';
          mapBtn.addEventListener('click', () => {
            this.close();
            this.cb.onFocusRoute(alert.affectedRoutes[0]);
          });
          actions.append(mapBtn);
        }

        const srcLink = document.createElement('a');
        srcLink.className = 'notif-link-btn is-external';
        srcLink.href = alert.sourceUrl;
        srcLink.target = '_blank';
        srcLink.rel = 'noopener noreferrer';
        srcLink.textContent = isId ? 'Buka sumber ↗' : 'Open source ↗';
        actions.append(srcLink);

        card.append(actions);
        list.append(card);
      }
    }

    this.popoverEl.append(list);

    const foot = document.createElement('div');
    foot.className = 'notif-foot';
    foot.innerHTML = isId
      ? `Cek kanal resmi: <a href="https://commuterline.id/perjalanan-krl/jadwal-kereta" target="_blank" rel="noopener noreferrer">commuterline.id ↗</a> · <a href="https://x.com/CommuterLine" target="_blank" rel="noopener noreferrer">@CommuterLine ↗</a>`
      : `Official channels: <a href="https://commuterline.id/perjalanan-krl/jadwal-kereta" target="_blank" rel="noopener noreferrer">commuterline.id ↗</a> · <a href="https://x.com/CommuterLine" target="_blank" rel="noopener noreferrer">@CommuterLine ↗</a>`;
    this.popoverEl.append(foot);
  }
}
