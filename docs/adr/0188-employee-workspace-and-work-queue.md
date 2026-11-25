# 0188. Employee workspace and work queue

Status: accepted.

## Context

[ADR 0040](0040-the-muse-layout.md) establishes the company navigation, conversation, work window and cockpit. Owners also need to switch between employees without losing what they were reading or writing. Work visible in the cockpit and on the work board must have a consistent order.

## Decision

- The company Desk, team Work board and Company wiki remain reachable from the shell. Each employee opens their most recent workspace in the current browser. The employee menu exposes their conversation, work, dashboard, role and optional shortcuts. Members retain their unsent conversation drafts in their own tab's storage.
- The work queue has a dock and a narrow-screen drawer. Its desktop width and visibility and each employee's menu preferences are local to the company in the current browser. Needs you uses the existing Today decisions and private drafts retain their own group. Up next shows dependency IDs from the saved task.
- The owner or teammate can change the display order in Up next and Needs you with a grip or labeled move buttons. A filtered move permutes the selected employee's existing slots across the full list. New work follows saved priorities. The Work board uses the same task order. This preference never changes the scheduling, authorization or dispatch order.
- A task can be opened from the queue, board or conversation. Its work window links to the proposal, task conversation, saved evidence and history. A correction from either composer goes through the versioned artifact revision command and opens the related revision task. A recurring shift report can use that same revision path with the original occurrence and observations in its review packet. Its revision uses separate authorization and does not admit or rerun a scheduled occurrence.
- An owner can set an employee's title, responsibility and success measure. New work receives those settings. Already assigned work retains the scope it was given. A change to the instructions used by a schedule requires the existing schedule review.

## Consequences

Priority is a private display preference. The application continues to use the existing owner controls for approving an exact draft, authorizing a model run, canceling work and completing tasks. A revision preserves its source draft and references its earlier review. Employees use approved schedules and the existing provider limits.
