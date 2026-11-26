# 0191. OpenClaw returns as a messaging channel, not a backend

Status: Proposed. Revisits the OpenClaw part of [ADR 0019](0019-retiring-the-legacy-profiles.md).

## Context

ADR 0019 removed the OpenClaw gateway and its runtime pin along with the legacy profiles, so that one runtime
remained. The removal came from that cleanup, not from a judgment about OpenClaw itself. `HireZero.Integrations.OpenClaw`
still holds `ScopedCompanyText`, a loopback chat-completions adapter. It is qualified only against fixtures, and the
Host does not use it.

The owner asked whether OpenClaw should come back as HireZero's backend, so that many companies can be served without
a VM per user. The options were:

- **A shared text backend.** One gateway serves every company's one-turn text jobs. It scales, but HireZero already
  calls model APIs directly for these jobs, so the gateway would add a hop, a second runtime to pin and qualify, and
  little else.
- **A full agent per company.** OpenClaw's tool loop, skills, memory and browser would run for each company. This is
  where OpenClaw is strongest, but its gateway is built for a single trusted operator. Keeping companies apart means a
  gateway (container or VM) per company, which is the per-user footprint the owner wants to avoid. An agent with tools
  would also act outside HireZero's approval, budget and ledger gates.
- **A messaging channel.** One shared gateway with tools off carries messages between the owner and their employees
  over the apps OpenClaw already connects to (Telegram, WhatsApp, Slack and others). HireZero has no such channel
  today; its only outbound integration is SMTP notifications.

Jobs that need tools are already covered: the pinned Codex runtime, and the sandbox and browser runtimes, each run per
job inside the approval flow.

## Decision

- OpenClaw does not return as a model backend or an agent runtime. Model calls stay direct (ModelApis, OpenRouter,
  Vultr), and tool-using jobs stay on the existing per-job runtimes.
- OpenClaw may return as a **messaging channel integration** in `HireZero.Integrations.OpenClaw`:
  - one shared gateway per HireZero host, with agent tools, skills, memory and browser turned off;
  - outbound: owner-facing messages the company already produces (the morning round, a draft waiting for review);
  - inbound: the owner's reply becomes an ordinary company chat message, so an approval goes through the same
    commands, version and digest binding as in the web app;
  - each channel is linked to one company by an owner-confirmed pairing, and a message from an unpaired sender is
    dropped;
  - like SMTP, delivery is one attempt, and an uncertain send is never replayed automatically.
- Roles know nothing about the channel. It delivers core company messages, as the notifications integration does.
- The gateway comes back as a pinned runtime (`runtime/`) with a lockfile, and is upgraded only by reviewed changes to
  that pin.
- `ScopedCompanyText` stays unwired. It is deleted if it is still unused when the channel ships.

## Consequences

- HireZero gets the one OpenClaw capability it lacks, and the per-host footprint stays one shared process.
- A second pinned runtime is back, with its upgrade and qualification cost. That cost is limited to the channel, and
  the core still runs without it.
- The approval rules are unchanged: a channel message is no more authoritative than the same text typed in the web app.
- Before implementation: confirm OpenClaw's current support for running with tools off and for routing messages per
  sender, then pick the first channel and qualify it against a fictional company.
