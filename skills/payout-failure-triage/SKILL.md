---
name: payout-failure-triage
description: Triage a failed payout ticket in Jira Service Management. Use when someone asks what happened to a failed or reversed payout, what to do next, or wants a draft message to the person who was not paid.
allowed-tools: get-payout-context find-similar-cases get-runbook draft-resolution
---

# Payout failure triage

1. Call `get-payout-context` with the ticket key (or rely on the open ticket). If `found` is false, say no payout is linked and stop.
2. Call `get-runbook` with `payout.failureCode`. Explain the failure in one sentence using the runbook `meaning`.
3. Call `draft-resolution` for the ticket. It returns the suggested action, its reasons, risks, confidence, similar cases and two drafts.
4. If you need more history, call `find-similar-cases`.

How to read the results:
- `suggestedAction.riskLevel` HIGH means flag that a senior operator should approve.
- `confidence` LOW means the failure code was UNKNOWN: recommend escalation, not a retry.
- An empty `beneficiaryMessageDraft` means no message should be sent (for example duplicates).

Never claim money moved or that an action is approved. Approval happens only in the Payout Desk panel by a second person.
