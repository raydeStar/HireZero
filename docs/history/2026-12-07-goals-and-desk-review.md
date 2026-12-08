# 2026-12-07: today in one line, ranked goals, and the desk review fixes

The owner reviewed the business-first desk on a copy of the company and asked for five changes. What was built:

- **Headline** ([ADR 0206](../adr/0206-today-in-one-line.md)): "6 things wait on you, starting with the changes to
  company facts." with who is working, what is queued and the last count under it (`web/src/company/voice.ts`:
  `needTopic`, `deskHeadline`, `deskFactsLine`).
- **Numbers panel**: the "Update the numbers" button opened the company Dashboard, which neither explained the gap
  nor recorded a week. The panel now names the week the numbers stop at and records a week in place with
  `reading.record`; "See all charts" opens the employee's Stats page (`NumbersPanel.tsx`).
- **Ranked goals** ([ADR 0207](../adr/0207-ranked-goals.md)): `src/HireZero.Core/CompanyGoals.cs` (`goal.add`, `edit`,
  `move`, `close`, `reopen`), carried in every work packet as `CompanyContext.Goals`; the desk's "Your goals" panel
  and the New goal dialog are `web/src/company/Goals.tsx`.
- **Notification menu**: `InboxMenu` in `web/src/company/Inbox.tsx`, with `notification.read-all` in core.
- **Results and requests**: the old overview (`Home.tsx` with a desk) is named for its job and loses the outcome box
  and the idle "What's next?" card; a saved, unfinished one-off draft still offers "Continue my work" there.

Checks: `CompanyGoalTests` (3) and the full Company test project passed, Host architecture tests passed, web unit
tests (`desk-voice`, `desk-business`, `goal-list`, `ask-steps`) passed, typecheck and formatting clean. Browser smokes
that clicked the bell or the old "Overview" button were updated to the new controls.
