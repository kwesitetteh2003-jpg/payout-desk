// Teamwork Graph: push each failed payout into the graph as an atlassian:document
// linked to its Jira ticket, so Rovo and other graph consumers can find it.
// UNVERIFIED on a live site yet. Best effort: failures are logged, never fatal.
import { kvs } from '@forge/kvs';
import { graph } from '@forge/teamwork-graph';
import { formatAmount } from './lib/format.js';

const CONNECTION_KEY = 'graph-connection';

export async function onConnectionChange(request) {
  if (request.action === 'DELETED') {
    await kvs.deleteSecret(CONNECTION_KEY);
  } else {
    await kvs.setSecret(CONNECTION_KEY, { connectionId: request.connectionId, name: request.name });
  }
  return { success: true };
}

export async function validateConnection() {
  // No outside credentials: the data comes from webhooks this app already receives.
  return { success: true };
}

export function toGraphDocument(payout, issueKey, siteUrl = '') {
  const now = new Date().toISOString();
  return {
    schemaVersion: '1.0',
    id: payout.id,
    updateSequenceNumber: Date.now(),
    displayName: `Failed payout ${payout.reference || payout.id} (${payout.failureCode})`,
    description: `${formatAmount(payout.amountMinor, payout.currency)} via ${payout.rail}. Reason: ${payout.reason || 'n/a'}`,
    url: siteUrl ? `${siteUrl}/browse/${issueKey}` : `https://example.invalid/browse/${issueKey}`,
    createdAt: payout.failureReceivedAt || now,
    lastUpdatedAt: now,
    permissions: [{ accessControls: [{ principals: [{ type: 'EVERYONE' }] }] }],
    associations: { set: [{ associationType: 'issueIdOrKeys', values: [issueKey] }] },
    'atlassian:document': {
      type: { category: 'document', mimeType: 'text/plain' },
      content: {
        mimeType: 'text/plain',
        text: [
          `Payout ${payout.id}`, `Failure code: ${payout.failureCode}`, `Rail: ${payout.rail}`,
          `Amount: ${formatAmount(payout.amountMinor, payout.currency)}`, `Reason: ${payout.reason || 'n/a'}`,
          payout.simulated ? 'Simulated test data.' : '',
        ].join('\n'),
      },
    },
  };
}

export async function pushPayoutToGraph(payout, issueKey) {
  try {
    const conn = await kvs.getSecret(CONNECTION_KEY);
    if (!conn?.connectionId) return { pushed: false, reason: 'no Teamwork Graph connection configured' };
    const res = await graph.setObjects({ objects: [toGraphDocument(payout, issueKey)], connectionId: conn.connectionId });
    return { pushed: Boolean(res?.success), reason: res?.error };
  } catch (e) {
    console.warn('Teamwork Graph push failed', e?.message);
    return { pushed: false, reason: e?.message };
  }
}
