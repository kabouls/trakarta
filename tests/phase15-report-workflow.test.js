import test from 'node:test';
import assert from 'node:assert/strict';
import { canPromptSurvey, createLocalReport, validateCommunityReport } from '../src/report-workflow.js';

const journey = { status: 'ONBOARD', localInstanceId: 'journey-1' };

test('survey prompts require an onboard journey', () => {
  assert.equal(canPromptSurvey({ journey: { status: 'WAITING_TO_BOARD' } }).allowed, false);
  assert.equal(canPromptSurvey({ journey }).allowed, true);
});

test('survey prompt cap and cooldown are enforced', () => {
  assert.equal(canPromptSurvey({ journey, promptCount: 3 }).reason, 'prompt_limit_reached');
  assert.equal(canPromptSurvey({ journey, lastPromptAt: 1000, now: 1001 }).reason, 'cooldown');
  assert.equal(canPromptSurvey({ journey, lastPromptAt: 1000, now: 301001 }).allowed, true);
});

test('carriage report requires an onboard journey and valid carriage index', () => {
  const input = { reportType: 'CARRIAGE_CROWD', location: 'KRL demo', carriageIndex: 13, crowdLevel: 4 };
  assert.equal(validateCommunityReport(input, null).valid, false);
  assert.equal(validateCommunityReport(input, journey).valid, false);
  assert.equal(validateCommunityReport({ ...input, carriageIndex: 3 }, journey).valid, true);
});

test('local report records provenance, expiry and memory-only persistence', () => {
  const { report, errors } = createLocalReport({ reportType: 'CARRIAGE_CROWD', location: 'KRL demo', carriageIndex: 3, crowdLevel: 4, seatAvailability: 'SOME' }, journey, { now: 1000, sequence: 2 });
  assert.deepEqual(errors, []);
  assert.equal(report.id, 'local-2');
  assert.equal(report.trainInstanceId, 'journey-1');
  assert.equal(report.evidence, 'USER_DECLARATION');
  assert.equal(report.persistence, 'MEMORY_ONLY');
  assert.equal(Date.parse(report.expiresAt) - Date.parse(report.submittedAt), 20 * 60 * 1000);
});

test('platform reports can be submitted without an active train journey', () => {
  const { report, errors } = createLocalReport({ reportType: 'PLATFORM_CROWD', location: 'Manggarai', crowdLevel: 5 }, null, { now: 0 });
  assert.deepEqual(errors, []);
  assert.equal(report.trainInstanceId, null);
});
