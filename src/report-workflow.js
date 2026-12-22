/** Client-side report workflow policy. No persistence or network side effects. */
export const MAX_PROMPTS_PER_JOURNEY = 3;
export const PROMPT_COOLDOWN_MS = 5 * 60 * 1000;

export function canPromptSurvey({ journey, promptCount = 0, lastPromptAt = null, now = Date.now() }) {
  if (!journey || journey.status !== 'ONBOARD') return { allowed: false, reason: 'journey_not_onboard' };
  if (promptCount >= MAX_PROMPTS_PER_JOURNEY) return { allowed: false, reason: 'prompt_limit_reached' };
  if (lastPromptAt !== null && now - lastPromptAt < PROMPT_COOLDOWN_MS) return { allowed: false, reason: 'cooldown' };
  return { allowed: true, reason: 'eligible' };
}

export function validateCommunityReport(input, journey = null) {
  const errors = [];
  const allowedTypes = new Set(['TRAIN_CROWD', 'CARRIAGE_CROWD', 'PLATFORM_CROWD', 'QUEUE', 'DISRUPTION']);
  if (!input || !allowedTypes.has(input.reportType)) errors.push('Jenis laporan tidak valid.');
  if (!input?.location || typeof input.location !== 'string' || !input.location.trim()) errors.push('Lokasi wajib dipilih.');
  if (['TRAIN_CROWD', 'CARRIAGE_CROWD'].includes(input?.reportType) && journey?.status !== 'ONBOARD') errors.push('Laporan kondisi kereta hanya dapat dibuat setelah konfirmasi naik.');
  if (input?.reportType === 'CARRIAGE_CROWD') {
    if (!Number.isInteger(Number(input.carriageIndex)) || Number(input.carriageIndex) < 1 || Number(input.carriageIndex) > 12) errors.push('Nomor gerbong harus antara 1 dan 12.');
  }
  if (['TRAIN_CROWD', 'CARRIAGE_CROWD', 'PLATFORM_CROWD'].includes(input?.reportType)) {
    if (!Number.isInteger(Number(input.crowdLevel)) || Number(input.crowdLevel) < 1 || Number(input.crowdLevel) > 5) errors.push('Tingkat kepadatan harus antara 1 dan 5.');
  }
  if (input?.seatAvailability && !['MANY', 'SOME', 'NONE_OBSERVED', 'UNKNOWN'].includes(input.seatAvailability)) errors.push('Kategori ketersediaan kursi tidak valid.');
  return { valid: errors.length === 0, errors };
}

export function createLocalReport(input, journey, { now = Date.now(), sequence = 1 } = {}) {
  const validation = validateCommunityReport(input, journey);
  if (!validation.valid) return { report: null, errors: validation.errors };
  const onboardReport = ['TRAIN_CROWD', 'CARRIAGE_CROWD'].includes(input.reportType);
  const report = {
    id: `local-${sequence}`,
    reportType: input.reportType,
    location: input.location.trim(),
    level: input.crowdLevel === '' || input.crowdLevel === undefined ? null : Number(input.crowdLevel),
    carriageIndex: input.reportType === 'CARRIAGE_CROWD' ? Number(input.carriageIndex) : null,
    seatAvailability: input.reportType === 'CARRIAGE_CROWD' ? (input.seatAvailability || 'UNKNOWN') : null,
    trainInstanceId: onboardReport ? journey.localInstanceId : null,
    reporterId: 'local-session',
    evidence: 'USER_DECLARATION',
    submittedAt: new Date(now).toISOString(),
    expiresAt: new Date(now + 20 * 60 * 1000).toISOString(),
    status: 'VISIBLE',
    persistence: 'MEMORY_ONLY',
  };
  return { report, errors: [] };
}
