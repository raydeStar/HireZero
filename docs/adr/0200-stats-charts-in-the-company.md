# 0200. Stats charts saved in the company

Status: Accepted 2026-12-04, when the owner chose the first of three steps toward charts the employee builds.
Builds on the weekly numbers of [ADR 0170](0170-goal-ladder-and-weekly-numbers.md) and the employee's Stats view of
[ADR 0199](0199-the-stream-desk-and-item-reader.md). Replaces the browser-kept dashboard layout behind Customize
(listed in [ADR 0197](0197-the-desk-redesign.md)); Customize itself and "Behind the number" stand.

## Context

The owner wants the employee to build the graphs that matter and to change them from chat: "I don't need this graph
here", "track responses to my Facebook post". Stats showed each weekly number as a figure, "Unknown" when nothing was
recorded, and a table for a weekly trend. Its layout (order, hidden numbers, number or trend) lived in one browser's
local storage, so another browser, another member or the employee could not see it, let alone change it.

Three steps were agreed:

1. Real charts from the numbers already recorded, with the layout saved in the company. No model calls.
2. Changes asked for in chat: the employee replies with a card naming the change, and the owner applies it.
3. New things to track, from a connected integration or entered by hand, and charts the employee suggests in rounds.

This record covers step 1.

## Decision

**The app draws; whoever chooses picks a kind and the numbers.** A chart is one of four kinds:

- *number*: the latest week, and the change from the week before;
- *trend*: a line over the chosen weeks, where a week with no number is a gap, never a zero;
- *bars*: weekly bars for one number, or the latest week of several numbers side by side;
- *steps*: the latest week of several numbers in order, each with its share of the step before.

No chart is code written by a model. Every chart has one series in its role's hue (checked for contrast on the
light and dark surfaces), a faint grid, hover labels and the weekly table under "Behind the number".

**The layout is a Core record.** `dashboard.save` stores a page's charts and weeks (4, 8, 12 or 26):

- one record per employee's Stats page, and one (`company`) for the company dashboard;
- each chart has an id, a kind, a title, 1 to 8 numbers by name and the employee whose numbers they are; a number or
  trend shows one number, steps at least two; a page holds at most 32 charts;
- a save replaces the layout from its current version, like a week's numbers; an approver or owner may save;
- the snapshot carries every saved layout. Core does not know what a number means.

**Defaults stay live.** A page draws its saved charts in order, then every default chart it does not list yet. The
defaults are the role's own charts, then one per weekly number and per declared KPI (a trend once it has two
recorded weeks, a number before that). So a new number appears without anyone saving again. Restore defaults saves
an empty list.

**Roles add their charts.** A role contributes charts for its employee's page through
`IEmployeeModule.StatsCharts(departmentContext)`, and the snapshot's `chartDefaults` carries each employee's default
charts to the web. Marketing's is its approved goal ladder as one steps chart, since its weekly numbers are named after
the ladder's steps. The company code knows nothing about ladders. (First built as a web `stats-charts` slot; moved into
the role module the same day by [ADR 0201](0201-stats-changes-from-the-conversation.md), so Core can describe and check
the whole page.)

**One browser's old layout is read once.** Until a page has a saved layout, it starts from the layout that browser
kept, if any; the first change saves it to the company and the browser copy is no longer read.

## Consequences

- Every member and every browser sees the same Stats page; a viewer sees it but cannot change it.
- Step 2 needs only a way for the employee to propose a `dashboard.save`; the kinds, limits and checks are in place.
- Numbers still come only from the weekly scorecard; step 3 adds other sources.
- A KPI the role declares but nobody records shows "Not recorded yet" until a number arrives or it is hidden.
