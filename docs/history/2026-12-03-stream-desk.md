# 2026-12-03: The stream desk, first slice

The owner asked for a full visual overhaul: the desk "feels dated" and its small chat window "doesn't make any
sense". Three desk mockups were drawn (a single stream, a two-pane inbox, a team floor). The owner chose the stream
with the inbox's full-screen reader, then added two rules: roles matter more than names, and nothing may be removed.
[ADR 0199](../adr/0199-the-stream-desk-and-item-reader.md) records the decision.

## Built

- `web/src/company/StreamDesk.tsx`, `stream.css`: the one-column desk and the stream shell's style sheet.
- `web/src/company/voice.ts`: first-person wording for each kind of waiting item, the role-first label and the
  headline. `tests/desk-voice.test.mjs` covers it.
- `CompanyWorkspace.tsx`: the shell switch (`desk-style` preference, "Try the new desk" in Workspace tools), the
  role-first team rows and the Company group that lists every screen the icon rail and old rows opened.
- `HireOnboarding.tsx`: the name starts as the role title; no person's name is suggested.

## Checked by hand

On a private copy of a real company's data, in a preview host with model calls, sandbox, browser and billing off:
light and dark, 1440px and a 375px phone, the sidebar folded to icons, the queue sheet, Workspace tools, and the
Dashboard and employee pages opened from the new sidebar.

## The reader, same day

After seeing the desk the owner asked for it to be the only one, not an option. The reader was built next:
`WorkWindow` (`Work.tsx`) now has two layouts over the same parts. In the stream shell it is the full-screen reader;
in the classic shell it is still the four-tab drawer, unchanged. Checked by hand on a draft to review and an approved
result to close, in light, dark and at phone width, with Back returning to the desk.

## The default, same day

The stream shell was made the default and all 51 browser checks were run against it. Fourteen failed. One
(`browser-worker-fixture`) needs a test Chrome that this machine does not have and fails the same way on the classic
shell. The other thirteen read the classic desk, the drawer's tabs, the docked queue or the icon rail, and were
moved: `browser-review`, `business-drafting`, `conversation-reply`, `integration-isolation`, `marketing-shift`,
`muse-layout`, `onboarding`, `plan-browser-script`, `plan-script`, `premium-script`, `schedules`, `sealed-plan` and
`task-handoff`. `tests/browser-smoke-wait.mjs` gained `queueOpen` and `queueClose` for the queue sheet.

Moving them turned up four things in the stream shell, all fixed:

- choosing an employee in the sidebar reopened the last item full screen; it now opens the conversation;
- the `.` shortcut flipped a docked-queue setting nobody could see; it now opens the queue sheet;
- "Collapse all" was only on the classic desk; it is on the employee's conversation;
- an open queue sheet closed itself when the window was widened past 1024px; it stays open.

The desk also gained an "Up next" section, so queued work is visible without opening the queue.

One more check, `plan-browser-script`, then failed about half the time in the reader and never on the classic
shell. A consent box is disabled while the workspace finishes a command, the check ticked it without waiting, and a
click on a disabled box is ignored. The same gap exists on the classic shell; why the reader makes it wider was
not measured. The eight checks that tick a consent box now share `checker` in `tests/browser-smoke-wait.mjs`, which
waits for the box to be enabled.

## The classic desk retired, same day

The owner chose the stream desk as the only one and said yes to the removal. Removed:
the switch, `Desk.tsx`, `MorningBrief.tsx`, `CatchUp.tsx`, the four-tab drawer layout in `Work.tsx`, the work
window beside the chat, the docked and resizable queue, the `workPanel` link parameter, and the style rules only
those used (124 removed or trimmed). The helpers the stream desk read from the deleted files moved to `deskFacts.ts`. The Overview's button
back now says "Back to the desk". The team note, with its "my next round is ..." line, stays on the Overview.

## The other pages, same day

The owner found that every page past the desk still looked as before and that chats looked rough. Rather than
rewrite each page, `stream-pages.css` sets the older pages' `--fe-*` variables to the stream palette under
`.hz-stream`, then adds what a variable cannot: pill buttons and tabs, page sections without frames, cards told
apart by shadow. The conversation became a centred column: plain assistant text, the owner's words in a soft
bubble, a sticky tool bar on drafts with its own background (text scrolled under it before), and one rounded
message box. The closed Tools strip had kept 50px with an off-screen summary; it now takes none. The page header
and the work list lead with the role, the name after it.

On a phone the larger type pushed the onboarding form's context box past 65% of the screen, which
`company-onboarding-browser-smoke` checks; phone sizes are a step smaller. `company-chat-browser-smoke` read the
employee's name from the header's first line and now accepts any part of it.

A job's draft was shown whole in the conversation, so one result could fill several screens. The draft already
had a fold, but it started open and did not follow Collapse all. In the conversation it now starts folded and
follows Collapse all and Expand all; in the full-screen reader it stays whole, which
`business-drafting-browser-smoke` checks.

The owner then asked for the nested white boxes on Settings to go (2026-12-04). A script listed every bordered or
shadowed white box inside another across Settings' ten tabs, Wiki, People and an employee's settings: Wiki, People
and the employee's settings were each wrapped in one card holding more cards; Integrations and Usage framed every
form group; Billing, the company-facts editor, compute usage and the setup steps were cards inside cards. The
wrappers are gone, sub-sections are divided by a line, Billing's note is a grey panel and form groups have no
frame. The same script then found none.

## The chat window, 2026-12-04

The owner still found chats rough and asked to go one window at a time. Measured at 1280×800: three bars above
the messages and a separate task-context row below left 423px of 800 for messages; one result card was 1,186px
with 27 buttons and folds, two of them approvals; the owner's request appeared twice. A mockup was agreed, then
built: the result card shows its preview and Approve, Ask for changes, Open and More (450px, four controls); the
toolbar is one row with a ⋯ menu; the "needs you" strip is off the conversation; reply details are a quiet line;
the task context is a chip in the message box. Messages now get 511px. Every earlier control is still on the page
(the browser checks click them by their text), behind More or ⋯.
Four checks changed with it: `business-drafting` clicks Open instead of Read result, `marketing-shift` lets
Collapse all keep a single result's draft open (folded), and `measured` and `task-handoff` open More before the
receipt.

### Second pass: header, Stats, message box and queue

The owner then asked for: role tags in the queue's Everyone view, no Reorder button, drafts dismissable from the
queue, only actionable items in it, the important part of a result card first, a more visible "Show less", an
employee opening on the newest message in Chat, a quick Stats view left of Chat, a slimmer message box "like
Claude", and the confusing recurring title moved into a tidier header. All of it was built (see ADR 0199, step
5). At 1280×800 the messages now get 614px (511 before this pass, 423 before the chat rebuild); the header is
59px and the message box 85px. On a 375px phone the header is two rows: Team, role and icons, then the
Stats | Chat | Work switch beside the role's action and ⋯.

Dismissed drafts are a per-company preference in the browser, like the queue's order; nothing on the server
changes. All 51 browser checks were run: 50 pass and `browser-worker-fixture` needs a test Chrome as before. One
check changed: `conversation-reply` accepts that an empty "Needs you" section is no longer shown.

## Stats charts, 2026-12-04

The owner asked for the employee to build important graphs and to change them from chat. Three steps were agreed and
the first built ([ADR 0200](../adr/0200-stats-charts-in-the-company.md)): Stats draws number, trend, bars and steps
charts from the weekly numbers, Marketing adds its goal ladder as a steps chart, and the layout behind Customize is
saved in the company (`dashboard.save`) instead of one browser. `CompanyDashboardTests` covers saving, versions and
the limits. Checked by hand on the preview with five made-up weeks added to its scratch copy: a missing week shows as
a gap in a trend, a change in Customize is saved and survives a reload, and the company dashboard labels each chart
with its employee, in light and dark.

### Step 2: changes from the conversation

The owner then chose the second step ([ADR 0201](../adr/0201-stats-changes-from-the-conversation.md)). In an
employee's own conversation the reply now sees its Stats page as one line and may end with `[stats: …]` tags; Core
takes them out, checks each against the page and keeps what fits as a proposal card under the reply, with Apply, Not
now and Open Stats. Apply makes every change in one save. Marketing's goal ladder moved from a web slot into
`IEmployeeModule.StatsCharts`, so Core knows every default chart. `CompanyStatsProposalTests` covers a reply that
hides, changes and adds charts, a later suggestion replacing an open one, dismissing, and the ladder's step names.
Model calls stay off in routine checks, so the card was not produced by a live reply.

### Step 3: tracked numbers and suggestions from rounds

The owner chose the third step ([ADR 0202](../adr/0202-tracked-numbers.md)). A tracked number is a new Core record:
counted by the owner each week, or filled from site analytics for the owner to check. It shows on Stats before its
first week, Customize lists it with Stop tracking and a form to track one more, and "Enter numbers for a week" on Stats
records every number on the page while keeping the week's others. A week now holds up to 16 numbers. Chat can start
tracking with `[stats: track Name]`; Marketing's morning round sees the page and may suggest up to two changes; open
suggestions also show at the top of Stats. Marketing's own weekly form now keeps numbers it does not show.

Checked by hand on the preview's scratch copy, with suggestions added to its data because model calls are off:
applying a suggestion from the top of Stats tracked "Facebook post replies" and moved a chart first, a value entered
for it kept the week's ladder numbers, and "Track it" added a site-analytics number. Two Customize problems turned up
and were fixed: a page-wide label rule stacked each row's checkbox above its name, and at 1024px one row's name was
squeezed to a letter per line.

`marketing-shift-browser-smoke` then failed: a correction to a round could not be prepared, because the round's
revision carries the earlier report and the Stats line pushed it past its 24 KiB packet. The Stats line is now the
first thing a packet over its limit drops, and the check passes. `CompanyGoalLadderTests` now reads the week's limit
from `ReadingMeasures` instead of assuming eight.

### Asking about a chart

Each chart on Stats has a small Ask button ([ADR 0203](../adr/0203-asking-about-a-stats-chart.md)). It opens a dialog
with the chart, four starter questions and a message box. Send in chat opens the employee's chat and sends the question
there through the chat's own Send, with the chart's weekly numbers attached as a `stats-chart` attachment; the message
shows "About the chart “Name”" above it. Unsent words already in that chat come back after the question is sent.

Checked by hand on the preview's scratch copy (replies are off there, so the question was saved rather than answered):
two questions from two charts landed in the chat with their references and numbers, a half-written note in the chat
came back afterwards, and the dialog fits a phone once its starter questions scroll in one row. A new xUnit fact covers
the attachment kind and its instruction.

### Polish and a QA pass over the Stats steps

A look over Stats in light, dark and phone sizes found:
- chart and suggestion cards picking up a page-wide header style (an indent and a rule under the title);
- "Weekly history" stacked above its choice;
- Customize's chart-type choices of uneven width;
- a "5.5" tick on a count axis.

Each is fixed. Counts now top out on an even number, so the middle line is whole. Hidden charts read as off in
Customize, and the Ask dialog draws a shorter chart so Send stays in view.

QA on the preview's scratch copy covered these paths, with two suggestions added to its data:
- "Not now" on Stats;
- Apply from the chat;
- tracking a number, entering it for a week and stopping it;
- asking about charts from an employee's Stats and from the company dashboard (Marketing and the Developer).

It found that a stopped number with a recorded week stayed on the page and in the weekly form, because recorded
numbers get a chart by default. Stopping now hides its chart (its weeks stay); tracking it again shows it. The weekly
form lists only the charts on the page. A new xUnit fact covers both.

### Newest message last

A question asked from a chart into a shift's own conversation landed above that shift's earlier rounds. Work from
before the first message on screen (here, rounds made before the conversation had any messages) was drawn at the end,
and so were the shift's latest round and Connect cards. Now:
- work, plans and Stats cards sit where they happened, after the last message on screen at or before them, or first
  when that is none;
- the cards that always close the conversation sit just above your newest messages until something answers them.
  Something answers them when the employee replies, or when work, a plan or a Stats card appears under them.

What you just sent is at the bottom. Checked on the preview's scratch copy in three of Chip's conversations.

### A second review of the Stats steps

A read of everything above with fresh eyes found four things, all fixed:

- A reply's line that tracked a number the page already had still used one of the eight places, so a later line in
  the same reply could be dropped with room left. A dropped line now uses none.
- A number that was stopped could be tracked again in Customize but not from chat. A reply can now bring it back.
- A role's chart that named a number twice, or a tracked number named like the chart's key, left a page that refused
  every later save. The role's chart is tidied before it is drawn, and it keeps its id.
- The weekly form asked site analytics for counts while still closed. It asks when opened.

Also: eight files had been saved with Windows line endings and are back to the repository's own; the note under
Tracked numbers now says a new number shows on Stats right away.

## Not done

- Display fonts. Headings use the interface font until the font packages are reviewed.
