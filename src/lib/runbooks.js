// Payout Desk runbooks. One per failure code.
// These ship with the app so triage works with no Confluence space. A team can
// point each code at its own Confluence page with the RUNBOOK_BASE_URL env var.
// Every action here writes only drafts and comments. Nothing moves money.

export const FAILURE_CODES = Object.freeze({
  TIMEOUT: 'TIMEOUT',
  INSUFFICIENT_FLOAT: 'INSUFFICIENT_FLOAT',
  INVALID_ACCOUNT: 'INVALID_ACCOUNT',
  NAME_MISMATCH: 'NAME_MISMATCH',
  LIMIT_EXCEEDED: 'LIMIT_EXCEEDED',
  DUPLICATE: 'DUPLICATE',
  PROVIDER_UNAVAILABLE: 'PROVIDER_UNAVAILABLE',
  REVERSED: 'REVERSED',
  UNKNOWN: 'UNKNOWN',
});

export const RUNBOOKS = Object.freeze({
  TIMEOUT: {
    id: 'RB-01',
    title: 'Payout timed out at the receiving network',
    meaning: 'The receiving network did not confirm in time. Funds may still land or be auto-reversed.',
    steps: [
      'Check the provider status for the reference before doing anything else.',
      'If the status is still pending, wait for the auto-reversal window (usually 30 min to 24 h).',
      'If the status is failed and the balance was reversed, schedule one retry.',
      'If a retry already failed, stop and escalate to the provider. Do not retry again.',
    ],
    defaultAction: 'VERIFY_THEN_RETRY_ONCE',
    beneficiaryTone: 'reassure',
  },
  INSUFFICIENT_FLOAT: {
    id: 'RB-02',
    title: 'Sender balance (float) too low',
    meaning: 'Our payout balance at the provider was too low when the transfer was sent.',
    steps: [
      'Confirm the balance shortfall with treasury.',
      'Ask treasury to top up the payout balance.',
      'Once topped up, queue the payout for retry in the next batch.',
    ],
    defaultAction: 'TOP_UP_THEN_RETRY',
    beneficiaryTone: 'apologise-delay',
  },
  INVALID_ACCOUNT: {
    id: 'RB-03',
    title: 'Wallet or account number not found',
    meaning: 'The number or account does not exist on the receiving rail.',
    steps: [
      'Do not retry with the same details.',
      'Contact the beneficiary through a verified channel to confirm the number.',
      'Update the beneficiary record, then re-initiate as a new payout.',
    ],
    defaultAction: 'CONFIRM_DETAILS_THEN_REISSUE',
    beneficiaryTone: 'request-details',
  },
  NAME_MISMATCH: {
    id: 'RB-04',
    title: 'Account name does not match the beneficiary on file',
    meaning: 'The name registered on the wallet or account differs from our record. Possible typo or wrong recipient.',
    steps: [
      'Do not retry. A wrong recipient is the main risk here.',
      'Compare the resolved name with KYC documents on file.',
      'Ask the beneficiary to confirm the registered name, then re-issue.',
    ],
    defaultAction: 'CONFIRM_DETAILS_THEN_REISSUE',
    beneficiaryTone: 'request-details',
  },
  LIMIT_EXCEEDED: {
    id: 'RB-05',
    title: 'Receiver or transaction limit exceeded',
    meaning: 'The amount breaks a wallet balance, daily, or per-transaction limit on the receiving side.',
    steps: [
      'Check whether the limit is per transaction or daily.',
      'Offer to split the payout or send to a bank account instead.',
      'Re-issue only after the beneficiary agrees.',
    ],
    defaultAction: 'SPLIT_OR_REROUTE',
    beneficiaryTone: 'offer-options',
  },
  DUPLICATE: {
    id: 'RB-06',
    title: 'Duplicate payout reference',
    meaning: 'The provider rejected a reference that was already used. The first payout may have succeeded.',
    steps: [
      'Do not retry. Look up the original payout with the same reference.',
      'If the original succeeded, close this exception as resolved (no action).',
      'If the original failed, re-issue under a new reference.',
    ],
    defaultAction: 'CHECK_ORIGINAL_NO_RETRY',
    beneficiaryTone: 'none',
  },
  PROVIDER_UNAVAILABLE: {
    id: 'RB-07',
    title: 'Provider or network outage',
    meaning: 'The payment provider or receiving network was unavailable.',
    steps: [
      'Check the provider status page.',
      'Hold all payouts on the affected rail until the outage is cleared.',
      'Retry in a single batch after recovery.',
    ],
    defaultAction: 'HOLD_THEN_BATCH_RETRY',
    beneficiaryTone: 'reassure',
  },
  REVERSED: {
    id: 'RB-08',
    title: 'Payout reversed after sending',
    meaning: 'The transfer was sent but later reversed back to our balance.',
    steps: [
      'Confirm the reversal credited our balance.',
      'Find the reversal reason from the provider.',
      'Follow the runbook for that reason before any re-issue.',
    ],
    defaultAction: 'INVESTIGATE_REVERSAL',
    beneficiaryTone: 'reassure',
  },
  UNKNOWN: {
    id: 'RB-99',
    title: 'Unclassified failure',
    meaning: 'The failure reason did not match a known pattern.',
    steps: [
      'Read the raw provider reason on the payout record.',
      'Ask the provider for the failure code.',
      'Escalate to a senior operator. Do not retry blind.',
    ],
    defaultAction: 'ESCALATE',
    beneficiaryTone: 'reassure',
  },
});

export const ACTION_LABELS = Object.freeze({
  VERIFY_THEN_RETRY_ONCE: 'Verify status with the provider, then retry once',
  TOP_UP_THEN_RETRY: 'Top up payout balance, then retry in next batch',
  CONFIRM_DETAILS_THEN_REISSUE: 'Confirm details with the beneficiary, then re-issue',
  SPLIT_OR_REROUTE: 'Split the payout or reroute to a bank account',
  CHECK_ORIGINAL_NO_RETRY: 'Check the original payout. Do not retry',
  HOLD_THEN_BATCH_RETRY: 'Hold the rail, then batch-retry after recovery',
  INVESTIGATE_REVERSAL: 'Investigate the reversal reason before re-issue',
  ESCALATE_TO_PROVIDER: 'Stop retrying and escalate to the provider',
  ESCALATE: 'Escalate to a senior operator',
});

export function getRunbook(code, baseUrl) {
  const rb = RUNBOOKS[code] || RUNBOOKS.UNKNOWN;
  const resolvedCode = RUNBOOKS[code] ? code : FAILURE_CODES.UNKNOWN;
  const url = baseUrl ? `${baseUrl.replace(/\/$/, '')}/${rb.id}` : null;
  return { code: resolvedCode, ...rb, url };
}
