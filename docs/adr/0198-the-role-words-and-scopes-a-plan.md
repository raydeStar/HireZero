# 0198. The role words and scopes a plan

Status: Accepted 2026-11-27 by the owner, with the review fixes it records. Amends
[ADR 0194](0194-one-approval-runs-a-sealed-plan.md). Must hold before
[ADR 0195](0195-from-a-github-issue-to-a-pull-request.md) proposes plans from untrusted issue text.

## Context

The first build of ADR 0194 took the plan card's wording from the proposal: the yes button ("Yes, fix it"), each
end state's label and its warning ("you will not see the change before it is merged"). It took the scope as one
sentence. Under ADR 0195 a model writes proposals after reading issue text that anyone can write. A proposal could
then label the approve button "Decline", leave out the merge warning, or describe a scope no code can check.

ADR 0194 says code checks every constraint before each external call. A sentence cannot be checked.

A review of the build also found gaps in the same area: a spend limit of zero was not enforced, a paused company
kept running steps, untrusted runner text could turn a known outcome into an unknown one, and a step that turned
uncertain after the owner pressed Stop left no "check what happened".

## Decision

- **The role words the choice.** A role declares its plan end states: the id, the label, the last step kind it runs,
  what the owner should know before choosing it, and the yes button's words (for the Developer, "Yes, open the pull
  request" and "Yes, fix and merge"). A proposal only names which declared end states it offers. Core copies the
  role's words into the plan, and they are part of the digest the owner approves.
- **Scope is structured.** A plan names a target (a repository), areas inside it (relative path prefixes) and a size
  limit in the role's unit, at most the role's maximum. The role adds rules it always enforces, in the owner's words.
  The role validates the scope and step order when the plan is proposed; for the Developer, no workflow files or Git
  internals, and one new branch that is the only one pushed.
- **Steps have typed inputs.** A step kind declares its input fields (a branch name, a commit message, a pull request
  title and base). A proposal gives exactly those fields; they are bounded and part of the digest.
- **Core checks what each step changed.** A runner reports the areas a step changed and the change's size so far.
  Anything outside the scope, or over the size limit, stops the plan before the next step and says why. This is a
  backstop: the role's runner still checks scope before each external call.
- **Zero spend means no spend.** A spend limit of 0 allows no spend; any other limit may be reached but not passed.
- **A pause holds the next step.** While a company's new work is paused, no step is handed out, and a step that was
  not sent because of the pause is released without a receipt and starts when work resumes. Nothing was sent, so
  this is not a replay.
- **Runner text is cleaned, not refused.** Summaries, digests and areas from outside systems are cleaned and
  clipped. Links must be http(s), or they are dropped. A hostile or empty summary cannot change an outcome.
- **Uncertain always asks for a check.** A step that comes back uncertain after the owner pressed Stop still puts the
  plan in "outcome unknown", so it waits under Needs you until the owner marks it checked.
- **The worker never stops the host.** A fault in one company's round is logged and that round is skipped. Each
  company is fenced the first time the worker sees it, including hosted companies opened after the host started.

## Consequences

- A proposal can no longer change what the owner's yes says or what its warnings say. Only a reviewed change to the
  role can.
- Adding a role that proposes plans means declaring step kinds with their inputs, end states with their words, a
  scope, and a validator. The catalog refuses a role with step kinds but no end states or scope.
- The runner contract grows: report changed areas and size, check the plan's scope before each external call, and
  stop before a call while the company is paused.
- Plans stored before this change do not decode. Only local demo and test data had any.
