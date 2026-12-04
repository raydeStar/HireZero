# 0199. The stream desk and the item reader

Status: Accepted 2026-12-03, when the owner chose the direction from three mockups; built in slices, see "Delivery".
Supersedes the desk layout and the task drawer of [ADR 0197](0197-the-desk-redesign.md). Its principles, its list of
where each feature lives and its approval rules stand.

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

Not built yet. Opening a waiting item will show one screen in place of the four-tab drawer: who it is from, the
question in their words, a "What one yes does" box, the yes button, Evidence and History, and a roomy conversation
scoped to that item. The approval, acknowledgment and uncertain-outcome rules are unchanged; only where they are
drawn moves.

### A small new style sheet, not another layer

The stream shell has its own variables and parts (`web/src/company/stream.css`, all under `.hz-stream`): surfaces
told apart by tone and spacing, not borders; 16px text in two weights; 44px controls. Screens move onto it one at a
time and the older sheets shrink as they do.

## Delivery

1. **Built:** the stream desk, the sidebar, the wording (`voice.ts`, covered by `tests/desk-voice.test.mjs`) and the
   naming change. The shell is switched on from Workspace tools ("Try the new desk") and remembered per browser; the
   classic desk stays the default so the browser checks, which read the classic desk, keep passing.
2. The item reader.
3. The employee page: a full-height conversation.
4. The remaining screens on the new parts; the old sheets and the classic desk removed; the stream becomes the
   default and the browser checks move to it.
5. Display fonts. The mockups used Bricolage Grotesque and Figtree; adding font packages is a separate reviewed
   change.

## Consequences

- Two desks exist until step 4. A fix to one desk's behaviour must be checked on the other.
- The desk no longer shows the conversation, so a reply that arrives while the owner is on the desk is seen as a
  waiting item or in the sidebar's status line, not as a message.
- A role-named employee has the same text for name and title; code that prints "name · role" must use
  `employeeLabel`.
