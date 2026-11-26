# 0196. The runtime is the hands, connectors are the reach, HireZero is the gate

Status: Proposed. Date: 2026-11-26. Extends [ADR 0194](0194-one-approval-runs-a-sealed-plan.md). Changes, for plan
runs only, the no-network rule of [ADR 0065](0065-bounded-sandbox-provider.md) and the rule that coding runs load no
MCP servers.

## Context

HireZero reaches the world through integrations written one at a time: Microsoft 365, Google Analytics, Stripe,
GitHub and so on. Each one wraps its calls in code-checked bounds, approvals and receipts. That is why HireZero is
safe, and why it is narrow. Gmail, Google Calendar, Slack, a CRM or a website builder would each be weeks of work.

Agent runtimes such as Codex, Claude Code and OpenClaw can already reach almost anything, through a shell and
through MCP connectors. HireZero deliberately switches that reach off: coding runs get their own Codex home with no
MCP servers or plugins, and the sandbox has no network and no credentials.

The owner wants the employee to have real power ("connect to anything, do anything") while every action still sits
behind one approval. ADR 0194 provides the one approval. This ADR provides the reach.

## Decision

- **The hands: an agent runtime in a sandbox for one plan.** An approved plan runs in a pinned agent runtime (Codex or
  Claude Code first; OpenClaw only if it is qualified and pinned later) inside a sandbox created for that plan and
  destroyed when it ends. Nothing runs for a customer between plans, so the footprint grows with work, not with
  customers. The sandbox gets a plan-run profile: longer limits from the plan, a working folder, and network to
  the HireZero gate only.
- **The reach: MCP connectors outside the sandbox.** A company enables connectors from a reviewed catalog (Gmail,
  Google Calendar, Slack and others). Connectors run on the host side, not in the sandbox. Credentials are
  company-owned ([ADR 0062](0062-company-owned-private-connections.md)), requested with the narrowest scopes that
  work, and never enter the sandbox or the model's context.
- **The gate: one MCP endpoint that enforces the plan.** Inside the sandbox, the runtime sees a single MCP server, the
  HireZero gate. The gate offers only the connector tools the plan names, adds the company's credentials, makes the
  call and logs it.
  - Every connector tool is classified **read**, **write** or **never** in the catalog's reviewed manifest. A
    connector's own hints are not trusted alone. An unclassified tool counts as write.
  - Read tools run if the plan names the connector.
  - Write tools run only if the plan names that exact tool, and only within its argument bounds (for example, these
    recipients, this calendar, at most five calls).
  - Never tools are not offered at all. Examples: deleting mail, changing sharing or permissions, managing users,
    payments.
  - A call outside the plan is refused and stops the run, as ADR 0194 requires.
- **Exact steps stay exact.** Pushing, merging, publishing and spending money never go through connectors. They
  stay as HireZero step kinds with code-checked bounds and a receipt per call (ADR 0194). The repository is cloned
  into the sandbox by HireZero, and the push happens after the run, through the existing publication path. The
  runtime never holds a write token.
- **Everything is logged.** Each gate call records the plan, the connector, the tool, a digest of the arguments, the
  result size, the time and the outcome. The plan's page shows the call log. Third-party results are untrusted data;
  the plan's bounds limit what that data can lead to.
- **Hand-built integrations remain where exactness or privacy matters:** aggregate-only reads such as the email and CRM
  contracts ([ADR 0035](0035-email-and-crm-read-contracts.md)), billing and analytics, and every exact step above.
  New systems arrive as catalog connectors, not new integration projects.
- **Layers.** Core stores plans, connector grants and call receipts. The gate and the catalog are an integration.
  A role declares which connectors and write tools its plan steps may ask for. Connectors know nothing about roles.

## Consequences

- Adding a system becomes a catalog entry: a connector, its manifest of read, write and never tools, and the scopes it
  needs. It is reviewed once, not built.
- Safety moves from per-integration code to four things: the tool classification, narrow credentials, the
  sandbox, and the gate's enforcement of the plan. A misclassified write tool is the main new risk, which is why an
  unknown tool counts as write and every manifest is reviewed.
- The no-network and no-MCP rules still hold for every run that is not a plan run.
- Starting a sandbox per plan costs time and compute. Both are measured in pilots before pricing.
- OpenClaw becomes an optional runtime behind the same gate, not a separate backend. [ADR 0191](0191-openclaw-as-a-channel-not-a-backend.md)'s
  channel idea is unaffected.
- Checks use fake connectors with fictional data, including hostile results and tools that misreport themselves as
  read-only. No live account is used in routine checks.
