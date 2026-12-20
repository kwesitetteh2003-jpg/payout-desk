import api, { route } from '@forge/api';
import { formatAmount } from './lib/format.js';

const adfText = (paragraphs) => ({
  type: 'doc',
  version: 1,
  content: paragraphs.map((t) => ({ type: 'paragraph', content: t ? [{ type: 'text', text: t }] : [] })),
});

async function pickIssueType(projectKey, wanted) {
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/createmeta/${projectKey}/issuetypes`);
  if (!res.ok) throw new Error(`Cannot read issue types for ${projectKey}: ${res.status}`);
  const data = await res.json();
  const types = (data.issueTypes || data.values || []).filter((t) => !t.subtask);
  const match = types.find((t) => t.name.toLowerCase() === String(wanted || '').toLowerCase());
  const chosen = match || types[0];
  if (!chosen) throw new Error(`No usable issue type in ${projectKey}`);
  return chosen.id;
}

export async function createPayoutIssue(payout, { projectKey, issueType }) {
  const issuetypeId = await pickIssueType(projectKey, issueType);
  const summary = `Failed payout ${formatAmount(payout.amountMinor, payout.currency)} · ${payout.failureCode} · ${payout.reference || payout.id}`;
  const body = {
    fields: {
      project: { key: projectKey },
      issuetype: { id: issuetypeId },
      summary: summary.slice(0, 250),
      labels: ['payout-desk', `pd-${payout.failureCode.toLowerCase()}`, ...(payout.simulated ? ['simulated'] : [])],
      description: adfText([
        payout.simulated ? 'SIMULATED TEST DATA. No real money or person involved.' : `Provider mode: ${payout.providerMode}.`,
        `Payout: ${payout.id} (ref ${payout.reference || 'n/a'})`,
        `Amount: ${formatAmount(payout.amountMinor, payout.currency)} via ${payout.rail}`,
        `Beneficiary: ${payout.beneficiaryName || 'n/a'} ${payout.accountMasked || ''}`,
        `Provider reason: ${payout.reason || 'n/a'}`,
        `Received: ${payout.failureReceivedAt}`,
        '',
        'Open the Payout Desk panel on this ticket to triage. Payout Desk never moves money.',
      ]),
    },
  };
  const res = await api.asApp().requestJira(route`/rest/api/3/issue`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Create issue failed: ${res.status} ${await res.text()}`);
  const data = await res.json();
  return data.key;
}

// Internal comment (agents only in JSM). Used for the audit trail.
export async function addInternalComment(issueKey, lines) {
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      body: adfText(lines),
      properties: [{ key: 'sd.public.comment', value: { internal: true } }],
    }),
  });
  if (!res.ok) console.warn(`Comment on ${issueKey} failed: ${res.status}`);
  return res.ok;
}
