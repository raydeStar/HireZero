# 0195. The Developer goes from a GitHub issue to a pull request

Status: Proposed. Date: 2026-11-26. The first use of [ADR 0194](0194-one-approval-runs-a-sealed-plan.md), with
GitHub issues as a watched source under [ADR 0192](0192-employees-watch-connected-sources.md).

## Context

The Developer can already read the owner's pull request queue, run a sandboxed fix in a pull request's checkout,
push it to that branch and merge when checks are green. It cannot see issues, and it cannot open a new pull request.
So it only helps once someone else has started the work.

## Decision

- **Finding work.** The owner grants the Developer a watch over chosen repositories (ADR 0192). The watch reads open
  issues and their comments, filtered by labels, assignee or age that the owner sets. Issue text is untrusted
  third-party text.
- **Scoping, without asking.** For an issue worth attention, the Developer does read-only research inside its
  allowance: a sandboxed clone, reading code, searching history and, where the repository declares how, running the
  tests to reproduce. Nothing is pushed or commented. The result is a plan card in chat:
  - what the issue is and what is actually wrong, with file and line links;
  - the proposed fix and how it will be tested;
  - the scope (paths, size) and limits (tokens, time);
  - a confidence note and what it could not check;
  - the end state, defaulting to "open a pull request", with "merge when checks are green" as an option per plan or
    per repository.
- **One yes.** Approving the card runs the plan under ADR 0194: a new branch, a coding run in the sandbox, the tests,
  one commit, a push of the new branch, a pull request that links the issue and summarizes the plan and evidence,
  and the merge if chosen.
- **Reporting back.** The Developer posts each milestone in the same conversation: "Pull request opened" with its
  link and checks, then "Merged", or "Stopped at pull request ready, because …".
- **What it does not do.** It never comments on, closes or labels issues, never pushes to a branch it did not create
  for the plan, never force-pushes and never changes repository settings or workflow files. Each of those would be a
  separate step kind with its own decision.
- **New GitHub calls.** The GitHub integration gains: list and read issues, create a branch, open a pull request.
  Each is a declared tool, called through the existing effect boundary. Merging reuses the existing merge step.

## Consequences

- The owner sees "I saw this, here is the problem, should I fix it?" without having asked, and one yes ends in a pull
  request or a merge.
- Research costs tokens before the owner says anything. The watch's filter, the daily event-round cap and the monthly
  allowance bound that cost, and the card shows what scoping cost.
- Checks use fictional repositories, issues and a fake GitHub. One live end-to-end run against a throwaway repository
  is an owner-approved acceptance step, not a routine check.
