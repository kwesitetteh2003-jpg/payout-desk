// Draft text only. Nothing here is sent automatically; a human copies or approves it.
import { formatAmount } from './format.js';

export function draftBeneficiaryMessage(payout, runbook, suggestion) {
  const name = payout.beneficiaryName ? payout.beneficiaryName.split(' ')[0] : 'there';
  const amt = formatAmount(payout.amountMinor, payout.currency);
  const ref = payout.reference || payout.id;
  const opening = `Hello ${name}, this is ${payout.senderName || 'our payouts team'} about your payment of ${amt} (ref ${ref}).`;
  switch (runbook.beneficiaryTone) {
    case 'request-details':
      return `${opening} We could not complete it because the receiving account details did not match our records. Please reply with the number and the full name registered on it, so we can send it again. We will never ask for your PIN.`;
    case 'apologise-delay':
      return `${opening} It was delayed on our side. We are fixing it and will resend it in the next payout run. Sorry for the wait, you do not need to do anything.`;
    case 'offer-options':
      return `${opening} It went above a limit on your receiving account. We can send it in two parts or to a bank account. Please reply with which you prefer.`;
    case 'none':
      return '';
    case 'reassure':
    default:
      return `${opening} It did not go through the first time. Our team is checking it and will update you within one working day. You do not need to do anything now, and we will never ask for your PIN.`;
  }
}

export function draftInternalNote(payout, runbook, suggestion, similar = []) {
  const lines = [
    `Payout ${payout.id} failed: ${runbook.title} (${payout.failureCode}).`,
    `Provider reason: "${payout.reason || 'n/a'}".`,
    `Suggested next step: ${suggestion.label}.`,
    ...suggestion.reasons.map((r) => `- ${r}`),
  ];
  if (similar.length) lines.push(`Similar resolved cases: ${similar.map((s) => s.issueKey || s.id).join(', ')}.`);
  if (suggestion.risks.length) lines.push(`Risks: ${suggestion.risks.join(' ')}`);
  lines.push('Requires second-person approval. Payout Desk does not move money.');
  return lines.join('\n');
}
