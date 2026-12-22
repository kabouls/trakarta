/** Community crowd aggregation helpers. Reports are observations, not official facts. */

export const CROWD_LABELS = {
  1: 'Sangat lengang',
  2: 'Lengang',
  3: 'Normal',
  4: 'Padat',
  5: 'Sangat padat',
};

export function getActiveReports(reports, now = Date.now()) {
  return reports.filter((r) =>
    r.status !== 'REMOVED' && r.status !== 'HIDDEN' &&
    Number.isFinite(Date.parse(r.submittedAt)) &&
    Number.isFinite(Date.parse(r.expiresAt)) &&
    Date.parse(r.submittedAt) <= now && Date.parse(r.expiresAt) > now
  );
}

/**
 * Returns a transparent summary. It deliberately avoids a fabricated confidence percentage.
 * One reporter cannot create a community consensus by submitting multiple reports.
 */
export function summarizeCrowd(reports, now = Date.now()) {
  const active = getActiveReports(reports, now).filter((r) => Number.isInteger(r.level) && r.level >= 1 && r.level <= 5);
  const byReporter = new Map();
  for (const report of active) {
    const key = report.reporterId || `anonymous:${report.id}`;
    const existing = byReporter.get(key);
    if (!existing || Date.parse(report.submittedAt) > Date.parse(existing.submittedAt)) byReporter.set(key, report);
  }
  const unique = [...byReporter.values()];
  if (!unique.length) return { state: 'no_current_reports', label: 'Belum ada laporan terkini', count: 0, source: 'COMMUNITY' };
  const sorted = unique.map((r) => r.level).sort((a, b) => a - b);
  const median = sorted.length % 2 ? sorted[(sorted.length - 1) / 2] : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2;
  const spread = sorted.at(-1) - sorted[0];
  const newestAt = Math.max(...unique.map((r) => Date.parse(r.submittedAt)));
  const ageMinutes = Math.max(0, (now - newestAt) / 60000);
  const agreement = spread <= 1 ? 'reports_agree' : spread <= 2 ? 'mixed_reports' : 'conflicting_reports';
  const support = unique.length >= 5 ? 'multiple_reports' : unique.length >= 2 ? 'some_reports' : 'single_report';
  return {
    state: 'reported',
    medianLevel: median,
    label: CROWD_LABELS[Math.round(median)],
    count: unique.length,
    support,
    agreement,
    newestAt: new Date(newestAt).toISOString(),
    ageMinutes: Math.round(ageMinutes),
    source: 'COMMUNITY',
  };
}

/**
 * Compare boarding current vs waiting for next service.
 * Inputs: services [{id, departureAt, scheduledArrivalAt, crowdReports[]}].
 * Recommendation is withheld if evidence is weak or stale.
 */
export function recommendBoarding(services, now = Date.now(), maxReportAgeMinutes = 10) {
  const candidates = services
    .filter((s) => Date.parse(s.departureAt) >= now && Date.parse(s.scheduledArrivalAt) > Date.parse(s.departureAt))
    .sort((a, b) => Date.parse(a.departureAt) - Date.parse(b.departureAt));
  if (!candidates.length) return { decision: 'NO_CLEAR_RECOMMENDATION', reason: 'Tidak ada layanan pembanding yang valid.' };
  const evaluated = candidates.map((s) => ({ ...s, crowd: summarizeCrowd(s.crowdReports || [], now) }));
  const current = evaluated[0];
  const alternative = evaluated.find((s) => s.id !== current.id && s.crowd.state === 'reported' && s.crowd.count >= 2 && s.crowd.ageMinutes <= maxReportAgeMinutes);
  if (current.crowd.state !== 'reported' || current.crowd.count < 2 || current.crowd.ageMinutes > maxReportAgeMinutes) {
    return { decision: 'NO_CLEAR_RECOMMENDATION', reason: 'Laporan kondisi kereta saat ini belum cukup atau sudah terlalu lama.', current, alternative: alternative || null };
  }
  if (!alternative) return { decision: 'NO_CLEAR_RECOMMENDATION', reason: 'Belum ada laporan terbaru yang cukup untuk membandingkan kereta berikutnya.', current, alternative: null };
  const currentCrowd = current.crowd.medianLevel;
  const altCrowd = alternative.crowd.medianLevel;
  const waitMinutes = (Date.parse(alternative.departureAt) - Date.parse(current.departureAt)) / 60000;
  const arrivalPenalty = (Date.parse(alternative.scheduledArrivalAt) - Date.parse(current.scheduledArrivalAt)) / 60000;
  if (altCrowd <= currentCrowd - 1 && waitMinutes <= 15 && arrivalPenalty <= 15) {
    return { decision: 'WAIT', reason: `Kereta berikutnya memiliki laporan kepadatan lebih rendah; estimasi tambahan waktu tiba sekitar ${Math.max(0, Math.round(arrivalPenalty))} menit.`, current, alternative };
  }
  return { decision: 'BOARD', reason: 'Keuntungan kepadatan kereta berikutnya belum cukup untuk membenarkan waktu tunggu tambahan.', current, alternative };
}
