# 0190. Chat corrections are aimed, current and prepared

Status: accepted. Refines [ADR 0189](0189-revise-from-chat.md).

## Context

The first walk-through of ADR 0189 found four rough edges. The chooser offered drafts the server would refuse because
their knowledge had changed. Plain preferences ("I'd rather it went to existing customers") were sent as ordinary
messages. A morning round could only be corrected as a whole. A revision took Prepare, Review, then the
acknowledgment and Authorize before it ran.

## Decision

- The company snapshot lists `staleDraftIds`: drafts awaiting review whose knowledge is no longer current, by the
  same check a revision uses. Chat does not offer them for revision.
- Preferences about the draft count as corrections: "I'd rather…", "It should…", "Not a demo, an intro call",
  "Shorter…". A question stays a question unless it asks for a change ("Can you shorten it?").
- Each job in a round has "Change this". It starts the message with "For job N, “title”: " and aims the correction
  at that round. A role reaches this through an optional `onRevise` card callback; the core knows nothing about rounds.
- A correction sent from the employee chat or the task chat also prepares the revision's run with the default limit
  and the source's model, as the Prepare button would. Preparing sends and spends nothing. The owner still reviews the
  sealed context, ticks the acknowledgment and authorizes the run, as before. "Refine draft" on the draft card does
  not prepare: a prepared task cannot take a draft the owner writes themselves, and that card offers that choice.

## Consequences

Approval and execution rules are unchanged; only the non-consequential Prepare step is automatic. If preparing fails,
the revision stays blocked with its Prepare button, as before.
