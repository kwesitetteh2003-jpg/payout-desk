import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleWebhook, paystackSignature, parsePaystack, parseFlutterwave, maskAccount } from '../src/lib/webhooks.js';
import { paystackFailedTransfer, flutterwaveFailedTransfer } from '../scripts/payloads.mjs';

const SECRET = 'unit-test-secret-not-a-key';
const env = { PAYSTACK_SECRET_KEY: SECRET, FLW_SECRET_HASH: 'flw-hash-unit' };

test('valid Paystack signature is accepted and parsed', () => {
  const raw = JSON.stringify(paystackFailedTransfer({ reason: 'Could not resolve account name' }));
  const res = handleWebhook({ rawBody: raw, headers: { 'x-paystack-signature': [paystackSignature(raw, SECRET)] }, env, receivedAt: '2026-12-07T10:00:00.000Z' });
  assert.equal(res.status, 200);
  assert.equal(res.result.ignored, false);
  const p = res.result.payout;
  assert.equal(p.provider, 'paystack');
  assert.equal(p.failureCode, 'INVALID_ACCOUNT');
  assert.equal(p.rail, 'MOBILE_MONEY');
  assert.equal(p.currency, 'GHS');
  assert.equal(p.failureReceivedAt, '2026-12-07T10:00:00.000Z');
  assert.ok(!JSON.stringify(p).includes('0241234567'), 'full account number must not be stored');
});

test('tampered body is rejected', () => {
  const raw = JSON.stringify(paystackFailedTransfer({}));
  const sig = paystackSignature(raw, SECRET);
  const res = handleWebhook({ rawBody: raw.replace('75000', '7500000'), headers: { 'x-paystack-signature': sig }, env });
  assert.equal(res.status, 401);
});

test('missing secret rejects instead of accepting', () => {
  const raw = JSON.stringify(paystackFailedTransfer({}));
  const res = handleWebhook({ rawBody: raw, headers: { 'x-paystack-signature': paystackSignature(raw, SECRET) }, env: {} });
  assert.equal(res.status, 401);
});

test('unsigned requests are rejected', () => {
  assert.equal(handleWebhook({ rawBody: '{}', headers: {}, env }).status, 401);
});

test('non-failure Paystack events are ignored', () => {
  const r = parsePaystack({ event: 'transfer.success', data: {} });
  assert.equal(r.ignored, true);
});

test('Flutterwave failed transfer with correct verif-hash is parsed', () => {
  const raw = JSON.stringify(flutterwaveFailedTransfer({}));
  const res = handleWebhook({ rawBody: raw, headers: { 'verif-hash': 'flw-hash-unit' }, env });
  assert.equal(res.status, 200);
  assert.equal(res.result.payout.provider, 'flutterwave');
  assert.equal(res.result.payout.amountMinor, 75000);
  assert.equal(res.result.payout.failureCode, 'INSUFFICIENT_FLOAT');
});

test('Flutterwave wrong hash is rejected; successful transfers ignored', () => {
  const raw = JSON.stringify(flutterwaveFailedTransfer({}));
  assert.equal(handleWebhook({ rawBody: raw, headers: { 'verif-hash': 'nope' }, env }).status, 401);
  assert.equal(parseFlutterwave({ event: 'transfer.completed', data: { status: 'SUCCESSFUL' } }).ignored, true);
});

test('account numbers are masked', () => {
  assert.equal(maskAccount('0241234567'), '••••4567');
  assert.equal(maskAccount(null), null);
});
