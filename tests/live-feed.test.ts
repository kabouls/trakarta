import { describe, expect, it } from 'vitest';
import { isKrlRelevant, parseGoogleNewsRss, parseIndonesianKrlAlert } from '../worker/src/parser.js';
import { getActiveAlertsForStation, getCrowdMeta, type ServiceAlert } from '../src/data/live-feed.js';
import { INTRO_RESET_MS, markWeekendDismissed, shouldShowWeekendModal } from '../src/ui/welcome-modal.js';

describe('Indonesian KRL Alert Parser & Crowd Helpers', () => {
  it('detects disruption severity, stations, and routes from KRL notices', () => {
    const res = parseIndonesianKrlAlert(
      'Gangguan pantograf KRL Commuter Line Bogor di antara Stasiun Manggarai dan Cikini.'
    );
    expect(res.severity).toBe('DISRUPTION');
    expect(res.status).toBe('ACTIVE');
    expect(res.routes).toContain('BOGOR');
    expect(res.stations).toContain('MRI');
    expect(res.stations).toContain('CKI');
  });

  it('detects delay and resolved notices cleanly', () => {
    const delay = parseIndonesianKrlAlert(
      'Rekayasa pola operasi Commuter Line Cikarang: antrean masuk Stasiun Jatinegara.'
    );
    expect(delay.severity).toBe('DELAY');
    expect(delay.routes).toContain('CIKARANG');
    expect(delay.stations).toContain('JNG');

    const resolved = parseIndonesianKrlAlert(
      'Gangguan operasional di Tanah Abang telah selesai, perjalanan KRL normal kembali.'
    );
    expect(resolved.status).toBe('RESOLVED');
    expect(resolved.stations).toContain('THB');
  });

  it('parses Google News RSS XML items cleanly', () => {
    const xml = `<rss><channel><item><title>Gangguan KRL Bogor di Manggarai - Kompas.com</title><link>https://example.com/1</link><pubDate>Tue, 29 Dec 2026 05:00:00 GMT</pubDate><source>Kompas.com</source><description><![CDATA[KRL Bogor mengalami antrean]]></description></item></channel></rss>`;
    const items = parseGoogleNewsRss(xml);
    expect(items).toHaveLength(1);
    expect(items[0].title).toBe('Gangguan KRL Bogor di Manggarai');
    expect(items[0].sourceName).toBe('Kompas.com');
    expect(isKrlRelevant(items[0].title)).toBe(true);
  });

  it('matches active alerts to stations and returns 5-level crowd metadata', () => {
    const alerts: ServiceAlert[] = [
      {
        id: 'a1',
        sourceKind: 'OFFICIAL_SOCIAL',
        sourceName: '@CommuterLine',
        sourceUrl: 'https://x.com/CommuterLine',
        title: 'Antrean masuk Manggarai',
        summary: 'Antrean masuk Manggarai',
        severity: 'DELAY',
        status: 'ACTIVE',
        affectedRoutes: ['BOGOR'],
        affectedStations: ['MRI'],
        publishedAt: Date.now(),
        expiresAt: Date.now() + 3600_000,
      },
    ];
    expect(getActiveAlertsForStation(alerts, 'MRI', ['BOGOR'])).toHaveLength(1);
    expect(getActiveAlertsForStation(alerts, 'TNG', ['TANGERANG'])).toHaveLength(0);
    expect(getCrowdMeta(1)?.labelId).toBe('Tidak ramai');
    expect(getCrowdMeta(5)?.labelId).toBe('Sangat ramai');
    expect(getCrowdMeta(null)).toBeNull();
  });

  it('shows weekend warning only on weekends and respects 7-day mute', () => {
    const store = new Map<string, string>();
    (globalThis as unknown as { localStorage: Storage }).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
      removeItem: (k: string) => { store.delete(k); },
      clear: () => { store.clear(); },
      key: () => null,
      length: 0,
    };

    const now = 1_700_000_000_000;
    expect(shouldShowWeekendModal(false, now)).toBe(false);
    expect(shouldShowWeekendModal(true, now)).toBe(true);

    markWeekendDismissed(true, now);
    expect(shouldShowWeekendModal(true, now + 3 * 24 * 60 * 60 * 1000)).toBe(false);
    expect(shouldShowWeekendModal(true, now + INTRO_RESET_MS + 1000)).toBe(true);
  });
});
