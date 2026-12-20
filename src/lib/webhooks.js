// Parse and verify payout-failure webhooks from payment providers.
// Paystack (primary) and Flutterwave (fallback), both in test mode for the demo.
// Pure functions except for node:crypto, so they can be unit tested.
import crypto from 'node:crypto';
import { classifyFailure } from './classify.js';

export function header(headers = {}, name) {
  // Forge web triggers give lower-cased header names with array values.
  const key = Object.keys(headers).find((k) => k.toLowerCase() === name.toLowerCase());
  if (!key) return undefined;
  const v = headers[key];
  return Array.isArray(v) ? v[0] : v;
}

function safeEqual(a, b) {
  const ab = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

// Paystack signs the raw body with HMAC SHA512 using your secret key
// and sends it in the x-paystack-signature header.
export function paystackSignature(rawBody, secret) {
  return crypto.createHmac('sha512', secret).update(rawBody, 'utf8').digest('hex');
}

export function verifyPaystack(rawBody, headers, secret) {
  if (!secret) return { ok: false, reason: 'PAYSTACK_SECRET_KEY is not set' };
  const sig = header(headers, 'x-paystack-signature');
  if (!sig) return { ok: false, reason: 'missing x-paystack-signature' };
  return safeEqual(sig, paystackSignature(rawBody, secret)) ? { ok: true } : { ok: false, reason: 'bad signature' };
}

// Flutterwave sends the secret hash you configured in the verif-hash header.
export function verifyFlutterwave(headers, secretHash) {
  if (!secretHash) return { ok: false, reason: 'FLW_SECRET_HASH is not set' };
  const sig = header(headers, 'verif-hash');
  if (!sig) return { ok: false, reason: 'missing verif-hash' };
  return safeEqual(sig, secretHash) ? { ok: true } : { ok: false, reason: 'bad verif-hash' };
}

export function detectProvider(headers) {
  if (header(headers, 'x-paystack-signature')) return 'paystack';
  if (header(headers, 'verif-hash')) return 'flutterwave';
  return null;
}

export function maskAccount(acct) {
  if (!acct) return null;
  const s = String(acct);
  return s.length <= 4 ? `••${s}` : `••••${s.slice(-4)}`;
}

function railFromPaystackType(type) {
  switch (type) {
    case 'mobile_money': return 'MOBILE_MONEY';
    case 'ghipss': case 'nuban': case 'basa': case 'authorization': return 'BANK';
    default: return type ? String(type).toUpperCase() : 'UNKNOWN';
  }
}

function failureText(d) {
  // Paystack's "reason" field is the sender's narration, not the failure cause.
  // The failure cause shape is not fully documented, so check several fields.
  const f = d.failures;
  if (typeof f === 'string' && f) return f;
  if (Array.isArray(f) && f.length) return f.map((x) => (typeof x === 'string' ? x : x?.message || x?.reason || JSON.stringify(x))).join('; ');
  if (f && typeof f === 'object') return f.message || f.reason || JSON.stringify(f);
  return d.gateway_response || d.message || d.complete_message || d.reason || '';
}

const FAILURE_EVENTS = new Set(['transfer.failed', 'transfer.reversed']);

export function parsePaystack(body, receivedAt = new Date().toISOString()) {
  const event = body?.event;
  if (!FAILURE_EVENTS.has(event)) return { ignored: true, reason: `event ${event} is not a payout failure` };
  const d = body.data || {};
  const meta = d.metadata || d.recipient?.metadata || {};
  const reason = failureText(d);
  return {
    ignored: false,
    payout: {
      id: d.transfer_code || d.reference || String(d.id),
      provider: 'paystack',
      providerMode: d.domain === 'live' ? 'live' : 'test',
      event,
      reference: d.reference || null,
      amountMinor: Number(d.amount) || 0,
      currency: d.currency || 'GHS',
      rail: railFromPaystackType(d.recipient?.type),
      beneficiaryName: d.recipient?.name || d.recipient?.details?.account_name || null,
      beneficiaryRef: d.recipient?.recipient_code || null,
      accountMasked: maskAccount(d.recipient?.details?.account_number),
      reason,
      failureCode: classifyFailure({ reason, event }),
      attempts: Number(meta.attempts) || 1,
      useCase: meta.use_case || meta.useCase || 'PAYOUT',
      batchId: meta.batch_id || meta.batchId || null,
      senderName: meta.sender_name || null,
      providerCreatedAt: d.created_at || d.createdAt || null,
      failureReceivedAt: receivedAt,
      simulated: Boolean(meta.simulated),
    },
  };
}

export function parseFlutterwave(body, receivedAt = new Date().toISOString()) {
  const d = body?.data || {};
  const isTransfer = body?.event === 'transfer.completed' || body?.['event.type'] === 'Transfer';
  if (!isTransfer || String(d.status).toUpperCase() !== 'FAILED') {
    return { ignored: true, reason: 'not a failed transfer' };
  }
  const meta = (Array.isArray(d.meta) ? d.meta[0] : d.meta) || {};
  const reason = d.complete_message || '';
  return {
    ignored: false,
    payout: {
      id: d.reference || String(d.id),
      provider: 'flutterwave',
      providerMode: 'test',
      event: 'transfer.failed',
      reference: d.reference || null,
      amountMinor: Math.round((Number(d.amount) || 0) * 100),
      currency: d.currency || 'GHS',
      rail: /mobile|momo|mpesa/i.test(`${d.bank_name} ${d.bank_code}`) ? 'MOBILE_MONEY' : 'BANK',
      beneficiaryName: d.full_name || d.fullname || null,
      beneficiaryRef: null,
      accountMasked: maskAccount(d.account_number),
      reason,
      failureCode: classifyFailure({ reason, event: 'transfer.failed' }),
      attempts: Number(meta.attempts) || 1,
      useCase: meta.use_case || 'PAYOUT',
      batchId: meta.batch_id || null,
      senderName: meta.sender_name || null,
      providerCreatedAt: d.created_at || null,
      failureReceivedAt: receivedAt,
      simulated: Boolean(meta.simulated),
    },
  };
}

/**
 * Verify and parse a raw webhook request.
 * @returns {{status:number, result?:object, error?:string}}
 */
export function handleWebhook({ rawBody, headers, env, receivedAt }) {
  const provider = detectProvider(headers);
  if (!provider) return { status: 401, error: 'unsigned request' };
  let body;
  try { body = JSON.parse(rawBody); } catch { return { status: 400, error: 'invalid JSON' }; }
  if (provider === 'paystack') {
    const v = verifyPaystack(rawBody, headers, env.PAYSTACK_SECRET_KEY);
    if (!v.ok) return { status: 401, error: v.reason };
    return { status: 200, result: parsePaystack(body, receivedAt) };
  }
  const v = verifyFlutterwave(headers, env.FLW_SECRET_HASH);
  if (!v.ok) return { status: 401, error: v.reason };
  return { status: 200, result: parseFlutterwave(body, receivedAt) };
}
