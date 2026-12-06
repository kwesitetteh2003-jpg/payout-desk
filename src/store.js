// Forge storage (KVS) access. Keys:
//   payout:<issueKey>        normalised payout record
//   case:<issueKey>          approval state + audit trail
//   history:<issueKey>       resolved case summary (written on approval)
//   issueByPayout:<payoutId> idempotency: one ticket per failed payout
import { kvs, WhereConditions } from '@forge/kvs';
import { HISTORY } from './fixtures/history.js';

export const getPayout = (issueKey) => kvs.get(`payout:${issueKey}`);
export const setPayout = (issueKey, p) => kvs.set(`payout:${issueKey}`, p);
export const getCase = (issueKey) => kvs.get(`case:${issueKey}`);
export const setCase = (issueKey, c) => kvs.set(`case:${issueKey}`, c);
export const getIssueForPayout = (payoutId) => kvs.get(`issueByPayout:${payoutId}`);
export const linkPayoutToIssue = (payoutId, issueKey) => kvs.set(`issueByPayout:${payoutId}`, issueKey);
export const addHistory = (issueKey, h) => kvs.set(`history:${issueKey}`, h);

export async function getHistory() {
  const live = [];
  let cursor;
  for (let page = 0; page < 5; page += 1) {
    let q = kvs.query().where('key', WhereConditions.beginsWith('history:')).limit(50);
    if (cursor) q = q.cursor(cursor);
    const res = await q.getMany();
    live.push(...res.results.map((r) => r.value));
    cursor = res.nextCursor;
    if (!cursor) break;
  }
  return [...live, ...HISTORY];
}
