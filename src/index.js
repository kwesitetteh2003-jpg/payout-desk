import Resolver from '@forge/resolver';
import { handleWebhook } from './lib/webhooks.js';
import * as store from './store.js';
import { createPayoutIssue } from './jira.js';
import { newCase } from './lib/approval.js';
import { pushPayoutToGraph } from './graph.js';
import * as svc from './service.js';

export { onConnectionChange, validateConnection } from './graph.js';

// ---------- Web trigger: payment provider webhook -> JSM ticket ----------
export async function payoutWebhook(request) {
  const receivedAt = new Date().toISOString();
  const rawBody = typeof request.body === 'string' ? request.body : JSON.stringify(request.body || {});
  const res = handleWebhook({ rawBody, headers: request.headers || {}, env: process.env, receivedAt });
  if (res.status === 401) { console.warn('Webhook rejected:', res.error); return { outputKey: 'unauthorized' }; }
  if (res.status === 400) return { outputKey: 'bad-request' };
  if (res.result.ignored) return { outputKey: 'ignored' };

  const payout = res.result.payout;
  try {
    const existing = await store.getIssueForPayout(payout.id);
    if (existing) return { outputKey: 'duplicate' };
    const issueKey = await createPayoutIssue(payout, {
      projectKey: process.env.PD_PROJECT_KEY,
      issueType: process.env.PD_ISSUE_TYPE,
    });
    await store.linkPayoutToIssue(payout.id, issueKey);
    await store.setPayout(issueKey, payout);
    await store.setCase(issueKey, newCase({ payoutId: payout.id, failureReceivedAt: receivedAt, now: receivedAt }));
    await pushPayoutToGraph(payout, issueKey);
    console.log(`Payout ${payout.id} -> ${issueKey}`);
    return { outputKey: 'accepted' };
  } catch (e) {
    console.error('Webhook processing failed', e?.message);
    return { outputKey: 'error' };
  }
}

// ---------- Issue panel resolver ----------
const resolver = new Resolver();
const issueKeyOf = (req) => req.context?.extension?.issue?.key;
const actorOf = (req) => req.context?.accountId;
const wrap = (fn) => async (req) => {
  try { return { ok: true, data: await fn(req) }; } catch (e) { return { ok: false, error: e.message }; }
};

resolver.define('getView', wrap((req) => svc.getView(issueKeyOf(req), actorOf(req))));
resolver.define('loadDemo', wrap(async (req) => { await svc.attachDemoPayout(issueKeyOf(req)); return svc.getView(issueKeyOf(req), actorOf(req)); }));
resolver.define('runTriage', wrap(async (req) => { await svc.runTriage(issueKeyOf(req), actorOf(req), 'panel'); return svc.getView(issueKeyOf(req), actorOf(req)); }));
resolver.define('requestApproval', wrap(async (req) => { await svc.requestApproval(issueKeyOf(req), actorOf(req), req.payload || {}); return svc.getView(issueKeyOf(req), actorOf(req)); }));
resolver.define('approve', wrap(async (req) => { await svc.decide(issueKeyOf(req), actorOf(req), 'APPROVED'); return svc.getView(issueKeyOf(req), actorOf(req)); }));
resolver.define('reject', wrap(async (req) => { await svc.decide(issueKeyOf(req), actorOf(req), 'REJECTED', req.payload?.reason); return svc.getView(issueKeyOf(req), actorOf(req)); }));

export const panelResolver = resolver.getDefinitions();

// ---------- Rovo actions and MCP tools ----------
// Never trust the issue key from the model alone: prefer the deterministic context.
const ISSUE_RE = /^[A-Z][A-Z0-9_]+-\d+$/;
function issueKeyFromAction(payload) {
  const ctxKey = payload?.context?.jira?.issueKey;
  if (typeof ctxKey === 'string' && ISSUE_RE.test(ctxKey)) return ctxKey;
  const k = String(payload?.issueKey || '').trim().toUpperCase();
  if (ISSUE_RE.test(k)) return k;
  throw new Error('Give me a ticket key like PAY-12, or open the ticket first.');
}
const actorFromAction = (payload, context) => context?.principal?.accountId || context?.accountId || payload?.context?.accountId;

export async function getPayoutContextAction(payload) {
  const issueKey = issueKeyFromAction(payload);
  const { payout, case: c } = await svc.loadContext(issueKey);
  if (!payout) return { issueKey, found: false, message: 'No payout record is linked to this ticket.' };
  return { issueKey, found: true, payout, state: c?.state, proposal: c?.proposal || null, audit: (c?.audit || []).slice(-10) };
}

export async function findSimilarCasesAction(payload) {
  const issueKey = issueKeyFromAction(payload);
  return { issueKey, similar: await svc.similarCases(issueKey) };
}

export async function getRunbookAction(payload) {
  return svc.runbookFor(payload?.failureCode);
}

export async function draftResolutionAction(payload, context) {
  const issueKey = issueKeyFromAction(payload);
  const t = await svc.runTriage(issueKey, actorFromAction(payload, context) || 'rovo-agent', 'rovo');
  return {
    issueKey,
    failureCode: t.failureCode,
    runbook: { id: t.runbook.id, title: t.runbook.title, steps: t.runbook.steps, url: t.runbook.url },
    suggestedAction: t.suggestion,
    confidence: t.confidence,
    similar: t.similar,
    beneficiaryMessageDraft: t.beneficiaryMessage,
    internalNoteDraft: t.internalNote,
    note: 'Drafts only. Nothing was sent and no money moved.',
  };
}

export async function requestApprovalAction(payload, context) {
  const issueKey = issueKeyFromAction(payload);
  const actor = actorFromAction(payload, context);
  if (!actor) throw new Error('I could not identify you, so I cannot request approval.');
  const c = await svc.requestApproval(issueKey, actor, { note: payload?.note });
  return { issueKey, state: c.state, proposal: c.proposal, message: 'Approval requested. A different person must approve it in the Payout Desk panel.' };
}
