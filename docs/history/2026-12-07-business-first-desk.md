# 2026-12-07: The business-first desk, first slice

After a week on the stream desk the owner asked for a front page that says how the business is doing before it says
what is waiting, shows what each employee is doing, and names one thing to do. Four boards were drawn; the owner
chose the fourth, asked for an enterprise look, and said to build it.
[ADR 0204](../adr/0204-the-business-first-desk.md) records the decision.

## Built

- `web/src/company/deskBusiness.ts`: which employee's Stats page the desk reads, which two numbers lead, the eight-week
  window with honest gaps, when the numbers count as quiet, and which waiting items are old. Pure functions, covered
  by `tests/desk-business.test.mjs`.
- `web/src/company/NumbersPanel.tsx`: the "Your numbers" panel: two numbers with bars, the goal ladder, the goal.
- `web/src/company/StreamDesk.tsx`: the new order (headline, numbers, one thing, team, after that, work queue, done
  since yesterday, message box, role cards), "Not today" and "Bring it back", and the fold for old items.
- `web/src/company/stream.css`: bordered panels, labels, badges and an aligned button column for the desk page, in
  light and dark.
- `web/src/roles/company.ts`, `web/src/roles/marketing/deskGoal.ts`: the optional `deskGoal` slot and Marketing's
  answer to it (its department's approved goal).
- `Cockpit.tsx`, `CompanyWorkspace.tsx`: the desk now also receives the count of items hidden until a later day and
  each item's mark version. `deskFacts.ts` lost the scorecard number the old desk showed.

No server change: the desk reads the same snapshot and today's list, and "Not today" is the existing owner mark.

## Checked

- `tests/desk-business.test.mjs`, `tests/desk-voice.test.mjs`, the web typecheck and format check.
- The browser checks that read the desk, against this build: marketing shift, sealed plan, Muse layout, onboarding,
  company, conversation reply, goal start and integration isolation.
- By hand, on a private copy of a real company's data in a preview host with model calls off: light and dark, desktop
  width and a 375px phone (no sideways scroll), a company whose numbers had gone quiet, "See them" on the old items,
  and "Not today" followed by "Bring it back".

## Not built, on purpose

Each was on the board and needs its own decision (listed in the ADR): an ask with editable steps that land on the work
queue, "Clear all" for old items, the employee choosing the one thing and saying why, a weekly target, reading the
site's numbers from the desk, and "since you were last here". The app's top bar and sidebar were not restyled.
