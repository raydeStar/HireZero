# 0204. The business-first desk

Status: Accepted 2026-12-07, when the owner said "build it" to the front page drawn on the design board after a week
of using the stream desk. Its headline and quiet-numbers button are changed by
[ADR 0206](0206-today-in-one-line.md); the goal moves to its own ranked list in [ADR 0207](0207-ranked-goals.md).
Changes the order and the look of the desk in [ADR 0199](0199-the-stream-desk-and-item-reader.md); its one column,
its first-person wording, its "a button on the desk only opens" rule and its reader stand. Supersedes that ADR's
"surfaces told apart by tone and spacing, not borders; 16px text" for the desk page only.

## Context

The stream desk opened on a count of waiting items. To learn how the business was doing the owner had to open Stats;
to learn what an employee was doing, their page. Old "read this" and "close this out" items piled up above real
decisions, and every item looked equally urgent. The owner asked for a front page that answers, in order: how is the
business, what is each employee doing, what is the one thing I should do. The owner also asked for it to look like a
business tool, and kept the standing rule that no screen or feature is removed.

## Decision

### The order

1. **A headline** that leads with the business when there is something to say about it ("Site visits: 40 in the week
   of Nov 30, up 6." or "Your numbers went quiet on Nov 14."), else with the waiting count as before.
2. **Your numbers.** Two headline numbers with their last eight weeks, then the goal ladder if the page has one, then
   the goal in words.
3. **Your one thing today.** One waiting item, with how long it has waited.
4. **Your team.** One row per employee: what I am doing, what waits on you, what is next, or that nothing is queued,
   in the first person, with one button to give that employee a task.
5. **After that.** The other waiting items, one row each.
6. **Work queue** (working on now, up next), **Done since yesterday**, the message box, then each role's own cards
   and actions, as before.

### The numbers are the Stats page's, never the desk's own

The desk reads one employee's saved weekly readings and that page's charts
([ADR 0200](0200-stats-charts-in-the-company.md), [ADR 0202](0202-tracked-numbers.md)). It keeps no numbers and
computes none beyond a week-on-week difference and a step's share of the step before it.

- **Whose page:** the first employee with readings (the lead employee first); else the first whose page has a steps
  chart; else the first with any chart.
- **Which two numbers:** with a steps chart, the first step that has ever been recorded and the step after it (the
  last two steps when the last one is recorded). Without one, the first two single-number charts in the page's saved
  order. Hidden charts are left out. The owner changes what the desk shows by editing the Stats page.
- **Which weeks:** eight Mondays ending at the last full week, or at the latest reading's week when that is newer.
- **Honest gaps:** a week nobody recorded has no value. It is drawn as a dash, never as zero, and never filled from
  the weeks beside it. A number never recorded says "never recorded".
- **Quiet:** when the latest reading is older than the week before the last full week, the panel says when the numbers
  were last recorded and how long ago, and its button becomes "Update the numbers". The headline says so first.

The button opens that employee's Stats page. The desk does not read the site or record a number itself.

### The goal comes from the role

A role may give the desk one sentence of goal through a new optional slot, `deskGoal`, shown under the same
`home-card` gate as its desk card. Marketing returns its department's approved goal. The desk knows nothing about
any role's knowledge; a company without such a role shows no goal line.

### One thing, and old items folded

- **The one thing** is the first waiting item that is not old, in the order the server already gives (its priority,
  then the owner's own marks). The server's order is the ranking; the desk adds none.
- **Old items:** a "read this" or "close this out" item untouched for more than seven days is old. Old items are
  folded into one line ("4 older items from Nov 2 to Nov 19: 3 to read, 1 to close out.") with "See them". Decisions
  are never folded, whatever their age. When every item is old, the first of them still leads.
- **Not today** on the one thing hides it until tomorrow and shows the next item. It is the owner's existing mark
  (`owner.mark` with a date, bound to the mark's version); nothing is decided, approved or closed. For the rest of
  the visit the hidden item is listed with "Bring it back". Items hidden until a later day are counted in one line.

### The look

On the desk page only: bordered panels with a header row, small upper-case labels, 15px text, tabular figures, status
badges, and a fixed-width column of buttons so they line up. Bars are thin, anchored to the baseline, labelled on the
last value, with a tooltip per week. Light and dark use the same variables. The app's top bar, sidebar and the other
pages are unchanged.

## Consequences

- The first screen says whether the numbers are moving before it says what is waiting, and says plainly when nobody
  has recorded them.
- A company with no Stats readings sees an empty numbers panel with one button to record some, not invented figures.
- "Done since yesterday" keeps its name and contents; it is not yet "since you were last here".
- The scorecard number the stream desk showed is gone from the desk; the same number is on Stats.
- Nothing is removed: every item, including old ones and hidden ones, is one click away, and each screen the desk
  opened before it still opens.

## Not decided here

Drawn on the board and deliberately left for their own decisions, because each needs more than the desk:

- **An ask with steps.** "May I change the site for search? I will do A, B, C" with each step editable, removable and
  restorable, and one button that puts the kept steps on the work queue. Built next, as
  [ADR 0205](0205-asks-with-steps.md).
- **Clear all** for old items. What clearing means (read, closed, or hidden) is the owner's call per kind.
- **The employee picks the one thing and says why.** Today the order is the server's and "Not today" is the owner's
  override.
- **A weekly target** per number, and reading the site's numbers from the desk.
- **Since you were last here**, by the owner's last visit, and finished work not yet used.
