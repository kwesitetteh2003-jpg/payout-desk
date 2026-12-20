#!/usr/bin/env node
// Send a SIMULATED failed-payout webhook to your Payout Desk web trigger,
// signed exactly like Paystack does (HMAC SHA512 of the body with your secret key).
//
// Usage:
//   PAYSTACK_SECRET_KEY=sk_test_xxx node scripts/simulate-payout.mjs <webtrigger-url> [scenario]
// Scenarios: invalid (default), timeout, timeout2, float, limit, duplicate, mismatch, reversed, unknown
// Use your Paystack TEST secret key only. Never a live key.
import crypto from 'node:crypto';
import { paystackFailedTransfer } from './payloads.mjs';

const SCENARIOS = {
  invalid: { reason: 'Could not resolve account name: wallet number not found' },
  mismatch: { reason: 'Account name does not match recipient' },
  timeout: { reason: 'Transfer timed out at destination' },
  timeout2: { reason: 'Transfer timed out at destination', attempts: 2 },
  float: { reason: 'Insufficient balance to complete transfer' },
  limit: { reason: 'Transaction limit exceeded for receiver', amount: 650000 },
  duplicate: { reason: 'Duplicate transfer reference' },
  reversed: { reason: '', event: 'transfer.reversed' },
  unknown: { reason: 'Processor error 99' },
};

const [url, scenario = 'invalid'] = process.argv.slice(2);
const secret = process.env.PAYSTACK_SECRET_KEY;
if (!url || !secret) {
  console.error('Usage: PAYSTACK_SECRET_KEY=sk_test_xxx node scripts/simulate-payout.mjs <webtrigger-url> [scenario]');
  process.exit(1);
}
if (secret.startsWith('sk_live')) {
  console.error('Refusing to run with a live key. Use your test secret key.');
  process.exit(1);
}
const body = JSON.stringify(paystackFailedTransfer(SCENARIOS[scenario] || SCENARIOS.invalid));
const signature = crypto.createHmac('sha512', secret).update(body).digest('hex');
const started = Date.now();
const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-paystack-signature': signature }, body });
console.log(`${res.status} ${await res.text()} (${Date.now() - started} ms, scenario ${scenario})`);
