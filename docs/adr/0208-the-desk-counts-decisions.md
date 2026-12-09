# 0208. The desk counts decisions, and the count leads to them

Status: Accepted 2026-12-09, from the owner's review of the shortened headline: "7 things need you" was ambiguous;
they "need to be directed immediately to where those 7 things are, and they should be important decisions to make."
Changes the count in [ADR 0206](0206-today-in-one-line.md) and the "older items" fold of
[ADR 0204](0204-the-business-first-desk.md); the rest of both stands.

## Context

The headline counted every item on the owner's list (`/company/today`). On a copy of a working company, 7 items were
counted, but only 2 needed a decision: recurring work whose approved scope changed, and proposed changes to company
facts. The other 5 were three results to read and two finished tasks to close out. The items themselves sat below the
goals and the numbers, with nothing in the headline leading to them.

## Decision

- **A decision is something only the owner can settle:** approve or decline (asks, authorizations, plans, schedules,
  context and memory, meetings, publications, runs), pick one of several drafts, connect a tool an employee asked
  for, or resolve work that is paused or whose outcome is unknown. A single result to read, a finished task to close
  out, a changed source to compare (unless work is paused on it) and an expired preparation to clear are not
  decisions. The rule is one pure function (`isDecision`) on the item's kind and detail; the server's list is unchanged.
- **The headline counts decisions only:** "2 decisions need you.", "One decision needs you.", or "No decisions need
  you." when only reading is left; "Nothing needs you right now." when the list is empty. A "See them" button beside it
  scrolls to the decisions and focuses them. The sidebar's Desk count and an employee's "waiting on you" line count
  the same decisions.
- **The decisions sit together under their count:** "2 decisions · Most important first", then each card marked
  "Decision 1 of 2", "Decision 2 of 2", so the number the owner clicked is the number they land on. The owner's "Not
  today" items stay with them. Everything else moves to its own panel, "To read and close out", folded behind "See
  them". It replaces the age-based "older items" fold; nothing is dropped. (A first version kept the earlier "Your one
  thing today" and "Then decide" framings; the owner saw "2" and then "one".)
- **Paused recurring work says what changed.** The server compares the schedule's approved authority with the one it
  would get now, part by part, and lists what differs in plain words (`ReviewChanges`: the company facts, the
  department context, the employee's notes, role or built-in instructions, the pages it checks, the results it works
  from, the AI model, runtime, run limits or prices, the saved script or website job, or the owner who approved it).
  When it cannot be rebuilt at all, the reason is given instead. When nothing it can name differs, it says so plainly:
  "HireZero can't tell which part."

## Not decided here

- Whether a single result's review should ever count, for example when approving it unlocks a publication.
- Moving the decisions above the goals and numbers instead of linking to them.
