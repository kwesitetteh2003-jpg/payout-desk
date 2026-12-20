import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newCase, recordTriage, proposeAction, approve, reject, canApprove, elapsedMs, STATES, ApprovalError } from '../src/lib/approval.js';

const T0 = '2026-12-07T10:00:00.000Z';
const triageResult = { suggestion: { action: 'VERIFY_THEN_RETRY_ONCE', label: 'Verify then retry once' } };

function pending() {
  let c = newCase({ payoutId: 'P1', failureReceivedAt: T0, now: T0 });
  c = recordTriage(c, { actor: 'alice', triage: triageResult, now: '2026-12-07T10:00:10.000Z' });
  return proposeAction(c, { actor: 'alice', action: 'VERIFY_THEN_RETRY_ONCE', now: '2026-12-07T10:00:20.000Z' });
}

test('requester cannot approve their own action', () => {
  const c = pending();
  assert.equal(canApprove(c, 'alice').ok, false);
  assert.throws(() => approve(c, { actor: 'alice' }), (e) => e instanceof ApprovalError && e.code === 'SAME_PERSON');
});

test('requester cannot reject their own action either', () => {
  assert.throws(() => reject(pending(), { actor: 'alice' }), (e) => e.code === 'SAME_PERSON');
});

test('a second person can approve and time-to-resolution is measured from failure receipt', () => {
  const c = approve(pending(), { actor: 'bob', now: '2026-12-07T10:00:42.000Z' });
  assert.equal(c.state, STATES.APPROVED);
  assert.equal(c.decision.by, 'bob');
  assert.equal(c.timeToResolutionMs, 42000);
  assert.equal(elapsedMs(c, '2026-12-08T00:00:00.000Z'), 42000);
  assert.deepEqual(c.audit.map((a) => a.event), ['FAILURE_RECEIVED', 'TRIAGED', 'APPROVAL_REQUESTED', 'APPROVED']);
});

test('cannot approve twice or approve without a pending request', () => {
  const approved = approve(pending(), { actor: 'bob' });
  assert.throws(() => approve(approved, { actor: 'carol' }), ApprovalError);
  const fresh = newCase({ payoutId: 'P2', now: T0 });
  assert.throws(() => approve(fresh, { actor: 'bob' }), ApprovalError);
});

test('cannot request approval before triage', () => {
  const fresh = newCase({ payoutId: 'P3', now: T0 });
  assert.throws(() => proposeAction(fresh, { actor: 'alice', action: 'X' }), (e) => e.code === 'BAD_STATE');
});

test('after a rejection a new request can be made and approved by someone else', () => {
  let c = reject(pending(), { actor: 'bob', reason: 'check balance first' });
  assert.equal(c.state, STATES.REJECTED);
  c = proposeAction(c, { actor: 'bob', action: 'TOP_UP_THEN_RETRY' });
  assert.throws(() => approve(c, { actor: 'bob' }), (e) => e.code === 'SAME_PERSON');
  c = approve(c, { actor: 'alice' });
  assert.equal(c.state, STATES.APPROVED);
  assert.equal(c.decision.by, 'alice');
});

test('anonymous users cannot approve', () => {
  assert.equal(canApprove(pending(), undefined).ok, false);
});

test('open case elapsed time counts up until approval', () => {
  assert.equal(elapsedMs(pending(), '2026-12-07T10:01:00.000Z'), 60000);
});

test('triage is frozen while an approval is pending or after approval', () => {
  const c = pending();
  assert.throws(() => recordTriage(c, { actor: 'bob', triage: triageResult }), (e) => e.code === 'BAD_STATE');
  const approved = approve(c, { actor: 'bob' });
  assert.throws(() => recordTriage(approved, { actor: 'bob', triage: triageResult }), (e) => e.code === 'BAD_STATE');
});
