import type { Locale, RouteId } from './types.js';

export type AlertSeverity = 'DISRUPTION' | 'DELAY' | 'INFO';
export type AlertStatus = 'ACTIVE' | 'RESOLVED' | 'STALE';

export interface ServiceAlert {
  id: string;
  sourceKind: 'OFFICIAL_SOCIAL' | 'OFFICIAL_WEB' | 'MEDIA_RSS' | string;
  sourceName: string;
  sourceUrl: string;
  title: string;
  summary: string;
  severity: AlertSeverity;
  status: AlertStatus;
  affectedRoutes: RouteId[];
  affectedStations: string[];
  publishedAt: number;
  expiresAt: number;
}

export type CrowdTargetType = 'station' | 'train' | 'lane';

export interface CrowdTargetSummary {
  targetType: CrowdTargetType;
  targetId: string;
  count: number;
  confidence: 'SUFFICIENT' | 'SPARSE';
  level: number | null;
  updatedAt: number;
}

export interface CrowdSnapshot {
  items: Record<string, CrowdTargetSummary>;
  windowMinutes: number;
  minReportsForColor: number;
  fetchedAt: number;
}

export interface CrowdLevelMeta {
  level: 1 | 2 | 3 | 4 | 5;
  color: string;
  bgTint: string;
  borderTint: string;
  labelId: string;
  labelEn: string;
}

export const CROWD_LEVELS: readonly CrowdLevelMeta[] = [
  { level: 1, color: '#16A34A', bgTint: 'rgba(22, 163, 74, 0.12)', borderTint: 'rgba(22, 163, 74, 0.34)', labelId: 'Tidak ramai', labelEn: 'Quiet' },
  { level: 2, color: '#84CC16', bgTint: 'rgba(132, 204, 22, 0.14)', borderTint: 'rgba(132, 204, 22, 0.38)', labelId: 'Agak lengang', labelEn: 'Light' },
  { level: 3, color: '#EAB308', bgTint: 'rgba(234, 179, 8, 0.14)', borderTint: 'rgba(234, 179, 8, 0.38)', labelId: 'Cukup ramai', labelEn: 'Moderate' },
  { level: 4, color: '#F97316', bgTint: 'rgba(249, 115, 22, 0.14)', borderTint: 'rgba(249, 115, 22, 0.38)', labelId: 'Ramai', labelEn: 'Busy' },
  { level: 5, color: '#DC2626', bgTint: 'rgba(220, 38, 38, 0.12)', borderTint: 'rgba(220, 38, 38, 0.36)', labelId: 'Sangat ramai', labelEn: 'Packed' },
] as const;

const ALERTS_CACHE_KEY = 'trakarta-v2-alerts-cache';
const CROWD_CACHE_KEY = 'trakarta-v2-crowd-cache';
const SEEN_ALERTS_KEY = 'trakarta-v2-seen-alerts';

export function getApiBaseUrl(): string {
  try {
    const { hostname, origin } = window.location;
    if (hostname.endsWith('.pages.dev') || hostname === 'trakarta.pages.dev') {
      return origin;
    }
  } catch {
    // Non-browser test env
  }
  return 'https://trakarta.pages.dev';
}

export function getCrowdMeta(level: number | null | undefined): CrowdLevelMeta | null {
  if (!level || level < 1 || level > 5) return null;
  return CROWD_LEVELS[Math.round(level) - 1] ?? null;
}

export function formatRelativeTime(ts: number, locale: Locale, nowMs = Date.now()): string {
  const diffMin = Math.max(0, Math.floor((nowMs - ts) / 60000));
  if (diffMin < 1) return locale === 'id' ? 'baru saja' : 'just now';
  if (diffMin < 60) return locale === 'id' ? `${diffMin} mnt lalu` : `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return locale === 'id' ? `${diffHr} jam lalu` : `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return locale === 'id' ? `${diffDay} hari lalu` : `${diffDay}d ago`;
}

export function loadCachedAlerts(): ServiceAlert[] {
  try {
    const raw = localStorage.getItem(ALERTS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function loadCachedCrowd(): CrowdSnapshot {
  try {
    const raw = localStorage.getItem(CROWD_CACHE_KEY);
    if (!raw) return { items: {}, windowMinutes: 20, minReportsForColor: 3, fetchedAt: 0 };
    const parsed = JSON.parse(raw) as CrowdSnapshot;
    if (parsed && parsed.items) return parsed;
  } catch {
    // Ignore
  }
  return { items: {}, windowMinutes: 20, minReportsForColor: 3, fetchedAt: 0 };
}

export function getSeenAlertIds(): Set<string> {
  try {
    const raw = localStorage.getItem(SEEN_ALERTS_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
}

export function markAlertsSeen(ids: string[]): void {
  try {
    const seen = getSeenAlertIds();
    for (const id of ids) seen.add(id);
    localStorage.setItem(SEEN_ALERTS_KEY, JSON.stringify([...seen].slice(-60)));
  } catch {
    // Ignore
  }
}

export async function fetchAlerts(): Promise<ServiceAlert[]> {
  const res = await fetch(`${getApiBaseUrl()}/api/alerts`, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = (await res.json()) as { alerts?: ServiceAlert[] };
  const alerts = Array.isArray(data.alerts) ? data.alerts : [];
  try {
    localStorage.setItem(ALERTS_CACHE_KEY, JSON.stringify(alerts));
  } catch {
    // Ignore storage quota
  }
  return alerts;
}

export async function fetchCrowdSummary(): Promise<CrowdSnapshot> {
  const res = await fetch(`${getApiBaseUrl()}/api/crowd`, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = (await res.json()) as CrowdSnapshot;
  try {
    localStorage.setItem(CROWD_CACHE_KEY, JSON.stringify(data));
  } catch {
    // Ignore
  }
  return data;
}

export async function submitCrowdReport(
  targetType: CrowdTargetType,
  targetId: string,
  level: number
): Promise<{ ok: boolean; reportId?: string; summary?: CrowdSnapshot; error?: string }> {
  const res = await fetch(`${getApiBaseUrl()}/api/crowd`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ targetType, targetId, level }),
  });
  const data = (await res.json()) as {
    ok?: boolean;
    reportId?: string;
    summary?: CrowdSnapshot;
    error?: string;
  };
  if (!res.ok) {
    return { ok: false, error: data.error ?? `HTTP ${res.status}` };
  }
  if (data.summary) {
    try {
      localStorage.setItem(CROWD_CACHE_KEY, JSON.stringify(data.summary));
    } catch {
      // Ignore
    }
  }
  return { ok: true, reportId: data.reportId, summary: data.summary };
}

export async function retractCrowdReport(
  reportId: string
): Promise<{ ok: boolean; summary?: CrowdSnapshot }> {
  const res = await fetch(`${getApiBaseUrl()}/api/crowd/retract`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reportId }),
  });
  if (!res.ok) return { ok: false };
  const data = (await res.json()) as { ok?: boolean; summary?: CrowdSnapshot };
  if (data.summary) {
    try {
      localStorage.setItem(CROWD_CACHE_KEY, JSON.stringify(data.summary));
    } catch {
      // Ignore
    }
  }
  return { ok: Boolean(data.ok), summary: data.summary };
}

export function getCrowdForTarget(
  snapshot: CrowdSnapshot,
  targetType: CrowdTargetType,
  targetId: string
): CrowdTargetSummary | null {
  return snapshot.items[`${targetType}:${targetId}`] ?? null;
}

export function getActiveAlertsForStation(
  alerts: ServiceAlert[],
  stationId: string,
  stationRoutes: RouteId[]
): ServiceAlert[] {
  return alerts.filter(
    (a) =>
      a.status === 'ACTIVE' &&
      (a.severity === 'DISRUPTION' || a.severity === 'DELAY') &&
      (a.affectedStations.includes(stationId) ||
        a.affectedRoutes.some((r) => stationRoutes.includes(r)))
  );
}

export function getActiveAlertsForRoute(
  alerts: ServiceAlert[],
  routeId: RouteId
): ServiceAlert[] {
  return alerts.filter(
    (a) =>
      a.status === 'ACTIVE' &&
      (a.severity === 'DISRUPTION' || a.severity === 'DELAY') &&
      a.affectedRoutes.includes(routeId)
  );
}

export interface JourneyFeedbackSubmit {
  rating: number;
  note?: string;
  originId: string;
  destId: string;
  variant: string;
  modes: string;
  source: 'preset' | 'instant';
  platform: 'web' | 'android';
}

export async function submitJourneyFeedback(
  payload: JourneyFeedbackSubmit
): Promise<{ ok: boolean; stored?: boolean }> {
  try {
    const res = await fetch(`${getApiBaseUrl()}/api/journey-feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) return { ok: false };
    const data = (await res.json()) as { ok?: boolean; stored?: boolean };
    return { ok: Boolean(data.ok), stored: data.stored };
  } catch {
    return { ok: false };
  }
}
