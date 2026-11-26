# 0193. Standing permissions for bounded, repeated work

Status: Superseded by [ADR 0194](0194-one-approval-runs-a-sealed-plan.md) before it was accepted. Date: 2026-11-26. Depends on [ADR 0192](0192-employees-watch-connected-sources.md). Changes how
the rule "anything consequential needs explicit owner approval" is met. It does not remove that rule.

## Context

With watching (ADR 0192), an employee can notice ten scheduling requests a week and draft ten replies. Approving each
one is safe but tiring, and it is the gap between "a tool that drafts" and "an employee". Owners delegate repeated,
low-risk work to people all the time, inside rules they set once.

Every consequential action today needs a fresh owner approval bound to the exact version and digest of what will
happen. That stays the default.

## Decision

- **A standing permission is an approval given in advance.** The owner grants one employee one declared action class
  within written bounds. The grant is the explicit owner approval for each action that fits it. Granting uses the
  same review, acknowledgment and authorization step as any consequential approval.
- **Bounds are concrete and checked by code, not by the model:**
  - the action class, from a short list the role declares as delegable and the integration marks as supported;
  - who it may reach (for example, only replying in the existing thread to its sender, never a new recipient);
  - content limits (length, a template or required parts, no attachments, no links outside the company's domains);
  - a daily count and a zero or capped spend;
  - hours when it may act;
  - an expiry of at most 30 days, renewable. Like other grants, it is versioned and fingerprinted.
- **Never delegable:** spending beyond the allowance, publishing publicly, contacting someone new, deleting,
  pushing or merging code, changing connections or permissions, and anything the integration cannot do in a single
  attempt with a clear outcome.
- **Anything outside the bounds falls back to asking.** An action that misses any bound becomes an ordinary proposal.
  So does any action from an observation marked hostile or uncertain.
- **One attempt, then a receipt.** Every action taken under a standing permission is one attempt with a receipt that
  names the grant version. An uncertain outcome is never replayed. It stops the permission and asks the owner.
- **The owner stays informed.** A daily "done under your rules" summary lists each action with its receipt. Revoking
  is one tap and takes effect before the next action. Three refusals or uncertain outcomes in a day pause the
  permission.
- **First class.** The first delegable class is a reply in an existing thread proposing meeting times from the owner's
  calendar. It needs a mail integration that can send in a thread in a single attempt, and a calendar read.
- **Layers.** Core stores grants, checks the generic bounds (count, spend, hours, expiry) and keeps receipts. The role
  declares classes and checks class-specific bounds. The integration does the action and reports one outcome.

## Consequences

- AGENTS.md and the product rules must say that a standing permission counts as explicit owner approval for actions
  inside its bounds. This ADR does not take effect until the owner accepts that change.
- This is the first time HireZero acts without a per-action click. It is built after ADR 0192 has run on fictional
  data, and with only one action class at first.
- Each new action class needs its own review of bounds and failure modes, recorded in the role's notes.
- Checks use fictional mailboxes and calendars, including hostile messages and out-of-bounds requests that must fall
  back to asking.
