# 0199. The stream desk and the item reader

Status: Accepted 2026-12-03, when the owner chose the direction from three mockups and then asked for it to be the
only desk. The classic desk was retired the same day; see "Delivery".
Supersedes the desk layout and the task drawer of [ADR 0197](0197-the-desk-redesign.md); its principles, its list of
where each feature lives and its approval rules stand. Supersedes the pinned cockpit and the work window beside the
chat of [ADR 0040](0040-the-muse-layout.md); its icon rail (the phone's bottom bar), its Chat and Work modes and its
board stand.

## Context

After ADR 0197 was built the owner still found the app dated and hard to read. On the desk the conversation sat in a
small box under a greeting, a hero card, a scorecard and a "done" list, with the work queue docked beside it. The
same item appeared in up to four places. Text was small, bold and boxed. The owner also said two things that change
ADR 0197's "employees are people":

- the role matters more than the name, and the sidebar did not show it;
- a name should be the owner's choice, not one the app picks.

The owner asked that the redesign remove nothing: every feature stays available, even where it looks different.

## Decision

### The desk is one column

- One centred column on a quiet ground and one sidebar. No docked queue, no embedded conversation, no tiles.
- **A headline** says how much is waiting and for whom ("Marketing has 3 things for you.").
- **A lead card** in its employee's colour holds the most important item. One strong button opens it; a quiet one
  opens the conversation with that employee.
- **Every other waiting item is one row**: a sentence and a button. Rows that read the same carry the day they were
  last touched.
- Then what is running, what finished since yesterday, one number from the scorecard, and one message box.
- **The message box does not send.** It opens the chosen employee's conversation with the words ready, so a message
  is always sent from the place its replies arrive.
- Each role's own cards and actions (a round to read, Start shift) keep their slots below the stream.

### Employees speak in the first person

A waiting item is worded by its kind, in the employee's voice: "My recurring work stopped: morning round. Want me to
start again?" in place of "Recurring work: Morning round" and a sentence about scope. System words (schedule,
occurrence, authority, scope) stay out of the headline and remain in the item itself. Items nobody raised (a company
connection) stay in the third person. A kind the wording does not know shows its saved title and detail unchanged.

**A button on the desk only opens.** It is named for what the owner will do next ("Review and restart", "Read it"),
never "Approve". Approval stays inside the item, bound to the exact version, as before.

### The role leads; the owner chooses the name

- An employee is shown as the role first, then the name where the owner gave one: "Marketing · Chip".
- Hiring no longer fills in a person's name. The name field starts as the role title and follows it until the owner
  types something else. An employee left that way is shown by the role alone, in both shells.
- Employees already hired keep their names. The manifest's `SuggestedName` stays for now and is no longer shown.

### One navigation

On a screen wide enough for the sidebar, the icon rail is hidden and the sidebar lists everything by name:

| Group | Entries |
| --- | --- |
| (top) | Desk, with the count of waiting items |
| Your team | Each employee (role, then name and what they are doing), with their own menu; Hire |
| Company | Company conversation, Team work, Dashboard, People, Wiki, Plans, Meetings, Settings, Find anything (Ctrl+K) |

On a phone the bottom bar stays. The work queue opens as a sheet from the top bar and from Workspace tools. Nothing
is reachable only by search.

### Opening an item is a full screen (the reader)

In the stream shell an item that has a task opens as one screen in place of the four-tab drawer, and never beside or
under a conversation:

- a bar with Back (to where the item was opened from), the short ID, the state, and "Open the conversation";
- who it is from, role first, and the question in their words;
- **the decision**: the same job card as before, with its draft, its acknowledgments and its buttons. Approval,
  the bound version and digest, and the uncertain-outcome rules are unchanged; only where they are drawn moved;
- Evidence and History, folded;
- beside it (below it on a narrow screen), what changed since the original and the box that asks for a revision.
  The draft is shown once, in the decision.

Items without a task (a paused schedule, a company fact to review, a connection, a plan, a meeting) open the screen
that already owns them. They move onto the reader's parts with their screens.

Because an item is a screen of its own, three older habits change in the stream shell:

- choosing an employee in the sidebar opens their conversation, never an item that was open when the owner last
  left them;
- the work queue is a sheet at every width and is never docked beside the page; the `.` shortcut opens it and
  Escape closes it;
- "Collapse all" sits on the employee's conversation, where the thread now lives.

### One desk

The owner does not want two designs to choose between, so there is one shell. The stream shell was built behind a
switch; once every browser check read it and the owner said yes, the classic shell was retired:

- the switch between the two;
- the classic desk, with the conversation embedded in it, its morning brief and its "since you were last here"
  catch-up;
- the four-tab task drawer and the work window beside the chat;
- the docked, resizable work queue;
- the style rules only those used.

Two of those have no twin, by decision: the desk does not embed a conversation (it opens the employee's), and the
catch-up gave way to "Done since yesterday". Everything else the classic shell reached is still reachable.

### A small new style sheet, not another layer

The stream shell has its own variables and parts (`web/src/company/stream.css`, all under `.hz-stream`): surfaces
told apart by tone and spacing, not borders; 16px text in two weights; 44px controls. Screens move onto it one at a
time and the older sheets shrink as they do.

## Delivery

1. **Built:** the stream desk, the sidebar, the wording (`voice.ts`, covered by `tests/desk-voice.test.mjs`) and the
   naming change, at first behind a switch in Workspace tools.
2. **Built:** the item reader for items that have a task.
3. **Built:** the stream shell is the default. The thirteen browser checks that read the classic desk, the
   drawer's tabs, the docked queue or the icon rail were moved to the stream shell in the same change.
4. **Built, with the owner's yes:** the classic shell is retired (see "One desk"). `Desk.tsx`, `MorningBrief.tsx`
   and `CatchUp.tsx` are deleted; what the stream desk read from them is in `deskFacts.ts`.
5. **Partly built:** the employee page and the older screens. `stream-pages.css` maps the older pages' variables
   onto the stream palette, so Dashboard, People, Wiki, Settings, Plans and Team work share its ink, surfaces,
   pill buttons and larger type without being rewritten. The conversation is a centred column with plain
   assistant text, the owner's words in a soft bubble, and the message box as one rounded card; the closed Tools
   strip takes no space. The page header and the work list lead with the role. A long draft in the conversation
   shows its first lines and "Show the whole draft", and follows Collapse all and Expand all; the full-screen
   reader still shows it whole. Boxes are one deep: a page wrapped in one card loses the wrapper, a sub-section
   inside a card is set off by a line, a short note inside a card is a soft grey panel, and a form group keeps its
   label without a frame.

   The conversation was then made one window to read, not a control panel (owner, 2026-12-04). A result in the
   thread is its title and status, the draft's first lines, and the next step: Approve, Ask for changes, Open
   (the full-screen reader) and More. Sources, sharing, receipts, costs, task tools, copy and download are behind
   More; nothing was removed. The toolbar is one row: the conversation picker, the role's own action, and a ⋯ menu
   with New conversation, Context and settings, How replies work and Collapse all. The "needs you" strip is not
   shown on the conversation (running work still is). A finished reply's details are one quiet line under it.
   Which task a message is about is a chip inside the message box, which also says when replies are off. A long
   request the app wrote shows two lines.

   A second pass the same day moved the conversation's controls into the page header and gave the employee a
   third view. The header reads role, then name · conversation (the picker, so a recurring conversation reads
   "Morning round (recurring)" instead of "Recurring: Morning round"), then **Stats | Chat | Work**, the role's
   action and ⋯. Chat is the default: choosing an employee opens Chat at the newest message, never Work or a
   saved scroll position. Stats is the employee's dashboard with a row of counts first (working on now, waiting
   on you, queued, done this week, approved results) above the role's own KPIs. The message box is drawn like
   Claude's: one line that grows, + on the left, the task context as plain text and a round arrow to send; when
   replies are off the placeholder says so. A result card puts the next step above the draft's preview and its
   fold buttons stand out as pills.

   The work queue keeps only what can be acted on now: under Everyone each item carries its role as a coloured
   tag; an optional draft can be dismissed from the queue (and shown again from a link), which does not change
   the draft; Reorder is gone because the grip drags, and Alt+Up and Alt+Down move an item from the keyboard; the
   "Just done" list and empty sections are not shown.
6. Display fonts. The mockups used Bricolage Grotesque and Figtree; adding font packages is a separate reviewed
   change.

## Consequences

- There is one shell to build on and to check.
- A saved link's `workPanel` (the drawer's tab) is ignored, and the browser's saved queue width and open state are
  no longer read.
- The desk no longer shows the conversation, so a reply that arrives while the owner is on the desk is seen as a
  waiting item or in the sidebar's status line, not as a message.
- A role-named employee has the same text for name and title; code that prints "name · role" must use
  `employeeLabel`.
