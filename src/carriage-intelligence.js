/**
 * Conservative per-carriage community aggregation.
 * Train-level observations are never inherited by a carriage.
 */
import { getActiveReports } from './community.js';

const VALID_SEATS = new Set(['MANY', 'SOME', 'NONE_OBSERVED', 'UNKNOWN']);

function deduplicateLatest(reports) {
  const latest = new Map();
  for (const report of reports) {
    const reporter = report.reporterId || `anonymous:${report.id}`;
    const previous = latest.get(reporter);
    if (!previous || Date.parse(report.submittedAt) > Date.parse(previous.submittedAt)) latest.set(reporter, report);
  }
  return [...latest.values()];
}

function freshness(ageMinutes) {
  if (ageMinutes < 10) return 'CURRENT';
  if (ageMinutes < 20) return 'AGING';
  return 'STALE';
}

function dimensionSummary(reports, field, now) {
  const values = reports.filter(report => report[field] !== null && report[field] !== undefined);
  if (!values.length) return { state: 'unknown', value: null, count: 0, label: 'Belum ada observasi' };
  const counts = new Map();
  for (const report of values) counts.set(report[field], (counts.get(report[field]) || 0) + 1);
  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  const tied = ranked.length > 1 && ranked[0][1] === ranked[1][1];
  const value = tied ? null : ranked[0][0];
  const latest = Math.max(...values.map(report => Date.parse(report.submittedAt)));
  return {
    state: tied ? 'conflicting' : values.length < 2 ? 'limited_sample' : 'reported',
    value,
    count: values.length,
    label: tied ? 'Observasi berbeda' : value,
    newestAt: new Date(latest).toISOString(),
    ageMinutes: Math.max(0, Math.round((now - latest) / 60000)),
    freshness: freshness(Math.max(0, (now - latest) / 60000)),
  };
}

export function summarizeCarriage({ reports, trainInstanceId, carriageIndex, now = Date.now() }) {
  if (!Array.isArray(reports) || !trainInstanceId || !Number.isInteger(carriageIndex) || carriageIndex < 1) {
    throw new TypeError('Laporan, perjalanan kereta, dan nomor posisi gerbong wajib valid.');
  }
  const scoped = getActiveReports(reports, now).filter(report =>
    report.reportType === 'CARRIAGE_CROWD' &&
    report.trainInstanceId === trainInstanceId &&
    report.carriageIndex === carriageIndex
  );
  const unique = deduplicateLatest(scoped);
  if (!unique.length) {
    return {
      state: 'unknown', trainInstanceId, carriageIndex, source: 'COMMUNITY',
      reportCount: 0, distinctContributors: 0,
      crowd: { state: 'unknown', value: null, count: 0, label: 'Belum ada laporan terbaru' },
      seats: { state: 'unknown', value: null, count: 0, label: 'Belum ada observasi' },
    };
  }
  const latest = Math.max(...unique.map(report => Date.parse(report.submittedAt)));
  const age = Math.max(0, (now - latest) / 60000);
  const crowdReports = unique.filter(report => Number.isInteger(report.level) && report.level >= 1 && report.level <= 5);
  const seatReports = unique.filter(report => VALID_SEATS.has(report.seatAvailability));
  const seats = dimensionSummary(seatReports, 'seatAvailability', now);
  const levels = crowdReports.map(report => report.level).sort((a,b)=>a-b);
  const middle = Math.floor(levels.length / 2);
  const crowdValue = !levels.length ? null : levels.length % 2 ? levels[middle] : (levels[middle-1] + levels[middle]) / 2;
  const spread = levels.length ? levels.at(-1) - levels[0] : 0;
  const crowd = !levels.length
    ? { state: 'unknown', value: null, count: 0, label: 'Belum ada observasi' }
    : {
        state: levels.length < 2 ? 'limited_sample' : spread > 2 ? 'conflicting' : 'reported',
        value: crowdValue, count: levels.length,
        label: ['','Sangat lengang','Lengang','Normal','Padat','Sangat padat'][Math.round(crowdValue)],
        spread,
        newestAt: new Date(Math.max(...crowdReports.map(report => Date.parse(report.submittedAt)))).toISOString(),
        ageMinutes: Math.max(0, Math.round((now - Math.max(...crowdReports.map(report => Date.parse(report.submittedAt)))) / 60000)),
        freshness: freshness(Math.max(0, (now - Math.max(...crowdReports.map(report => Date.parse(report.submittedAt)))) / 60000)),
      };
  return {
    state: unique.length < 2 ? 'limited_sample' : 'reported',
    trainInstanceId, carriageIndex, source: 'COMMUNITY',
    reportCount: scoped.length,
    distinctContributors: unique.length,
    newestAt: new Date(latest).toISOString(),
    ageMinutes: Math.round(age),
    freshness: freshness(age),
    crowd,
    seats,
    disclaimer: 'Observasi pengguna, bukan data resmi. Kondisi gerbong lain tidak digunakan untuk mengisi data gerbong ini.',
  };
}
