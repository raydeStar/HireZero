# 2026-11-25: Employee workspace usability pass

This builds on the first workspace pass (ADR 0188), which was applied as its own commit. The question for the pass was:
if the owner opens HireZero at 8 a.m., do they know what the Marketing employee noticed, why it matters, and what
decision they need to make? The walk-through used the fictional paper-kit studio from the browser fixture, a
three-round shift, two weeks of numbers and one morning round.

## The morning, before changes

- The employee speaks first. The Desk opens on the morning round ("Good morning! Here's my round for today."). It
  ties the Visit → Order drop (1 in 50 to 1 in 100) to the approved goal ladder ("New paper-kit orders a week") and
  proposes two jobs, with the first one drafted.
- The card opens from the queue. Its Evidence tab shows the saved business context, connected observations and the
  weekly scorecard. "Open current company wiki" goes to the approved business brief.
- The Dashboard, Role settings, Shift schedule (Recurring work) and the wiki were all reachable.
- Revising from chat was awkward. The owner had to pick from a "Send to" list of raw task IDs, and two entries had
  the same label ("Marketing draft · <id> · draft 1").

## What changed

- Revising from chat (ADR 0189). A message phrased as a change ("Make it ten existing customers and call it an intro
  call.") goes to the proposal it is about. The composer names the target before Send. When several proposals are
  waiting, the owner picks one, and each option is labeled by its conversation, as in the queue. "Send as a message
  instead" is always offered. Nothing runs until the owner authorizes the revision, as before.
- The revised draft shows what changed, line by line against the original. The original stays in History and in the
  task conversation, labeled "kept, not approved". The approve button reads "Approve revised draft" and binds to that
  draft's version and digest.
- The task conversation shows the original, the request, the revised draft and the diff in order.
- On a phone the proposal choice is one swipeable row, so the message box stays in view.

## Checks

- `node tests/work-revision.test.mjs`: revision wording, target choice and line diff.
- `node tests/marketing-shift-browser-smoke.mjs` passes. The task-chat revision now shows the diff and approves
  through "Approve revised draft". A chat correction shows the choice, Send waits for it, a refused choice changes
  nothing and keeps the text, and "Send as a message instead" works.
- A successful chat revision (choose the morning round, authorize, see the diff, approve) was walked once in the
  browser. The smoke test cannot reach that path: by the time it gets there, every waiting draft is stale.
- `dotnet test` on the revision and shift classes: 7 of 7 passed.
- `node tests/muse-layout-browser-smoke.mjs`: covers switching employees with the open task and unsent message
  restored, and a reorder that keeps a colleague's slot.
- Walked once in a real browser at 1440×1000 and 375×812.

## Still awkward

- The chooser can offer drafts that the server will refuse, because the knowledge they used has since changed. The
  refusal is clear and nothing is lost, but stale drafts should not be offered. That needs a staleness signal from
  the server, which was out of scope for this pass.
- Detection is based only on wording. "Make it…", "Change…", "Call it…" and "…instead of…" are caught. "I'd rather
  it went to existing customers" is not, and goes to the conversation as an ordinary message.
- A revision still takes three clicks before it runs: Prepare job for review, Review task and context, then the
  acknowledgment and Authorize. That keeps the approval rules intact, but it feels slow for a one-line change.
- Revising a morning round revises the whole report. The owner cannot target only "job 2". The diff makes the change
  visible, but the request is still about the whole round.
- The work window header still shows the raw task ID and version numbers, and on a phone they take four lines.
- With no website, every inferred field in the business brief reads "Unknown". The website research flow is what
  prefills facts as suggestions to verify, and this walk did not exercise it.
- The task-chat composer takes a lot of height (four rows plus an explanation), so the conversation above it gets
  short on a laptop screen.

## Follow-up the same day (ADR 0190)

The owner asked for the awkward points above to be addressed.

- Stale drafts: the snapshot lists `staleDraftIds`, using the same check a revision uses. Chat no longer offers
  those drafts. An xUnit fact covers the list, and the shift smoke checks that none is offered at its end, where every
  older draft is stale.
- Wording: preferences such as "I'd rather…", "It should…", "Not a demo, an intro call" and "Shorter…" now count as
  corrections. Questions stay questions unless they ask for a change.
- One job in a round: every job has "Change this". It starts "For job 2, “title”: " in the message box and aims the
  correction at that round, even when other drafts are waiting. Send stays disabled until you add the change.
- Fewer clicks: a correction sent from either chat also prepares its run, which sends and spends nothing. The
  revision opens at the acknowledgment and Authorize. The approval step itself is unchanged. "Refine draft" on the
  card does not prepare, because a prepared task cannot take a draft the owner writes themselves.
- Header: the task ID and version numbers moved to History.
- Task chat: two rows and a one-line note. The box went from 260 to 184 pixels high.
- Website-inferred facts: `tests/business-drafting-browser-smoke.mjs` covers reading a fictional website, drafting
  the brief and the owner's review of each fact before approval.

Walked once in the browser on desktop and phone: "Change this" on job 2, Send, the run prepared, one tick and
Authorize, the line diff, then the compact task chat. The Desk then showed the revised round.
