# 0207. Ranked goals, a New goal dialog, a notification menu and a results page

Status: Accepted 2026-12-07, from the owner's review of the business-first desk: "Open the goal" led somewhere that
made no sense; goals "should be very clearly placed for the user to see and manage whenever they want … allow the
user to prioritize it — 1, 2, 3, 4 — so work is allocated towards the highest priority"; the work queue's "+" should
be a dialog, not a big page with a small box; the bell should be a dropdown with history and unread marked; and the
overview's purpose was unclear. Changes [ADR 0204](0204-the-business-first-desk.md) (the goal under the numbers) and
the Home overview of [ADR 0199](0199-the-stream-desk-and-item-reader.md).

## Decision

### Goals are the owner's, ranked, and every employee reads them

- **Core keeps the goals** (`co_goals`, `CompanyGoal`): a sentence of up to 200 characters, a rank, and a state
  (active, done or dropped). At most five are active. Commands: `goal.add` (with an optional place, default last),
  `goal.edit`, `goal.move` (to a place; the others close up), `goal.close` (done or dropped; those below move up) and
  `goal.reopen` (back at the bottom). Each is version-checked and recorded as an event. Core knows nothing about any
  role.
- **"Work is allocated towards the highest priority"** is done through what employees read: every work packet
  (`CompanyContext.Goals`) carries the active goals in order, and the instructions say to put effort into the
  highest-ranked goal the work can serve and to say which goal an offer serves. The packet takes the goals as they are
  when the work is prepared; changing the order never invalidates prepared work. Goals are direction, never
  permission: they start, queue, approve and spend nothing.
- **The desk shows them first**, under the headline: numbered rows with move up, move down, reword, mark reached and
  drop, and "Add a goal"; the first row is tagged "Top priority". The owner never has to know that "1" means most
  important: buttons and choices say "top goal", "Top priority", "Second" and so on. Earlier goals fold into one line
  with "Bring it back". While the list is empty, a role's own goal (Marketing's goal ladder, through the existing
  `deskGoal` slot) is offered under "Suggested by Marketing": its first sentence as the goal, the rest behind "Why this
  goal", and "Make it my top goal" or "Not now" (remembered in the browser until the role's goal changes). The goal line
  and its "Open the goal" button leave the numbers panel.

### New goal is a dialog

The work queue's "+" and the desk's "New goal" open a dialog over the current page: a large field, examples, and
"How important is it?" (1 down to last). "Add goal" saves it. The one-off first-draft flow (GoalStart) that "+" used to
reach by sending the owner to the overview is one button away in the same dialog ("Get a one-off draft instead"), with
its costs and consent as before.

### The bell opens a notification menu

The bell opens a dropdown of the latest alerts, newest first: unread ones are tinted with a dot and bold. Opening one
marks it read and goes to its place. "Mark all as read" (`notification.read-all`, for the signed-in member only)
clears the count; "Show older" pages back. The full inbox page, with its unread filter and email settings, stays one
click away ("Full inbox and email settings").

### The overview becomes Results and requests

With a desk, the page that was "Overview" is "Results and requests: everything your team made", with one line on what
it is for. It keeps the employee's note (some flows and the "start on the overview" setting land here), each role's
own cards, saved results with search, open requests, activity and costs, and the team. The outcome box and the idle
"What's next?" card leave it: the New goal dialog holds them. A one-off draft that is mid-run, or saved and not
finished, still shows there with "Continue my work", and the dialog reopens on a draft the owner began typing. A
company without a desk keeps its first-run Home as before.

## Consequences

- An owner can see and reorder what the team aims at from the first screen, and the order reaches the next piece of
  work each employee does.
- The ranking steers the model's choices; it is not a scheduler. A job already queued keeps its place in the queue.
- Nothing is removed: the role's goal ladder is still where it was, the full inbox is one click from the bell, and the
  overview's contents are on the results page or the desk.

## Not decided here

- Tagging each task with the goal it serves, and showing progress per goal.
- Ordering the work queue itself by goal.
