import { test } from 'node:test';
import assert from 'node:assert/strict';
import { triage, findSimilarCases, suggestAction, HIGH_VALUE_THRESHOLD_MINOR } from '../src/lib/triage.js';
import { getRunbook } from '../src/lib/runbooks.js';
import { HISTORY, DEMO_PAYOUT } from '../src/fixtures/history.js';

const base = { ...DEMO_PAYOUT, failureReceivedAt: '2026-12-07T10:00:00.000Z' };

test('demo payout triages to confirm-details with runbook RB-03 and similar cases', () => {
  const t = triage(base, HISTORY);
  assert.equal(t.failureCode, 'INVALID_ACCOUNT');
  assert.equal(t.runbook.id, 'RB-03');
  assert.equal(t.suggestion.action, 'CONFIRM_DETAILS_THEN_REISSUE');
  assert.ok(t.similar.length >= 2);
  assert.ok(t.similar.every((s) => s.failureCode === 'INVALID_ACCOUNT'));
  assert.equal(t.confidence, 'HIGH');
  assert.equal(t.movesMoney, false);
  assert.match(t.beneficiaryMessage, /never ask for your PIN/);
  assert.match(t.internalNote, /second-person approval/);
});

test('similar cases are ranked and capped at 3', () => {
  const sims = findSimilarCases({ ...base, failureCode: 'TIMEOUT' }, HISTORY);
  assert.ok(sims.length <= 3);
  for (let i = 1; i < sims.length; i += 1) assert.ok(sims[i - 1].score >= sims[i].score);
});

test('timeout after two attempts escalates instead of retrying', () => {
  const t = triage({ ...base, reason: 'Transfer timed out', failureCode: undefined, attempts: 2 }, HISTORY);
  assert.equal(t.failureCode, 'TIMEOUT');
  assert.equal(t.suggestion.action, 'ESCALATE_TO_PROVIDER');
});

test('first timeout follows the runbook and history (verify then retry once)', () => {
  const t = triage({ ...base, reason: 'Transfer timed out', failureCode: undefined, attempts: 1, useCase: 'GIG_PAY' }, HISTORY);
  assert.equal(t.suggestion.action, 'VERIFY_THEN_RETRY_ONCE');
});

test('history majority can override the runbook default', () => {
  const p = { ...base, failureCode: 'NAME_MISMATCH' };
  const history = [
    { id: 'a', failureCode: 'NAME_MISMATCH', rail: 'MOBILE_MONEY', currency: 'GHS', amountMinor: 70000, resolutionAction: 'ESCALATE', outcome: 'x' },
    { id: 'b', failureCode: 'NAME_MISMATCH', rail: 'MOBILE_MONEY', currency: 'GHS', amountMinor: 70000, resolutionAction: 'ESCALATE', outcome: 'y' },
  ];
  const s = suggestAction(p, getRunbook('NAME_MISMATCH'), findSimilarCases(p, history));
  assert.equal(s.action, 'ESCALATE');
  assert.ok(s.reasons.some((r) => r.includes('2 of 2')));
});

test('high value plus wrong-recipient risk is HIGH risk', () => {
  const t = triage({ ...base, amountMinor: HIGH_VALUE_THRESHOLD_MINOR + 1 }, HISTORY);
  assert.equal(t.suggestion.riskLevel, 'HIGH');
});

test('duplicates never suggest a retry and draft no beneficiary message', () => {
  const t = triage({ ...base, reason: 'Duplicate reference', failureCode: undefined }, HISTORY);
  assert.equal(t.suggestion.action, 'CHECK_ORIGINAL_NO_RETRY');
  assert.equal(t.beneficiaryMessage, '');
  assert.ok(t.suggestion.risks.some((r) => /twice/.test(r)));
});

test('unknown failures get LOW confidence and escalate', () => {
  const t = triage({ ...base, reason: 'zzz', failureCode: undefined }, []);
  assert.equal(t.failureCode, 'UNKNOWN');
  assert.equal(t.confidence, 'LOW');
  assert.equal(t.suggestion.action, 'ESCALATE');
});

test('the current payout is never its own similar case', () => {
  const history = [{ ...base, id: base.id, failureCode: 'INVALID_ACCOUNT', resolutionAction: 'X', outcome: 'o' }];
  assert.equal(findSimilarCases({ ...base, failureCode: 'INVALID_ACCOUNT' }, history).length, 0);
});

test('fixtures are all labelled simulated', () => {
  assert.ok(HISTORY.every((h) => h.simulated === true && h.id.startsWith('SIM-')));
  assert.equal(DEMO_PAYOUT.simulated, true);
});
