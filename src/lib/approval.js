// Four-eyes approval state machine. Pure functions, unit tested.
// Rule: the person who proposes an action can never approve it.

export const STATES = Object.freeze({
  NEW: 'NEW',
  TRIAGED: 'TRIAGED',
  PENDING_APPROVAL: 'PENDING_APPROVAL',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
});

export class ApprovalError extends Error {
  constructor(message, code) {
    super(message);
    this.name = 'ApprovalError';
    this.code = code;
  }
}

function audit(caseState, entry) {
  return [...(caseState.audit || []), entry];
}

export function newCase({ payoutId, failureReceivedAt, now = new Date().toISOString() }) {
  return {
    payoutId,
    state: STATES.NEW,
    failureReceivedAt: failureReceivedAt || now,
    audit: [{ at: now, actor: 'system', event: 'FAILURE_RECEIVED', detail: `Payout ${payoutId} failure received` }],
  };
}

export function recordTriage(c, { actor, triage, now = new Date().toISOString(), via = 'panel' }) {
  if (!actor) throw new ApprovalError('An actor is required.', 'NO_ACTOR');
  if (c.state === STATES.APPROVED) throw new ApprovalError('This case is already approved.', 'BAD_STATE');
  // Freeze the evidence while an approver is looking at it.
  if (c.state === STATES.PENDING_APPROVAL) throw new ApprovalError('An approval is pending. Approve or reject it before re-running triage.', 'BAD_STATE');
  return {
    ...c,
    state: STATES.TRIAGED,
    triage,
    triagedAt: now,
    audit: audit(c, { at: now, actor, event: 'TRIAGED', detail: `Suggested: ${triage?.suggestion?.label} (via ${via})` }),
  };
}

export function proposeAction(c, { actor, action, note = '', now = new Date().toISOString() }) {
  if (!actor) throw new ApprovalError('An actor is required.', 'NO_ACTOR');
  if (![STATES.TRIAGED, STATES.REJECTED].includes(c.state)) {
    throw new ApprovalError(`Cannot request approval from state ${c.state}. Run triage first.`, 'BAD_STATE');
  }
  if (!action) throw new ApprovalError('An action is required.', 'NO_ACTION');
  return {
    ...c,
    state: STATES.PENDING_APPROVAL,
    proposal: { action, note, proposedBy: actor, proposedAt: now },
    audit: audit(c, { at: now, actor, event: 'APPROVAL_REQUESTED', detail: `Proposed: ${action}${note ? ` (${note})` : ''}` }),
  };
}

export function canApprove(c, actor) {
  if (!c || c.state !== STATES.PENDING_APPROVAL) return { ok: false, reason: 'Nothing is waiting for approval.' };
  if (!actor) return { ok: false, reason: 'You must be signed in.' };
  if (c.proposal?.proposedBy === actor) return { ok: false, reason: 'You proposed this action, so a second person must approve it.' };
  return { ok: true };
}

export function approve(c, { actor, now = new Date().toISOString() }) {
  const check = canApprove(c, actor);
  if (!check.ok) throw new ApprovalError(check.reason, c?.proposal?.proposedBy === actor ? 'SAME_PERSON' : 'BAD_STATE');
  const ttrMs = new Date(now).getTime() - new Date(c.failureReceivedAt).getTime();
  return {
    ...c,
    state: STATES.APPROVED,
    decision: { decision: 'APPROVED', by: actor, at: now },
    timeToResolutionMs: ttrMs,
    audit: audit(c, { at: now, actor, event: 'APPROVED', detail: `Approved: ${c.proposal.action}` }),
  };
}

export function reject(c, { actor, reason = '', now = new Date().toISOString() }) {
  const check = canApprove(c, actor);
  if (!check.ok) throw new ApprovalError(check.reason, c?.proposal?.proposedBy === actor ? 'SAME_PERSON' : 'BAD_STATE');
  return {
    ...c,
    state: STATES.REJECTED,
    decision: { decision: 'REJECTED', by: actor, at: now, reason },
    audit: audit(c, { at: now, actor, event: 'REJECTED', detail: reason || 'Rejected' }),
  };
}

export function elapsedMs(c, now = new Date().toISOString()) {
  if (!c?.failureReceivedAt) return null;
  if (c.timeToResolutionMs != null) return c.timeToResolutionMs;
  return new Date(now).getTime() - new Date(c.failureReceivedAt).getTime();
}
