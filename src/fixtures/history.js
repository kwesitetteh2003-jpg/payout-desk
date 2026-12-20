// SIMULATED DATA. Not real payouts, people, or providers.
// 24 resolved past cases used as "history" so similar-case matching works on a
// fresh site. Rails are generic (Mobile money / Bank). No real brands.

const SPEC = [
  // [code, rail, amountMinor, useCase, resolutionAction, outcome, minutesToResolve]
  ['TIMEOUT', 'MOBILE_MONEY', 50000, 'GIG_PAY', 'VERIFY_THEN_RETRY_ONCE', 'Retried once, paid', 42],
  ['TIMEOUT', 'MOBILE_MONEY', 120000, 'PAYROLL', 'VERIFY_THEN_RETRY_ONCE', 'Auto-reversed, retried, paid', 95],
  ['TIMEOUT', 'MOBILE_MONEY', 30000, 'SELLER_PAYOUT', 'ESCALATE_TO_PROVIDER', 'Second retry failed, provider fixed routing', 610],
  ['TIMEOUT', 'BANK', 450000, 'PAYROLL', 'VERIFY_THEN_RETRY_ONCE', 'Landed late, no retry needed', 1440],
  ['INSUFFICIENT_FLOAT', 'MOBILE_MONEY', 80000, 'GIG_PAY', 'TOP_UP_THEN_RETRY', 'Treasury topped up, paid next batch', 180],
  ['INSUFFICIENT_FLOAT', 'BANK', 900000, 'PAYROLL', 'TOP_UP_THEN_RETRY', 'Topped up, paid same day', 240],
  ['INSUFFICIENT_FLOAT', 'MOBILE_MONEY', 25000, 'SELLER_PAYOUT', 'TOP_UP_THEN_RETRY', 'Paid next batch', 300],
  ['INVALID_ACCOUNT', 'MOBILE_MONEY', 60000, 'GIG_PAY', 'CONFIRM_DETAILS_THEN_REISSUE', 'One digit wrong, corrected and re-issued', 75],
  ['INVALID_ACCOUNT', 'MOBILE_MONEY', 150000, 'SELLER_PAYOUT', 'CONFIRM_DETAILS_THEN_REISSUE', 'Seller changed number, re-issued', 1320],
  ['INVALID_ACCOUNT', 'BANK', 200000, 'PAYROLL', 'CONFIRM_DETAILS_THEN_REISSUE', 'Closed account, new account added', 2880],
  ['NAME_MISMATCH', 'MOBILE_MONEY', 70000, 'GIG_PAY', 'CONFIRM_DETAILS_THEN_REISSUE', 'Nickname on wallet, KYC matched, re-issued', 130],
  ['NAME_MISMATCH', 'MOBILE_MONEY', 300000, 'PAYROLL', 'CONFIRM_DETAILS_THEN_REISSUE', 'Wrong recipient avoided, number corrected', 260],
  ['NAME_MISMATCH', 'BANK', 520000, 'SELLER_PAYOUT', 'ESCALATE', 'Escalated to compliance, KYC refreshed', 4300],
  ['LIMIT_EXCEEDED', 'MOBILE_MONEY', 650000, 'SELLER_PAYOUT', 'SPLIT_OR_REROUTE', 'Rerouted to bank account', 600],
  ['LIMIT_EXCEEDED', 'MOBILE_MONEY', 480000, 'PAYROLL', 'SPLIT_OR_REROUTE', 'Split into two payouts', 90],
  ['LIMIT_EXCEEDED', 'MOBILE_MONEY', 510000, 'GIG_PAY', 'SPLIT_OR_REROUTE', 'Split into two payouts', 65],
  ['DUPLICATE', 'MOBILE_MONEY', 40000, 'GIG_PAY', 'CHECK_ORIGINAL_NO_RETRY', 'Original had succeeded, closed', 20],
  ['DUPLICATE', 'BANK', 250000, 'PAYROLL', 'CHECK_ORIGINAL_NO_RETRY', 'Original succeeded, double pay avoided', 35],
  ['PROVIDER_UNAVAILABLE', 'MOBILE_MONEY', 55000, 'GIG_PAY', 'HOLD_THEN_BATCH_RETRY', 'Batch retried after outage', 210],
  ['PROVIDER_UNAVAILABLE', 'BANK', 330000, 'PAYROLL', 'HOLD_THEN_BATCH_RETRY', 'Batch retried next morning', 900],
  ['REVERSED', 'MOBILE_MONEY', 90000, 'SELLER_PAYOUT', 'INVESTIGATE_REVERSAL', 'Reversed for name mismatch, corrected', 400],
  ['REVERSED', 'BANK', 175000, 'PAYROLL', 'INVESTIGATE_REVERSAL', 'Reversed by receiving bank, re-issued', 1500],
  ['UNKNOWN', 'MOBILE_MONEY', 45000, 'GIG_PAY', 'ESCALATE', 'Provider returned code 99, escalated', 720],
  ['TIMEOUT', 'MOBILE_MONEY', 65000, 'GIG_PAY', 'VERIFY_THEN_RETRY_ONCE', 'Retried once, paid', 55],
];

const BASE = Date.UTC(2026, 9, 1, 9, 0, 0); // 1 Oct 2026, simulated

export const HISTORY = SPEC.map(([failureCode, rail, amountMinor, useCase, resolutionAction, outcome, minutesToResolve], i) => {
  const n = String(i + 1).padStart(3, '0');
  return {
    id: `SIM-PO-${n}`,
    issueKey: `SIM-${100 + i}`,
    failureCode,
    rail,
    currency: 'GHS',
    amountMinor,
    useCase,
    resolutionAction,
    outcome,
    minutesToResolve,
    resolvedAt: new Date(BASE + i * 36 * 3600 * 1000).toISOString(),
    simulated: true,
  };
});

// A sample failed payout for the "Load demo payout" button and tests.
export const DEMO_PAYOUT = {
  id: 'SIM-TRF-DEMO-001',
  provider: 'simulated',
  providerMode: 'test',
  event: 'transfer.failed',
  reference: 'sim-payroll-2026-12-0042',
  amountMinor: 75000,
  currency: 'GHS',
  rail: 'MOBILE_MONEY',
  beneficiaryName: 'Ama Mensah (simulated)',
  beneficiaryRef: 'SIM-RCP-0042',
  accountMasked: '••••4821',
  reason: 'Could not resolve account name: wallet number not found',
  attempts: 1,
  useCase: 'PAYROLL',
  batchId: 'SIM-BATCH-DEC-01',
  senderName: 'Demo Payroll Co (simulated)',
  simulated: true,
};
