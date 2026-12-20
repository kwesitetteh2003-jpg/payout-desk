// Sample webhook bodies shaped like Paystack and Flutterwave test-mode events.
// SIMULATED: names, numbers and references are made up.
// Shapes follow the providers' public docs; failure-reason fields are not fully
// documented, so the parser checks several fields (see src/lib/webhooks.js).

export function paystackFailedTransfer({ reason = 'Could not resolve account name: wallet number not found', attempts = 1, amount = 75000, event = 'transfer.failed', id } = {}) {
  const n = id || `${Date.now()}`;
  return {
    event,
    data: {
      amount,
      currency: 'GHS',
      domain: 'test',
      failures: reason,
      id: Number(n.slice(-8)) || 1,
      reason: 'December payroll (simulated)',
      reference: `sim-payroll-${n}`,
      source: 'balance',
      status: event === 'transfer.reversed' ? 'reversed' : 'failed',
      transfer_code: `TRF_sim${n}`,
      recipient: {
        currency: 'GHS',
        domain: 'test',
        name: 'Ama Mensah (simulated)',
        recipient_code: 'RCP_sim0042',
        type: 'mobile_money',
        details: { account_number: '0241234567', account_name: null, bank_code: 'NETWORK_A', bank_name: 'Mobile money network A' },
        metadata: null,
      },
      metadata: { simulated: true, attempts, use_case: 'PAYROLL', batch_id: 'SIM-BATCH-DEC-01', sender_name: 'Demo Payroll Co (simulated)' },
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
  };
}

export function flutterwaveFailedTransfer({ message = 'DISBURSE FAILED: Insufficient balance in wallet', amount = 750 } = {}) {
  return {
    event: 'transfer.completed',
    'event.type': 'Transfer',
    data: {
      id: 99001,
      account_number: '0241234567',
      bank_name: 'Mobile money network A',
      bank_code: 'NETWORK_A',
      full_name: 'Kofi Boateng (simulated)',
      created_at: new Date().toISOString(),
      currency: 'GHS',
      amount,
      fee: 0,
      status: 'FAILED',
      reference: `sim-flw-${Date.now()}`,
      meta: { simulated: true, use_case: 'SELLER_PAYOUT' },
      narration: 'Seller payout (simulated)',
      complete_message: message,
    },
  };
}
