# 0189. Revise a proposal from chat

Status: accepted. Refines the chat path in [ADR 0188](0188-employee-workspace-and-work-queue.md).

## Context

ADR 0188 sends a correction through the versioned revision command, but from the employee chat the owner first had to
pick the proposal in a list of task IDs. An owner who types "Make it ten existing customers and call it an intro call"
expects the employee to know which proposal they mean, and to see what changed.

## Decision

- A message whose wording reads as an instruction to change something ("make", "change", "call it", "instead of", …)
  is a revision when the employee has a proposal waiting for review. Wording alone decides this; no model call is made.
- The target is the proposal open beside the chat, or the only proposal waiting. The composer names it before Send,
  with "Send as a message instead". When more than one proposal fits, the owner chooses one; the app never guesses.
- Send uses the existing `artifact.revise` command. The original draft is kept, the revision is a separate task, and it
  runs only after its own authorization, as before.
- A revised draft shows its changes line by line against the original. Approval names the revised draft and binds
  to its own version and digest, as every artifact approval does.

## Consequences

No new server command, permission or execution path. Ordinary questions and requests still go to the conversation.
Wording that slips past the phrase check goes to the conversation as a message, never into a draft.
