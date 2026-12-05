# 0202. Tracked numbers, and Stats suggestions from rounds

Status: Accepted 2026-12-04, when the owner chose the third of the three steps in
[ADR 0200](0200-stats-charts-in-the-company.md). Extends [ADR 0201](0201-stats-changes-from-the-conversation.md).
Changes the 1–8 numbers a week of [ADR 0170](0170-goal-ladder-and-weekly-numbers.md) to 1–16, and keeps the rule of
[ADR 0173](0173-site-analytics.md) that site counts reach the employee only as numbers the owner saved.

## Context

After step 2 the owner could reshape Stats from the conversation, but only with numbers it already had. "Please track
responses to my Facebook post" had no answer: a week held the role's own numbers (Marketing's ladder steps and KPIs),
and a number nobody had recorded did not exist anywhere. The employee also never offered a chart unless asked.

No integration reads Facebook. The one source of counts HireZero has is site analytics, and its counts fill the
weekly form for the owner to check, by design.

## Decision

**A tracked number is a Core record.** `tracked.add` names a number for an employee's Stats page:

- a name (1–60 characters, unique among that employee's tracked numbers), an optional note on how it is counted, and
  a source: counted by the owner each week, or one of site analytics' four daily counts (visitors, page views,
  sign-ups, new accounts);
- at most eight per employee; `tracked.stop` stops one and hides its chart (a number with recorded weeks would
  otherwise stay on the page as a recorded number; its weeks are kept and Customize can show it again), and tracking
  the same name again reuses its record and shows its chart again;
- an approver or owner may do either. Core does not know what a number means.

A tracked number is a default chart from the moment it is added (after the role's charts, before the recorded ones),
so it shows "Not recorded yet" until its first week. Its "Behind the number" names its source and note.

**Values still come only from saved weeks.** A week may now hold 1 to 16 numbers, room for a role's eight and eight
tracked ones; a chart still shows at most eight. Stats gains "Enter numbers for a week", which lists every number on the
page (not hidden charts) and keeps the week's other numbers when it saves. For a finished week, a site-sourced box is filled from site
analytics when it is blank; nothing is saved until the owner saves. Marketing's own weekly form now keeps numbers it
does not show, instead of replacing the week with its steps alone.

**Chat can start tracking.** The closed list of reply tags gains `[stats: track Name]` and
`[stats: track Name from site visitors|page views|sign-ups|new accounts]`. A name the page already has, or one past the
limit, is dropped; a dropped line uses none of the limit, and a number that was stopped can be tracked again this way. Applying the card adds the tracked number and puts its chart first, in the same save.

**Shift rounds may suggest, sparingly.** A role's shift round (Marketing's morning round) sees the same `stats` line as
a reply and is told it may end its report with at most two tags, only when it found a number worth watching that the
page lacks or a chart that no longer helps, and that most rounds need none. Core takes the tags out before the report is
saved for review, so the report's checks and the owner's review see it unchanged, and keeps what fits as one card,
replacing an earlier open card from the same schedule. The `stats` line is optional context: a packet over its size
limit, such as a round's revision carrying the earlier report, drops it (and so the tags) before trimming any
source. The tags belong to Core's instructions, not the role's, so a
recurring schedule's approved fingerprint is unchanged. Other work, drafts and meetings do not see the page.

**Open suggestions are on Stats too.** An open card shows at the top of the employee's Stats page as well as after the
reply or report that made it, so a round's suggestion is not lost in a schedule's thread.

## Consequences

- "Track responses to my Facebook post" becomes one Apply, then one number a week typed on Stats.
- Facebook and other sources without an integration are counted by the owner. Reading them automatically needs an
  integration and the watch of [ADR 0192](0192-employees-watch-connected-sources.md), which stays proposed.
- The employee can bring a chart forward without being asked, but it still changes nothing until the owner applies it.
- A week can carry up to 16 numbers into a round's scorecard, a little more packet for rounds with many tracked numbers.
