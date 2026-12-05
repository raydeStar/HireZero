# 0201. Stats changes asked for in the conversation

Status: Accepted 2026-12-04, when the owner chose the second of the three steps in
[ADR 0200](0200-stats-charts-in-the-company.md). Follows the `[connect: id]` reply tags of
[ADR 0046](0046-connect-cards.md).

## Context

ADR 0200 put an employee's Stats layout in a Core record that an approver or owner saves through Customize. The owner
also wants to say "I don't need this graph here" in the conversation and see it done. A reply is model text: it cannot
be trusted to name real charts, and a Stats change made without the owner seeing it first would be a quiet change to a
shared page.

## Decision

**The reply suggests; the owner applies.** In an employee's own conversation (not a meeting and not the company
thread) the reply's context carries a `stats` line describing the page as it is: the weeks shown, each chart with its
kind, numbers and whether it is hidden, then the weekly numbers that exist. It is capped at 900 characters. The reply
is told it may end with up to three tags:

- `[stats: hide Title]`, `[stats: show Title]`, `[stats: first Title]`;
- `[stats: Title as number|trend|bars|steps]`;
- `[stats: add steps|bars|trend|number: Number, Number]`;
- `[stats: weeks 4|8|12|26]`.

Core takes the tags out of the reply before it is saved, as it does `[connect: …]`. Each tag is checked against a
working copy of the page: a title or number that is not on it, a kind that does not fit (a number or trend needs one
number, steps at least two) or a change that changes nothing is dropped, and Core reads at most five tags. Titles are matched without regard
to case and written back the way the page spells them.

**A proposal is a Core record.** What survives becomes one `CompanyStatsProposal` on the reply, holding the changes
with a plain sentence for each ("Hide “Start signup”"). A later proposal in the same thread replaces an open one.

- The conversation shows it as a card under the reply: the list of changes, Apply, Not now and Open Stats.
- `stats.apply` recomputes the page as it is then (saved layout plus live defaults), makes every change in it and saves
  the layout through the same checks as `dashboard.save`, in one step. A change that no longer fits fails the whole
  apply and saves nothing.
- `stats.dismiss` closes it without changing anything. An approver or owner may do either; a viewer sees the card but
  not the buttons.

**Core knows the defaults.** To describe and check the page, Core must know every default chart, so the role's charts
move from the web slot of ADR 0200 to the role module: `IEmployeeModule.StatsCharts(departmentContext)` returns the
role's charts, and the snapshot's `chartDefaults` carries each employee's defaults to the web. Marketing's goal ladder is
built from the approved `steps` field with the same parsing the web used.

**No new numbers.** A reply cannot add a source; an added chart may only use numbers already recorded or declared. Asked
to track something new, the employee says what would be needed. That is step 3. (Step 3, [ADR 0202](0202-tracked-numbers.md),
added `[stats: track Name]` and suggestions from shift rounds the same day.)

## Consequences

- "Remove this graph", "show signups as bars" or "make the ladder first" in the conversation become one Apply.
- The model never writes chart code or a layout: it names changes from a closed list, and Core decides whether they fit.
- Nothing changes on the page until someone who may change it applies the card.
- With replies off, no proposal is made; Customize still does everything by hand.
