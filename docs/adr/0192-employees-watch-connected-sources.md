# 0192. Employees watch connected sources between rounds

Status: Proposed. Date: 2026-11-26. Builds on [ADR 0175](0175-proposals-with-standing-owner-direction.md) and
[ADR 0059](0059-durable-inbox-and-bounded-notices.md). Revisits the dropped mail polling in
[ADR 0019](0019-retiring-the-legacy-profiles.md).

## Context

HireZero should feel proactive: the employee notices something before the owner does and brings a ready answer. Today
it only reads when asked. Outlook and Teams reads are started by the owner and never move a cursor. The one proactive
moment is the scheduled morning round, and its read plan (ADR 0175) covers site analytics only. ADR 0019 dropped the
legacy rule-based mail polling, so nothing watches the owner's mail, calendar or chats between rounds.

Reading is where the value is and where the risk is lowest. Acting is where the risk is, and the approval rules
already cover acting. This ADR is about reading only.

## Decision

The rule is **read freely within the owner's grant, act only with permission**.

- **A watch grant.** The owner grants an employee a watch over one connected source: issues in chosen GitHub
  repositories ([ADR 0195](0195-from-a-github-issue-to-a-pull-request.md)), the company website and its analytics,
  the Outlook inbox, chosen Teams chats, and later Gmail labels or a Google Calendar. The grant names the scope, a minimum interval (no shorter than
  fifteen minutes), a daily read allowance, how long observations are kept (at most 30 days) and an expiry (at most
  30 days, renewable). Like a shift's authority, it is versioned and fingerprinted. A change needs a new grant.
- **Reading only.** A watch moves its own cursor and stores what it read. It never sends, replies, marks as read,
  moves, labels or deletes anything at the source. It uses only connections the company already owns
  ([ADR 0062](0062-company-owned-private-connections.md)) and never asks for a new one.
- **Observations are untrusted data.** Each item is stored as a bounded, company-scoped observation (sender, time,
  subject and a capped excerpt), marked as third-party text. It is never shared knowledge, and it never becomes an
  instruction to the employee. Expired observations are deleted. Erasure and disconnecting remove them and the cursor.
- **Cheap first, model second.** A deterministic filter, declared by the role, picks candidates (for example, a reply
  from an existing customer, a question about pricing or a meeting request). Only candidates reach a model, and only
  inside the employee's monthly allowance ([ADR 0061](0061-monthly-usage-admission-and-cost-receipts.md)). Reading by
  itself costs no model tokens.
- **Event rounds.** A strong candidate can start an out-of-schedule round, at most three a day per employee. The
  round works like a morning round: proposals with evidence, at most one draft, and nothing sent. Weaker candidates
  wait for the next scheduled round.
- **Telling the owner.** A proposal from an event round raises an inbox alert through ADR 0059. How the alert reaches
  the owner's phone is a separate decision (see the roadmap's proactive track).
- **Layers.** Core knows watch grants, cursors, observations and allowances, but not sources or roles. An integration
  reads its source through a read-only, employee-scoped toolbox, as in ADR 0175. A role declares which sources it can
  watch and its candidate filter.
- **Stopping.** Pausing the employee, revoking or expiring the grant, or disconnecting the source stops the next read.
  A read already in flight is kept but never starts a round.

## Consequences

- The employee can bring work the owner did not ask for, which is the point. All of it arrives as proposals through
  the existing review and approval path.
- Mail and chat content is now stored by HireZero for a bounded time. Privacy notes, erasure and the data export
  must cover observations before any real customer turns this on.
- Prompt injection by email is the main new risk. It is contained because observations are data, model output is
  only a proposal, and nothing is sent without approval. Fixtures must include hostile messages.
- Cost stays bounded by the filter, the daily event-round cap and the monthly allowance. The real cost per customer is
  an open measurement.
- Checks use fictional mailboxes and chats only. No live mailbox is read in routine checks.
