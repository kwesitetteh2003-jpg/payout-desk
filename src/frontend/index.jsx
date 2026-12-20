import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box, Stack, Inline, Heading, Text, Strong, Lozenge, Button, ButtonGroup,
  SectionMessage, DynamicTable, TextArea, Spinner, Label, Badge, xcss,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import { formatAmount, formatDuration } from '../lib/format.js';

const card = xcss({ padding: 'space.150', borderRadius: 'border.radius', backgroundColor: 'elevation.surface.sunken' });

const stateLozenge = (s) => {
  const map = { NEW: 'default', TRIAGED: 'inprogress', PENDING_APPROVAL: 'moved', APPROVED: 'success', REJECTED: 'removed' };
  return <Lozenge appearance={map[s] || 'default'}>{(s || 'NEW').replace('_', ' ')}</Lozenge>;
};
const riskLozenge = (r) => <Lozenge appearance={r === 'HIGH' ? 'removed' : r === 'MEDIUM' ? 'moved' : 'success'}>{`Risk ${r}`}</Lozenge>;

function Timer({ view }) {
  const [now, setNow] = useState(Date.now());
  const c = view.case;
  const done = c?.timeToResolutionMs != null;
  useEffect(() => {
    if (done) return undefined;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [done]);
  if (!c?.failureReceivedAt) return null;
  const ms = done ? c.timeToResolutionMs : now - new Date(c.failureReceivedAt).getTime();
  return (
    <Inline space="space.100" alignBlock="center">
      <Text><Strong>{done ? 'Failure to approved action:' : 'Open for:'}</Strong></Text>
      <Badge appearance={done ? 'added' : 'primary'}>{formatDuration(ms)}</Badge>
    </Inline>
  );
}

function App() {
  const [view, setView] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const call = async (name, payload) => {
    setBusy(true); setError(null);
    const res = await invoke(name, payload);
    setBusy(false);
    if (res?.ok) setView(res.data); else setError(res?.error || 'Something went wrong');
  };

  useEffect(() => { call('getView'); }, []);

  if (!view) return error ? <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage> : <Spinner label="Loading" />;

  if (!view.hasPayout) {
    return (
      <Stack space="space.150">
        <Text>No payout record is linked to this ticket. Tickets created by the payout webhook get one automatically.</Text>
        <Button onClick={() => call('loadDemo')} isDisabled={busy}>Load simulated demo payout</Button>
        {error && <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage>}
      </Stack>
    );
  }

  const { payout, case: c } = view;
  const t = c?.triage;
  const state = c?.state || 'NEW';

  return (
    <Stack space="space.200">
      {payout.simulated && <SectionMessage appearance="information"><Text>Simulated test data. No real money or person involved.</Text></SectionMessage>}
      <Inline space="space.100" alignBlock="center" spread="space-between">
        <Inline space="space.100">{stateLozenge(state)}{t && riskLozenge(t.suggestion.riskLevel)}</Inline>
        <Timer view={view} />
      </Inline>

      <Box xcss={card}>
        <Stack space="space.050">
          <Heading size="small">Payout record</Heading>
          <Text><Strong>{formatAmount(payout.amountMinor, payout.currency)}</Strong>{` via ${payout.rail === 'MOBILE_MONEY' ? 'Mobile money' : payout.rail} · ${payout.provider} (${payout.providerMode})`}</Text>
          <Text>{`Beneficiary: ${payout.beneficiaryName || 'n/a'} ${payout.accountMasked || ''}`}</Text>
          <Text>{`Reference: ${payout.reference || payout.id} · Attempts: ${payout.attempts || 1}`}</Text>
          <Text>{`Provider reason: "${payout.reason || 'n/a'}"`}</Text>
        </Stack>
      </Box>

      {!t && <Button appearance="primary" onClick={() => call('runTriage')} isDisabled={busy}>Run triage</Button>}

      {t && (
        <Stack space="space.150">
          <Box xcss={card}>
            <Stack space="space.050">
              <Heading size="small">Suggested next step</Heading>
              <Text><Strong>{t.suggestion.label}</Strong>{` (confidence ${t.confidence})`}</Text>
              {t.suggestion.reasons.map((r, i) => <Text key={`r${i}`}>{`• ${r}`}</Text>)}
              {t.suggestion.risks.map((r, i) => <Text key={`k${i}`}>{`⚠ ${r}`}</Text>)}
              <Text>{`Runbook ${t.runbook.id}: ${t.runbook.title}`}</Text>
              {t.runbook.steps.map((s, i) => <Text key={`s${i}`}>{`${i + 1}. ${s}`}</Text>)}
            </Stack>
          </Box>

          <Heading size="small">Similar resolved cases</Heading>
          {t.similar.length ? (
            <DynamicTable
              head={{ cells: [{ key: 'k', content: 'Case' }, { key: 'a', content: 'Fix' }, { key: 'o', content: 'Outcome' }, { key: 'm', content: 'Time' }] }}
              rows={t.similar.map((s) => ({ key: s.id, cells: [
                { key: 'k', content: s.issueKey || s.id },
                { key: 'a', content: s.resolutionAction },
                { key: 'o', content: s.outcome },
                { key: 'm', content: `${s.minutesToResolve} min` },
              ] }))}
            />
          ) : <Text>No similar resolved cases yet.</Text>}

          {t.beneficiaryMessage && (
            <Stack space="space.050">
              <Label labelFor="msg">Draft message to beneficiary (not sent)</Label>
              <TextArea id="msg" isReadOnly value={t.beneficiaryMessage} />
            </Stack>
          )}

          <Heading size="small">Two-person approval</Heading>
          {(state === 'TRIAGED' || state === 'REJECTED') && (
            <ButtonGroup>
              <Button appearance="primary" onClick={() => call('requestApproval')} isDisabled={busy}>Request approval</Button>
              <Button onClick={() => call('runTriage')} isDisabled={busy}>Re-run triage</Button>
            </ButtonGroup>
          )}
          {state === 'PENDING_APPROVAL' && (
            view.canApprove?.ok ? (
              <ButtonGroup>
                <Button appearance="primary" onClick={() => call('approve')} isDisabled={busy}>Approve</Button>
                <Button appearance="danger" onClick={() => call('reject', { reason: 'Rejected in panel' })} isDisabled={busy}>Reject</Button>
              </ButtonGroup>
            ) : <SectionMessage appearance="warning"><Text>{view.canApprove?.reason || 'Waiting for a second person.'}</Text></SectionMessage>
          )}
          {state === 'APPROVED' && <SectionMessage appearance="success"><Text>Approved. Carry out the step in your payment provider. Payout Desk does not move money.</Text></SectionMessage>}
        </Stack>
      )}

      {busy && <Spinner label="Working" />}
      {error && <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage>}

      <Heading size="small">Audit trail</Heading>
      {(c?.audit || []).slice().reverse().map((a, i) => (
        <Text key={`a${i}`}>{`${new Date(a.at).toISOString().replace('T', ' ').slice(0, 19)} UTC · ${a.event} · ${a.actor === 'system' ? 'system' : a.actor.slice(0, 8)} · ${a.detail}`}</Text>
      ))}
    </Stack>
  );
}

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
