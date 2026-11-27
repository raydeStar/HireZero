# 0194. One approval runs a sealed plan

Status: Accepted 2026-11-27 by the owner, amended by [ADR 0198](0198-the-role-words-and-scopes-a-plan.md). Proposed 2026-11-26. Supersedes the proposed [ADR 0193](0193-standing-permissions.md). Builds on
[ADR 0012](0012-company-publication.md), [0013](0013-execution-limits-approved-with-the-grant.md),
[0017](0017-publishing-a-step-from-an-action.md) and [0073](0073-measured-delegation-and-approved-dependencies.md).

## Context

HireZero's promise is an employee that finds work by itself and asks once: "I saw this issue, I scoped it, here is
the problem. Should I fix it?" The owner says yes, and the next message is "Here's your pull request" or "That's
merged."

Every piece of that chain exists, but each piece asks separately. A Developer pull request fix today needs the
evidence approved, the run prepared, its context reviewed and authorized, the diff's publication approved, and the
merge approved as its own step. Each approval binds an exact digest, which is what makes it safe. Together they turn
one decision into four or five clicks.

ADR 0193 tried to cut clicks by approving a whole category of action in advance. That is the wrong shape: the owner
wants to decide each piece of work, once.

## Decision

- **The plan is the approval.** An employee proposes a sealed plan. One owner approval authorizes every step in it,
  in order, with no further owner prompts. A plan states:
  - the problem, the evidence and the intended change, in the employee's words, with sources linked;
  - the steps, from the role's declared step kinds (for the Developer: branch, coding run, tests, commit, push, open
    a pull request, merge);
  - the scope: the repository or system, the paths or areas it may change, and a size limit;
  - the limits: tokens, seconds, effort and spend, as in ADR 0013, across the whole plan;
  - the end state the owner chose on the approval card, for example "open a pull request" or "merge when checks are
    green";
  - an expiry, after which an unstarted plan needs a new approval.
- **The approval binds constraints, not a diff that does not exist yet.** Today a publication binds the exact diff the
  owner reviewed. Under a plan, the owner approves the constraints the diff must meet. Code checks every one before
  each external call: the files changed stay inside the declared paths and the size limit, no new dependency,
  secret-like content, CI or workflow file and no change to repository settings, and the live state of the
  branch or pull request matches what the plan expects. The digest of each call is recorded at the moment it is
  made, as ADR 0012 records it.
- **Merge only when the facts say so.** A plan's merge step runs only when its end state includes merging, head and
  base checks are green, branch protection allows it, the pull request is still the plan's own and unchanged since
  its checks ran, and every scope check passes. If any fails, the plan stops at "pull request ready" and says why.
- **Anything outside the plan stops it.** A step that needs a path, call, tool or limit the plan does not name ends
  the run. The owner gets a report and, where it makes sense, a new plan to approve. Nothing outside a plan is ever
  done "while I was at it".
- **One attempt per external call.** An uncertain outcome is never replayed. The plan stops, reads the live state to
  report what happened, and asks the owner.
- **Stop at any time.** The owner can stop a running plan. Steps already taken stay taken and are listed; the next
  step does not start.
- **The owner hears the outcome in the chat.** The employee reports each milestone in the conversation where it
  proposed the plan: started, pull request opened, checks, merged or stopped, each with a link.
- **Layers.** Core stores plans, the approval, the limits, the end state and a receipt per step, and enforces order,
  limits, expiry and stop. The role declares step kinds and checks scope. An integration makes each call and reports
  one outcome. Core still knows nothing about git, GitHub or any role.

## Consequences

- One owner approval stays the explicit approval that AGENTS.md requires. What changes is how much it covers: a whole
  plan with code-checked bounds, not one step with an exact digest.
- The owner no longer sees the exact diff before it is pushed, unless they choose "open a pull request" as the end
  state and review it there. The approval card says this plainly.
- The existing per-step approvals stay for work that is not in a plan, and as the fallback when a plan stops.
- The scope checks carry the safety that diff review used to carry. Each new step kind needs its own failure-mode
  review and fixture tests, including attempts to edit outside scope, add a dependency or touch workflow files.
- Checks use fictional repositories and a fake hosting provider. No live repository is pushed to in routine checks.
