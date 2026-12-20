# Payout Desk

**When a payout fails, someone is waiting for their money.** Payout Desk is an Atlassian Forge app for Jira Service Management. It turns every failed payout into a ticket with the context already gathered. That context is the payout record, the matching runbook, similar cases your team already resolved, a suggested next safe step, and a drafted message to the person who wasn't paid. A **second person must approve** before anything happens.

**Payout Desk never moves money.** It only reads records and writes drafts and comments. Your team carries out the approved step in its payment provider.

Built for **Atlassian Codegeist 2026** (category: Apps for Specialized Industries / finance; bonus prizes: Best Agents, Best app with Atlassian MCP, Best Teamwork Graph integration).

## Who it's for

Any operations or finance team that sends money out in bulk:

- **Payroll**: salaries that bounce.
- **Marketplace seller payouts**: sellers who don't get paid on time.
- **Gig-worker pay**: riders and freelancers paid daily.

The demo story is mobile-money payroll in Ghana (Sub-Saharan Africa moved about $1.4 trillion over mobile money in 2025, per GSMA's State of the Industry Report 2026). The engine works for any rail, mobile money or bank.

> All demo data in this repo is **simulated** and labelled as such. There are no real people, numbers or providers, and no third-party logos.

## How it works

1. **A payout fails.** Your payment provider (Paystack test mode, or Flutterwave as a fallback) sends a webhook to Payout Desk's Forge web trigger. The signature is verified, the account number is masked, and a JSM ticket opens automatically.
2. **Triage.** Click **Run triage** in the Payout Desk panel, or ask the **Payout Resolver** Rovo agent. The same deterministic engine:
   - classifies the failure (timeout, low balance, invalid account, name mismatch, limit, duplicate, outage, reversal),
   - picks the runbook,
   - ranks similar resolved cases,
   - suggests the next safe step with reasons and risks,
   - drafts the beneficiary message and an internal note.
3. **Request approval.** The person who requests approval **can never approve it**. This rule is enforced on the server and covered by unit tests.
4. **Approve or reject.** A second person decides. Every step goes into an audit trail (Forge storage plus internal JSM comments).
5. **Time to resolution.** The panel shows a live timer, then the measured time from *failure received* to *approved action*. Approved cases join the history, so the next similar failure is handled faster.

## Architecture

```mermaid
flowchart LR
  P[Payment provider<br/>Paystack test mode / Flutterwave] -- signed webhook --> WT[Forge web trigger<br/>payout-webhook]
  WT -- verify HMAC, parse, mask --> S[(Forge KVS<br/>payout, case, history)]
  WT -- create ticket --> J[Jira Service Management]
  WT -. best effort .-> TG[Teamwork Graph<br/>graph:connector]
  J --> PANEL[Issue panel UI Kit<br/>Run triage / Request approval / Approve]
  PANEL -- resolver --> ENG[Triage engine<br/>classify, runbook, similar cases, drafts]
  AG[Rovo agent: Payout Resolver<br/>+ rovo:skill] -- actions --> ENG
  MCP[rovo:mcp server<br/>3 read-only tools] --> ENG
  ENG <--> S
  PANEL -- four-eyes rule --> APR[Approval state machine]
  APR --> S
  APR -- internal comment --> J
```

| Piece | Forge module | File |
| --- | --- | --- |
| Webhook intake | `webtrigger` (static responses, `urlFormat: v2`) | `src/index.js` → `payoutWebhook` |
| Signature check and parsing | none (pure JS) | `src/lib/webhooks.js` |
| Triage engine | none (pure JS, shared by every path) | `src/lib/triage.js`, `classify.js`, `runbooks.js`, `messages.js` |
| Two-person approval | none (pure JS state machine) | `src/lib/approval.js` |
| Issue panel | `jira:issuePanel` (UI Kit, `render: native`) | `src/frontend/index.jsx` |
| Rovo agent | `rovo:agent` + `rovo:skill` + 5 `action`s | `manifest.yml`, `resources/agent/prompt.txt`, `skills/payout-failure-triage/SKILL.md` |
| MCP server | `rovo:mcp` (get-payout-context, find-similar-cases, get-runbook) | `manifest.yml` |
| Teamwork Graph | `graph:connector` (`atlassian:document` objects linked to the ticket) | `src/graph.js` |
| Storage | Forge KVS (`@forge/kvs`) | `src/store.js` |

## What's verified and what isn't (honest status)

| Area | Status |
| --- | --- |
| Triage engine, approval rule, webhook signature and parsing | ✅ 38 unit tests passing (`npm test`) |
| Manifest | ✅ Passes the Forge CLI 16.0.0 manifest schema and client-side linters, run offline. `forge lint` itself needs `forge login`, so run it yourself. |
| Webhook → ticket → triage → approval flow | ✅ Smoke-tested with mocked Forge APIs. ⚠️ Not yet run on a live Atlassian site. |
| Rovo agent, actions, skill | ⚠️ Not yet deployed. Needs a site with Rovo (use `forge site provision`). |
| `rovo:mcp` | ⚠️ Not yet deployed. External MCP clients also need an admin to enable "Expose tools via external MCP endpoint". |
| `app.rovo` metadata | ⚠️ Atlassian says it's required for `rovo:mcp`/`rovo:skill` apps from 5 Jan 2027, but Forge CLI 16.0.0 still rejects the key. It's commented out in `manifest.yml`: uncomment it once `forge lint` accepts it. |
| Teamwork Graph connector | ⚠️ Not verified live. It pushes only after an admin creates a connection. If it fails, the app works the same and it logs a warning. |
| Paystack payload shape | ⚠️ Paystack's `reason` field is the sender's narration, not the failure cause. Paystack doesn't fully document where the failure text lives, so the parser checks `failures`, `gateway_response`, `message` and `complete_message`, then falls back to `reason`. Check this against a real test-mode event. |
| Paystack test mode producing a real failed transfer | ⚠️ Unverified. Test-mode transfers may always succeed. `scripts/simulate-payout.mjs` sends a correctly signed `transfer.failed` event, so the full path (including signature check) still runs. |

## Setup (step by step)

You need Node.js 22 or newer and a free Atlassian account.

### 1. Install the Forge CLI and log in

```bash
npm install -g @forge/cli@latest
forge login
```

`forge login` asks for your email and an **API token**. Create one at https://id.atlassian.com/manage-profile/security/api-tokens.

### 2. Get a free developer site with JSM and Rovo

```bash
forge site provision
```

This gives you a free 90-day demo site with Jira, JSM, Confluence and Rovo. In JSM, create a service project (any template) and note its **project key** (for example `PAY`).

### 3. Register the app (gives it your own app id)

```bash
git clone https://github.com/kwesitetteh2003-jpg/payout-desk.git
cd payout-desk
npm install
forge register        # replaces the placeholder app id in manifest.yml
forge lint
```

### 4. Set environment variables (secrets never go in the code)

```bash
forge variables set PD_PROJECT_KEY PAY
forge variables set PD_ISSUE_TYPE "Task"          # optional: any issue type name in that project
echo "sk_test_xxx" | forge variables set --encrypt --read-secret-value PAYSTACK_SECRET_KEY
# Optional Flutterwave fallback:
# echo "your-secret-hash" | forge variables set --encrypt --read-secret-value FLW_SECRET_HASH
# Optional: link runbook ids to your Confluence pages
# forge variables set RUNBOOK_BASE_URL https://yoursite.atlassian.net/wiki/spaces/OPS/pages
```

Use your Paystack **test** secret key only (Paystack Dashboard → Settings → API Keys & Webhooks, test mode).

### 5. Deploy and install

```bash
forge deploy
forge install --product jira --demo-site
```

### 6. Get the webhook URL

```bash
forge webtrigger create     # pick the install, then "payout-webhook"
```

Copy the URL it prints.

### 7. Send a failed payout

**Option A: simulator (works every time).** It signs the request exactly like Paystack does:

```bash
PAYSTACK_SECRET_KEY=sk_test_xxx node scripts/simulate-payout.mjs <webtrigger-url> invalid
# other scenarios: timeout, timeout2, float, limit, duplicate, mismatch, reversed, unknown
```

**Option B: Paystack test mode.** Paste the web trigger URL into Paystack Dashboard → Settings → API Keys & Webhooks → **Test Webhook URL**. Any `transfer.failed` or `transfer.reversed` event opens a ticket.

The response is `{"status":"accepted"}`, and a new ticket appears in your JSM project.

### 8. Demo the flow

1. Open the new ticket and find the **Payout Desk** panel. If it's hidden, use the "Apps" button on the issue view.
2. Click **Run triage**.
3. Click **Request approval**. You'll see "a second person must approve".
4. Log in as a **second user** (invite one to your site) and click **Approve**. The timer freezes and shows time to resolution, and the audit trail and internal comment appear.
5. In **Rovo Chat**, pick **Payout Resolver** and ask: *"What happened to this payout and what should I do?"*

On any ticket without a payout, the panel offers **Load simulated demo payout**, so judges can try it without a webhook.

### 9. Optional: Teamwork Graph and MCP

- **Teamwork Graph:** Atlassian Administration → your site → Connected apps → Payout Desk → add a connection (enter any label). New failed payouts are then pushed to the graph and linked to their ticket.
- **MCP from an outside client:** an admin enables "Expose tools via external MCP endpoint" for the app under Connected apps. The endpoint is `https://mcp.atlassian.com/forge/<app-uuid>` (the UUID part of `app.id`).

### 10. Share an install link for judges

developer.console.atlassian.com → your app → Distribution → **Start sharing your app**. Paste that link into Devpost.

## How this differs from Runbook Rabbit (Codegeist 2024 winner)

Runbook Rabbit showed that a Rovo agent can read runbooks and suggest next steps on JSM incidents, and Payout Desk builds on that same idea. What's different:

- **Vertical data, not just docs.** Payout Desk works on a structured payout record that arrives from a real payment provider webhook, with a verified signature. It doesn't start from free-text tickets.
- **Learns from outcomes.** Similar *resolved* cases are ranked by failure code, rail, amount band and beneficiary, and the outcome that worked can change the suggestion.
- **Four-eyes approval with an audit trail.** The requester can't approve, and this is enforced on the server and unit tested. Money-adjacent work needs this, and generic runbook helpers don't have it.
- **A beneficiary message, not just an internal note.** It drafts the message to the person who wasn't paid, with safety rules (never asks for a PIN).
- **Works without Rovo.** The **Run triage** button uses the same engine, so the app still works on sites without Rovo.
- **Open to other agents.** `rovo:mcp` exposes read-only tools, and failed payouts feed Teamwork Graph.

## Development

```bash
npm install
npm test          # 38 unit tests: triage, classification, approval rule, webhooks
forge lint        # needs forge login
forge tunnel      # live logs while testing on your site
```

## Roadmap (after the MVP)

- Exception board (Jira global page): counts by failure code, oldest open ticket, median time to resolution.
- Scheduled trigger for ageing and SLA warnings.
- Confluence runbook pages read live, instead of the bundled runbooks.
- Beneficiary message in Twi, behind a flag.
- A standalone web version for teams that don't use Jira.

## License

MIT
