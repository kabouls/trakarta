import type { CrowdSnapshot } from '../data/live-feed.js';
import type { RouteId, ScheduleAsset, StationsAsset } from '../data/types.js';
import {
  ALL_JOURNEY_MODE_PREFS,
  getRouteModePref,
  planScheduledJourneys,
  type JourneyLeg,
  type JourneyModePref,
  type JourneyOption,
  type JourneyTransferInfo,
  type WibClockInfo,
} from './transit-queries.js';

export type JourneyVariant = 'fastest' | 'cheapest' | 'comfiest';
export type PresetIconId = 'home' | 'work' | 'edu' | 'flight' | 'pin' | 'star';

export interface PresetAutoRules {
  weekdayMorning: JourneyVariant;
  weekdayEvening: JourneyVariant;
  weekend: JourneyVariant;
}

export interface SavedJourneyPreset {
  id: string;
  name: string;
  icon: PresetIconId;
  originId: string;
  destId: string;
  preferredModes: JourneyModePref[];
  defaultVariant: JourneyVariant;
  autoRulesEnabled: boolean;
  autoRules: PresetAutoRules;
  createdAtMs: number;
}

export interface JourneyVariantOption {
  variant: JourneyVariant;
  /** Additional variant badges when two variants resolve to the exact same route */
  alsoBadges: JourneyVariant[];
  option: JourneyOption;
  estimatedFareRp: number;
  summaryId: string;
  summaryEn: string;
}

export interface JourneyHistoryEntry {
  id: string;
  startedAtMs: number;
  source: 'preset' | 'instant';
  presetId?: string;
  presetName?: string;
  presetIcon?: PresetIconId;
  reversed?: boolean;
  originId: string;
  originName: string;
  destId: string;
  destName: string;
  variant: JourneyVariant;
  preferredModes: JourneyModePref[];
  estimatedFareRp: number;
  totalDurationMin: number;
  legs: JourneyLeg[];
  transfers: JourneyTransferInfo[];
}

export interface ActiveGuidedSession {
  savedAtMs: number;
  source: 'preset' | 'instant';
  presetId?: string;
  title: string;
  originId: string;
  destId: string;
  variant: JourneyVariant;
  preferredModes: JourneyModePref[];
  estimatedFareRp: number;
  option: JourneyOption;
  /** Flat step index: 0 = waiting at origin, 1 = on leg 0, 2 = transfer 0 (if any), ... last = arrived */
  stepIndex: number;
  cameraMode: 'platform' | 'forward' | 'north';
}

export const MAX_SAVED_PRESETS = 5;
export const MAX_HISTORY_ENTRIES = 25;

const PRESETS_KEY = 'trakarta-v2-journey-presets';
const HISTORY_KEY = 'trakarta-v2-journey-history';
const ACTIVE_SESSION_KEY = 'trakarta-v2-active-journey';
const ACTIVE_SESSION_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours

export const DEFAULT_AUTO_RULES: PresetAutoRules = {
  weekdayMorning: 'fastest',
  weekdayEvening: 'comfiest',
  weekend: 'cheapest',
};

function haversineKm(lon1: number, lat1: number, lon2: number, lat2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Estimate reference fare in Rupiah from official published Jabodetabek rail tariff tables
 * (KCI, MRT Jakarta, LRT Jabodebek, LRT Jakarta, KA Bandara Basoetta).
 * Consecutive KRL legs share a single tap-in fare (Rp 3.000 first 25 km + Rp 1.000 per next 10 km).
 */
export function estimateJourneyFareRp(
  legs: readonly JourneyLeg[],
  stations: StationsAsset,
  isPeakHour = true,
): number {
  if (legs.length === 0) return 0;
  const stById = new Map(stations.stations.map((s) => [s.id, s]));
  const legKm = (leg: JourneyLeg): number => {
    const a = stById.get(leg.fromId);
    const b = stById.get(leg.toId);
    if (!a || !b) return 8;
    // Track distance is roughly 1.18x straight-line distance in Jabodetabek
    return Math.max(1, haversineKm(a.lon, a.lat, b.lon, b.lat) * 1.18);
  };

  let totalRp = 0;
  let krlBlockKm = 0;

  const flushKrl = () => {
    if (krlBlockKm <= 0) return;
    const extraBlocks = krlBlockKm > 25 ? Math.ceil((krlBlockKm - 25) / 10) : 0;
    totalRp += 3000 + extraBlocks * 1000;
    krlBlockKm = 0;
  };

  for (const leg of legs) {
    const pref = getRouteModePref(leg.routeId);
    const km = legKm(leg);

    if (pref === 'KRL') {
      krlBlockKm += km;
      continue;
    }

    flushKrl();

    if (pref === 'MRT') {
      // MRT Jakarta: Rp 3.000 base up to Rp 14.000 end-to-end (~15.7 km)
      const fare = Math.min(14000, Math.max(3000, Math.round((3000 + km * 720) / 1000) * 1000));
      totalRp += fare;
    } else if (pref === 'LRT') {
      if (leg.routeId === 'LRT_JKT') {
        totalRp += 5000; // LRT Jakarta flat fare
      } else {
        // LRT Jabodebek: Rp 5.000 first km + Rp 700/km, capped Rp 20.000 peak / Rp 10.000 off-peak
        const cap = isPeakHour ? 20000 : 10000;
        const raw = 5000 + Math.max(0, km - 1) * 700;
        totalRp += Math.min(cap, Math.round(raw / 500) * 500);
      }
    } else if (pref === 'BASOETTA') {
      // KA Bandara Basoetta: Rp 70.000 to/from BST (Rp 50.000 from BPR), Rp 30.000 city-only leg
      const touchesAirport = leg.fromId === 'BST' || leg.toId === 'BST';
      const touchesBpr = leg.fromId === 'BPR' || leg.toId === 'BPR';
      totalRp += touchesAirport ? (touchesBpr ? 50000 : 70000) : 30000;
    }
  }
  flushKrl();

  return totalRp;
}

export function formatRp(amount: number): string {
  return `~Rp ${Math.round(amount).toLocaleString('id-ID')}`;
}

export function resolveActiveVariantForPreset(
  preset: SavedJourneyPreset,
  wib: WibClockInfo,
): { variant: JourneyVariant; ruleMatched: boolean } {
  if (!preset.autoRulesEnabled) {
    return { variant: preset.defaultVariant, ruleMatched: false };
  }
  if (wib.isWeekend) {
    return { variant: preset.autoRules.weekend, ruleMatched: true };
  }
  const hour = wib.serviceSeconds / 3600;
  if (hour >= 6 && hour < 10) {
    return { variant: preset.autoRules.weekdayMorning, ruleMatched: true };
  }
  if (hour >= 16 && hour < 20) {
    return { variant: preset.autoRules.weekdayEvening, ruleMatched: true };
  }
  return { variant: preset.defaultVariant, ruleMatched: false };
}

function summarizeOption(opt: JourneyOption, locale: 'id' | 'en'): string {
  const modeNames = [...new Set(opt.legs.map((l) => getRouteModePref(l.routeId)))].map((m) =>
    m === 'BASOETTA' ? (locale === 'id' ? 'KA Bandara' : 'Airport Rail') : m,
  );
  const transfers = Math.max(0, opt.legs.length - 1);
  const trTxt =
    transfers === 0
      ? locale === 'id'
        ? 'Langsung'
        : 'Direct'
      : `${transfers}x transit`;
  return `${modeNames.join(' + ')} · ${trTxt}`;
}

/**
 * Compute up to 3 distinct smart journey variants:
 *  - fastest (Tercepat): earliest arrival across preferred modes
 *  - cheapest (Termurah): lowest reference Rp fare (avoids Basoetta & double tap-in where KRL reaches)
 *  - comfiest (Ternyaman): fewest transfers + shortest walking + prefers MRT/LRT/Basoetta + avoids crowded hubs
 */
export function planJourneyVariants(
  schedule: ScheduleAsset,
  stations: StationsAsset,
  originId: string,
  destId: string,
  serviceSeconds: number,
  preferredModes: readonly JourneyModePref[] = ALL_JOURNEY_MODE_PREFS,
  crowdSnapshot?: CrowdSnapshot | null,
): JourneyVariantOption[] {
  if (!originId || !destId || originId === destId) return [];
  const hour = (((serviceSeconds % 86400) + 86400) % 86400) / 3600;
  const isPeak = (hour >= 6 && hour < 9.5) || (hour >= 16 && hour < 19.5);
  const prefs = preferredModes.length > 0 ? preferredModes : ALL_JOURNEY_MODE_PREFS;

  // Gather rich candidate pool: preferred modes + KRL-only (for cheapest) + fewest-transfers (for comfiest)
  const pool: JourneyOption[] = [
    ...planScheduledJourneys(schedule, stations, originId, destId, serviceSeconds, {
      limit: 6,
      preferredModes: prefs,
      priority: 'fastest',
    }),
    ...planScheduledJourneys(schedule, stations, originId, destId, serviceSeconds, {
      limit: 4,
      preferredModes: prefs,
      priority: 'fewest_transfers',
    }),
  ];

  // Also check KRL-only candidate when KRL is allowed (often unlocks the cheapest single-ticket route)
  if (prefs.includes('KRL') && prefs.length > 1) {
    pool.push(
      ...planScheduledJourneys(schedule, stations, originId, destId, serviceSeconds, {
        limit: 3,
        preferredModes: ['KRL'],
        priority: 'fastest',
      }),
    );
  }

  // Deduplicate by route+transfer signature (keep earliest arrival for each unique corridor pattern)
  const byPattern = new Map<string, JourneyOption>();
  for (const opt of pool) {
    const sig = opt.legs.map((l) => `${l.routeId}:${l.fromId}->${l.toId}`).join('|');
    const prev = byPattern.get(sig);
    if (!prev || opt.arriveSec < prev.arriveSec) {
      byPattern.set(sig, opt);
    }
  }
  const candidates = [...byPattern.values()];
  if (candidates.length === 0) return [];

  const scored = candidates.map((opt) => {
    const fareRp = estimateJourneyFareRp(opt.legs, stations, isPeak);
    const totalWalkMin = (opt.transfers || []).reduce((acc, tr) => acc + (tr.walkMin || 0), 0);
    const transferCount = Math.max(0, opt.legs.length - 1);
    const nonKrlLegs = opt.legs.filter((l) => getRouteModePref(l.routeId) !== 'KRL').length;

    // Penalize stations currently reported as crowded/packed in community crowd data
    let crowdPenalty = 0;
    if (crowdSnapshot?.items) {
      for (const tr of opt.transfers || []) {
        const s = crowdSnapshot.items[`station:${tr.fromStationId}`];
        if (s?.confidence === 'SUFFICIENT' && s.level !== null && s.level >= 3) {
          crowdPenalty += s.level >= 4 ? 14 : 7;
        }
      }
    }

    // Comfiest score (lower = comfier): fewer transfers, shorter walks, bonus for MRT/LRT/Basoetta AC cabins
    const comfyScore =
      transferCount * 16 +
      totalWalkMin * 2.2 +
      opt.totalDurationMin * 0.35 -
      nonKrlLegs * 4.5 +
      crowdPenalty;

    return { opt, fareRp, comfyScore, transferCount };
  });

  const pickFastest = [...scored].sort(
    (a, b) => a.opt.arriveSec - b.opt.arriveSec || a.opt.totalDurationMin - b.opt.totalDurationMin,
  )[0];

  const pickCheapest = [...scored].sort(
    (a, b) => a.fareRp - b.fareRp || a.opt.arriveSec - b.opt.arriveSec,
  )[0];

  const pickComfiest = [...scored].sort(
    (a, b) => a.comfyScore - b.comfyScore || a.opt.arriveSec - b.opt.arriveSec,
  )[0];

  // Collapse duplicates cleanly so identical routes carry combined badges instead of duplicate cards
  const rawPicks: Array<{ variant: JourneyVariant; item: (typeof scored)[number] }> = [
    { variant: 'fastest', item: pickFastest },
    { variant: 'cheapest', item: pickCheapest },
    { variant: 'comfiest', item: pickComfiest },
  ];

  const out: JourneyVariantOption[] = [];
  const keyToIdx = new Map<string, number>();

  for (const { variant, item } of rawPicks) {
    const key = item.opt.legs.map((l) => `${l.tripId}:${l.fromId}->${l.toId}`).join('|');
    const existingIdx = keyToIdx.get(key);
    if (existingIdx !== undefined) {
      out[existingIdx].alsoBadges.push(variant);
    } else {
      keyToIdx.set(key, out.length);
      out.push({
        variant,
        alsoBadges: [],
        option: item.opt,
        estimatedFareRp: item.fareRp,
        summaryId: summarizeOption(item.opt, 'id'),
        summaryEn: summarizeOption(item.opt, 'en'),
      });
    }
  }

  return out;
}

// ─── Persistent Storage (Presets, History, Active Session) ──────────────────

export function loadSavedPresets(): SavedJourneyPreset[] {
  try {
    const raw = localStorage.getItem(PRESETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, MAX_SAVED_PRESETS);
  } catch {
    return [];
  }
}

export function savePresetList(presets: readonly SavedJourneyPreset[]): void {
  try {
    localStorage.setItem(PRESETS_KEY, JSON.stringify(presets.slice(0, MAX_SAVED_PRESETS)));
  } catch {
    // Ignore storage quota / private-mode errors
  }
}

export function upsertSavedPreset(preset: SavedJourneyPreset): SavedJourneyPreset[] {
  const cur = loadSavedPresets();
  const idx = cur.findIndex((p) => p.id === preset.id);
  let next: SavedJourneyPreset[];
  if (idx >= 0) {
    next = [...cur];
    next[idx] = preset;
  } else {
    next = [...cur, preset].slice(0, MAX_SAVED_PRESETS);
  }
  savePresetList(next);
  return next;
}

export function deleteSavedPreset(presetId: string): SavedJourneyPreset[] {
  const next = loadSavedPresets().filter((p) => p.id !== presetId);
  savePresetList(next);
  return next;
}

export function setPresetDefaultVariant(presetId: string, variant: JourneyVariant): SavedJourneyPreset[] {
  const next = loadSavedPresets().map((p) =>
    p.id === presetId ? { ...p, defaultVariant: variant } : p,
  );
  savePresetList(next);
  return next;
}

export function loadJourneyHistory(): JourneyHistoryEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, MAX_HISTORY_ENTRIES) : [];
  } catch {
    return [];
  }
}

export function recordJourneyHistory(entry: JourneyHistoryEntry): JourneyHistoryEntry[] {
  const cur = loadJourneyHistory();
  const next = [entry, ...cur.filter((e) => e.id !== entry.id)].slice(0, MAX_HISTORY_ENTRIES);
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function deleteJourneyHistoryEntry(entryId: string): JourneyHistoryEntry[] {
  const next = loadJourneyHistory().filter((e) => e.id !== entryId);
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }
  return next;
}

export function clearJourneyHistory(): void {
  try {
    localStorage.removeItem(HISTORY_KEY);
  } catch {
    // Ignore
  }
}

export function saveActiveGuidedSession(session: ActiveGuidedSession | null): void {
  try {
    if (!session) {
      localStorage.removeItem(ACTIVE_SESSION_KEY);
    } else {
      localStorage.setItem(ACTIVE_SESSION_KEY, JSON.stringify(session));
    }
  } catch {
    // Ignore
  }
}

export function loadActiveGuidedSession(nowMs = Date.now()): ActiveGuidedSession | null {
  try {
    const raw = localStorage.getItem(ACTIVE_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ActiveGuidedSession;
    if (!parsed || typeof parsed.savedAtMs !== 'number') return null;
    if (nowMs - parsed.savedAtMs > ACTIVE_SESSION_TTL_MS) {
      localStorage.removeItem(ACTIVE_SESSION_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

// ─── Haptics Helper (Android APK & Mobile Web) ──────────────────────────────

export function triggerHaptic(kind: 'tap' | 'pin' | 'approach' | 'transfer' | 'arrive'): void {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  if (typeof navigator.vibrate !== 'function') return;
  try {
    if (kind === 'tap') navigator.vibrate(12);
    else if (kind === 'pin') navigator.vibrate([12, 28, 16]);
    else if (kind === 'approach') navigator.vibrate([18, 40, 26]);
    else if (kind === 'transfer') navigator.vibrate([20, 45, 20]);
    else if (kind === 'arrive') navigator.vibrate([16, 35, 16, 35, 42]);
  } catch {
    // Ignore unsupported vibration environments
  }
}

/**
 * Compute initial compass bearing (0..360 deg, 0 = North, 90 = East) from point A to point B.
 */
export function computeGeoBearingDeg(lon1: number, lat1: number, lon2: number, lat2: number): number {
  const phi1 = (lat1 * Math.PI) / 180;
  const phi2 = (lat2 * Math.PI) / 180;
  const dLam = ((lon2 - lon1) * Math.PI) / 180;
  const y = Math.sin(dLam) * Math.cos(phi2);
  const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLam);
  const deg = (Math.atan2(y, x) * 180) / Math.PI;
  return (deg + 360) % 360;
}

export function getRouteIdsFromOption(option: JourneyOption): RouteId[] {
  return [...new Set(option.legs.map((l) => l.routeId))];
}
