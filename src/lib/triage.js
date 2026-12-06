// Deterministic triage engine. Shared by the issue panel ("Run triage" button),
// the Rovo actions and the MCP tools, so every path gives the same answer.
import { getRunbook, ACTION_LABELS, FAILURE_CODES as C } from './runbooks.js';
import { classifyFailure } from './classify.js';
import { draftBeneficiaryMessage, draftInternalNote } from './messages.js';

export const HIGH_VALUE_THRESHOLD_MINOR = 500000; // 5,000.00 in major units

// Score how similar a past resolved case is to the current payout.
export function similarityScore(payout, past) {
  let score = 0;
  const why = [];
  if (past.failureCode === payout.failureCode) { score += 5; why.push('same failure code'); }
  if (past.rail && past.rail === payout.rail) { score += 2; why.push('same rail'); }
  if (past.currency === payout.currency && payout.amountMinor > 0 && past.amountMinor > 0) {
    const ratio = Math.min(past.amountMinor, payout.amountMinor) / Math.max(past.amountMinor, payout.amountMinor);
    if (ratio >= 0.5) { score += 1; why.push('similar amount'); }
  }
  if (past.useCase && past.useCase === payout.useCase) { score += 1; why.push('same payout type'); }
  if (past.beneficiaryRef && past.beneficiaryRef === payout.beneficiaryRef) { score += 3; why.push('same beneficiary'); }
  return { score, why };
}

export function findSimilarCases(payout, history = [], limit = 3) {
  return history
    .filter((h) => h && h.id !== payout.id && h.outcome)
    .map((h) => ({ ...h, ...similarityScore(payout, h) }))
    .filter((h) => h.score >= 5)
    .sort((a, b) => b.score - a.score || String(b.resolvedAt).localeCompare(String(a.resolvedAt)))
    .slice(0, limit);
}

// Pick the next safe action. Starts from the runbook default and adjusts using
// the payout's own facts and what worked in similar cases.
export function suggestAction(payout, runbook, similar) {
  let action = runbook.defaultAction;
  const reasons = [`Runbook ${runbook.id}: ${runbook.title}.`];

  if (payout.failureCode === C.TIMEOUT && (payout.attempts || 1) >= 2) {
    action = 'ESCALATE_TO_PROVIDER';
    reasons.push(`Already attempted ${payout.attempts} times, so the runbook says stop retrying.`);
  }

  // Learn from history: if most similar cases were fixed by one action, say so.
  if (similar.length >= 2) {
    const counts = {};
    for (const s of similar) counts[s.resolutionAction] = (counts[s.resolutionAction] || 0) + 1;
    const [topAction, n] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
    if (n >= 2 && topAction && topAction !== action && ACTION_LABELS[topAction] && action !== 'ESCALATE_TO_PROVIDER') {
      reasons.push(`${n} of ${similar.length} similar past cases were resolved with "${ACTION_LABELS[topAction]}".`);
      action = topAction;
    } else if (n >= 2 && topAction === action) {
      reasons.push(`${n} of ${similar.length} similar past cases were resolved the same way.`);
    }
  }

  const risks = [];
  if (payout.amountMinor >= HIGH_VALUE_THRESHOLD_MINOR) risks.push('High value payout: approver should be a senior operator.');
  if ([C.NAME_MISMATCH, C.INVALID_ACCOUNT].includes(payout.failureCode)) risks.push('Possible wrong recipient: confirm details through a verified channel.');
  if (payout.failureCode === C.DUPLICATE) risks.push('Retrying could pay the beneficiary twice.');
  const riskLevel = risks.length >= 2 ? 'HIGH' : risks.length === 1 ? 'MEDIUM' : 'LOW';

  return { action, label: ACTION_LABELS[action] || action, reasons, risks, riskLevel };
}

export function confidence(failureCode, similar) {
  if (failureCode === C.UNKNOWN) return 'LOW';
  if (similar.length >= 2) return 'HIGH';
  return 'MEDIUM';
}

/**
 * Full triage of one payout. Pure function: no I/O.
 * @param {object} payout normalised payout record
 * @param {object[]} history resolved past cases
 * @param {object} opts { runbookBaseUrl }
 */
export function triage(payout, history = [], opts = {}) {
  const failureCode = payout.failureCode || classifyFailure({ reason: payout.reason, event: payout.event });
  const p = { ...payout, failureCode };
  const runbook = getRunbook(failureCode, opts.runbookBaseUrl);
  const similar = findSimilarCases(p, history);
  const suggestion = suggestAction(p, runbook, similar);
  return {
    payoutId: p.id,
    failureCode,
    runbook,
    similar: similar.map(({ id, issueKey, failureCode: fc, resolutionAction, outcome, minutesToResolve, score, why }) => ({
      id, issueKey, failureCode: fc, resolutionAction, outcome, minutesToResolve, score, why,
    })),
    suggestion,
    confidence: confidence(failureCode, similar),
    beneficiaryMessage: draftBeneficiaryMessage(p, runbook, suggestion),
    internalNote: draftInternalNote(p, runbook, suggestion, similar),
    movesMoney: false,
  };
}
