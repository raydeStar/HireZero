# 2026-12-07: Asks with steps, first slice

The business-first desk ([ADR 0204](../adr/0204-the-business-first-desk.md)) left one thing from the design board
unbuilt: an employee that comes to the owner with a question and the steps it would take. The owner said to build it
next. [ADR 0205](../adr/0205-asks-with-steps.md) records the decision.

## Built

- `src/HireZero.Core/CompanyAsks.cs`: the `CompanyAsk` record and its table, the `[ask: …]` and `[step: …]` lines a
  reply may end with, and the `ask.step`, `ask.approve` and `ask.decline` commands.
- `EmployeeModules.cs`, `CompanyContracts.cs`: a skill may be marked `AskStep`; the role's `AskSkill` is the first one.
  `MarketingModule.cs` marks its draft-from-a-goal skill.
- `CompanyMeasuredQueue.cs`, `CompanyExecution.cs`: a private reply and a shift round are told how to offer work, and
  the lines are taken out of the saved text and kept as one ask.
- `CompanyToday.cs`, `CompanyDatabase.cs`: an open ask is the first waiting item; the snapshot lists asks.
- `web/src/company/AskCard.tsx`, `askSteps.ts`: the card (Change, ×, Put back, "Add N steps to the work queue",
  "No thanks") and its wording.
- `StreamDesk.tsx`, `CompanyConversation.tsx`, `CompanyWorkspace.tsx`, `voice.ts`, `Cockpit.tsx`, `stream.css`: the
  card in the desk's lead card and after its reply in the conversation; a second ask opens its conversation; a queued
  step is named by its own words in every work list.

## Checked

- `tests/HireZero.Company.Tests/CompanyAskTests.cs`: a reply raises an ask and its lines leave the text; reword, leave
  out, put back; stale versions refused; yes queues the kept steps in order as the role's skill; a later ask replaces
  an open one; no queues nothing; the five-step and length limits; a role that has not opted in; a full queue refuses
  the whole ask.
- `tests/ask-steps.test.mjs`: the card's wording.
- `tests/ask-browser-smoke.mjs`: the whole path in a real browser against the fixture host, with the compiled fake
  offering work when a message carries `ASK_FIXTURE` (`tests/HireZero.FakeCodex/Program.cs`).
- The company test project, the web typecheck and format check, and the browser checks that read the desk.

## Not built, on purpose

Listed in the ADR: a yes that also starts the work, the Marketing round's jobs as an ask, adding or reordering steps,
a "why this, why now" line, and other roles opting in. No live model was asked to write an ask; how well a real model
follows the instruction is not measured yet.
