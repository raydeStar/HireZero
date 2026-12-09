# 0206. Today in one line, and numbers typed in where they are missing

Status: Accepted 2026-12-07, when the owner said the business-first headline ("Your numbers went quiet on Oct 31.")
needed to be much better, picked "Today in one line" from three drafts, and said the "Update the numbers" button
made no sense to them. Changes the headline and the quiet-numbers button of
[ADR 0204](0204-the-business-first-desk.md); the rest of that ADR stands. What the headline counts is changed by [ADR 0208](0208-the-desk-counts-decisions.md).

## Context

ADR 0204 led the desk with a line about the numbers when there was one, and "Your numbers went quiet on Oct 31." when
nobody had recorded a week lately. That line named the day a number was typed in, not the week it counted, and it
pushed what waits on the owner into a second line. The panel's "Update the numbers" button opened the company
Dashboard, which neither explains the gap nor records a week, so pressing it seemed to do nothing useful.

## Decision

- **The headline is today in one line:** the greeting and how many things need the owner: "Good evening. 6 things
  need you." One item reads "One thing needs you."; none reads "Nothing needs you right now." The first item is not
  repeated in the headline: the "Your one thing today" card directly under it already says it. (An earlier draft named
  the first item in the headline; the owner found it too long.)
- **The line under it is facts:** who is working now (or "Nobody is working right now"), how many tasks are queued
  (left out at zero), and the lead number's last count with its week ("Visit the site: 12 in the week of Oct 19"),
  with up or down only while the numbers are current.
- **Missing numbers are said in the numbers panel,** next to the way to fill them in: the badge names the week the
  numbers run to ("Nothing since the week of Oct 19", "Up to the week of Nov 30", "Nothing counted yet"), and a strip
  says the charts stop there, with **Add last week's numbers**.
- **The form records a week on the desk:** pick a week (this week, last week or the six before; a saved week is
  marked and its values filled in), type the goal ladder's steps (or the two headline numbers when there is no
  ladder), leave any blank, and save. It is the existing `reading.record` command, bound to the week's version; other
  numbers already saved for that week are kept. Only someone who can work in the company sees it. When the numbers
  are current the panel offers "Add or correct a week's numbers" instead.
- **"See all charts"** opens the numbers' employee's Stats page, where ADR 0204 said the button would go.

## Consequences

- The first line always says what waits on the owner, and the first thing to do.
- The day a number was typed in is no longer shown on the desk; the week it counts is.
- The desk now records numbers itself, through the same command and checks as the Stats page. It still does not read
  the site or invent a number.
- Nothing is removed: the company Dashboard is still in the sidebar; Stats is one click from the panel.
