// Shared operations used by the panel resolver, Rovo actions and MCP tools.
import * as store from './store.js';
import { addInternalComment } from './jira.js';
import { triage } from './lib/triage.js';
import { getRunbook } from './lib/runbooks.js';
import { newCase, recordTriage, proposeAction, approve, reject, canApprove, elapsedMs, STATES } from './lib/approval.js';
import { formatDuration } from './lib/format.js';
import { DEMO_PAYOUT } from './fixtures/history.js';

const runbookBaseUrl = () => process.env.RUNBOOK_BASE_URL || '';

export async function loadContext(issueKey) {
  const [payout, c] = await Promise.all([store.getPayout(issueKey), store.getCase(issueKey)]);
  return { payout, case: c };
}

export async function getView(issueKey, actor) {
  const { payout, case: c } = await loadContext(issueKey);
  if (!payout) return { issueKey, hasPayout: false };
  return {
    issueKey,
    hasPayout: true,
    payout,
    case: c,
    canApprove: canApprove(c, actor),
    isProposer: c?.proposal?.proposedBy === actor,
    elapsedMs: elapsedMs(c),
    serverNow: new Date().toISOString(),
  };
}

// Attach a clearly labelled simulated payout to an existing ticket (for judges).
export async function attachDemoPayout(issueKey) {
  const existing = await store.getPayout(issueKey);
  if (existing) return existing;
  const now = new Date().toISOString();
  const payout = { ...DEMO_PAYOUT, id: `${DEMO_PAYOUT.id}-${issueKey}`, failureCode: 'INVALID_ACCOUNT', failureReceivedAt: now };
  await store.setPayout(issueKey, payout);
  await store.setCase(issueKey, newCase({ payoutId: payout.id, failureReceivedAt: now, now }));
  return payout;
}

export async function runTriage(issueKey, actor, via = 'panel') {
  const { payout, case: c } = await loadContext(issueKey);
  if (!payout) throw new Error(`No payout record on ${issueKey}.`);
  // While pending or approved, the triage is frozen: return what the approver saw.
  if (c?.triage && [STATES.PENDING_APPROVAL, STATES.APPROVED].includes(c.state)) return c.triage;
  const history = await store.getHistory();
  const result = triage(payout, history, { runbookBaseUrl: runbookBaseUrl() });
  const updated = recordTriage(c || newCase({ payoutId: payout.id, failureReceivedAt: payout.failureReceivedAt }), {
    actor, triage: result, via,
  });
  await store.setCase(issueKey, updated);
  return result;
}

export async function getTriage(issueKey) {
  const { payout, case: c } = await loadContext(issueKey);
  if (!payout) return null;
  if (c?.triage) return c.triage;
  return triage(payout, await store.getHistory(), { runbookBaseUrl: runbookBaseUrl() });
}

export async function similarCases(issueKey) {
  const t = await getTriage(issueKey);
  return t ? t.similar : [];
}

export function runbookFor(code) {
  return getRunbook(String(code || '').toUpperCase(), runbookBaseUrl());
}

export async function requestApproval(issueKey, actor, { action, note } = {}) {
  const { case: c } = await loadContext(issueKey);
  if (!c?.triage) throw new Error('Run triage first.');
  const chosen = action || c.triage.suggestion.action;
  const updated = proposeAction(c, { actor, action: chosen, note });
  await store.setCase(issueKey, updated);
  await addInternalComment(issueKey, [
    `Payout Desk: approval requested for "${c.triage.suggestion.label}".`,
    'A second person must approve. Payout Desk does not move money.',
  ]);
  return updated;
}

export async function decide(issueKey, actor, decision, reason) {
  const { payout, case: c } = await loadContext(issueKey);
  const updated = decision === 'APPROVED' ? approve(c, { actor }) : reject(c, { actor, reason });
  await store.setCase(issueKey, updated);
  if (updated.state === STATES.APPROVED) {
    await store.addHistory(issueKey, {
      id: payout.id,
      issueKey,
      failureCode: c.triage.failureCode,
      rail: payout.rail,
      currency: payout.currency,
      amountMinor: payout.amountMinor,
      useCase: payout.useCase,
      beneficiaryRef: payout.beneficiaryRef,
      resolutionAction: c.proposal.action,
      outcome: 'Approved in Payout Desk',
      minutesToResolve: Math.round(updated.timeToResolutionMs / 60000),
      resolvedAt: updated.decision.at,
      simulated: Boolean(payout.simulated),
    });
  }
  await addInternalComment(issueKey, [
    `Payout Desk: ${decision.toLowerCase()} "${c.proposal.action}".`,
    updated.state === STATES.APPROVED ? `Time from failure to approved action: ${formatDuration(updated.timeToResolutionMs)}.` : `Reason: ${reason || 'n/a'}`,
    'Execute the approved step in your payment provider dashboard. Payout Desk does not move money.',
  ]);
  return updated;
}
