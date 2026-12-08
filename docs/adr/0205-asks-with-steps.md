# 0205. Asks with steps

Status: Accepted 2026-12-07, when the owner said "build it" to the first item
[ADR 0204](0204-the-business-first-desk.md) left open. The owner's words for it: an employee should be "a solutions
oriented person. 'May I change the website to optimize for seo?' (one sentence) then 'I will do A B C D E' -- user can
ask it to change on the items which are clearly listed, then hit go, or just hit go." The owner also asked that the
steps be the cards that end up on the work queue, and for a small x to drop one step that is easy to undo.
Follows the pattern of [ADR 0201](0201-stats-changes-from-the-conversation.md): a reply ends with a few lines from a
closed list, Core turns them into a card, and nothing changes until the owner says yes.

## Context

An employee could answer, and could hand in work that was asked for. It could not come to the owner with work of its
own. A shift round ends in a report the owner has to read to find what is being proposed, and "your report is ready"
says nothing about what the employee wants to do. The owner wants a coworker who asks one clear question, lists what it
would do, and waits.

## Decision

### An ask is a Core record

`CompanyAsk`: who asks, the conversation it belongs to, the reply it came after, **one question**, **up to five
steps**, and a state (open, queued, declined, replaced). A step has its words, the employee's original words once the
owner changed them, and whether it is left out. Core knows nothing about what the steps are about.

### An employee raises one by ending a reply with lines

A private reply, or a shift round's report, may end with:

```
[ask: May I make the site easier to find in search?]
[step: Rewrite the home page title and description]
[step: Add a plain-language page for each product]
```

- Core removes the lines from the text the owner reads. A reply that was only the ask is saved as its question.
- An ask needs its question and at least one step. Lines longer than 200 characters, empty lines and repeats are left
  out; steps past the fifth are dropped; a list number in front of a step is removed.
- A newer ask in the same conversation replaces an open one.
- The employee is told how to do this in one short instruction: offer work it sees worth doing, or when the owner asks
  what it would do next; at most one; none when the owner only wants an answer. A round is told most rounds need none.
- The company conversation, a meeting turn and a revision never raise an ask.

### A role opts in by naming the skill a step becomes

Core must queue each kept step as some skill, and only the role knows which of its skills takes plain words. A skill
marked `AskStep` in the manifest is that skill. A role with no such skill is never told about asks and its replies are
not read for them. Marketing marks its draft-from-a-goal skill. Other roles opt in the same way, in their own module.

### The owner changes the list, then one yes queues it

Three commands, each bound to the ask's version, each needing an approver or owner:

- `ask.step`: reword a step, leave it out, or put it back. A step put back keeps its place. Rewording a step back to
  the employee's words forgets the change. Only the ask changes.
- `ask.approve`: **each kept step becomes one queued task** for that employee, in order, in the ask's conversation.
  All of them or none: if the employee's queue has no room for every kept step, nothing is added. With every step left
  out there is nothing to approve.
- `ask.decline`: nothing was queued and nothing is.

**Yes means "put this on the work queue", exactly as if the owner had assigned each step.** It grants nothing else.
Starting a queued task, its spend limit, its review and anything it would publish follow the rules they already had.
A company whose model runs need a prepared packet and a spend limit still gets them for each task.

### Where the owner sees it

- **On the desk**, an open ask is the first waiting item, so it is "your one thing today" unless the owner moved it.
  The lead card shows the question as its headline and the steps under "I will", each with Change and a small ×; steps
  left out are listed under them with Put back. The button says what it does: "Add 3 steps to the work queue".
  "No thanks" declines. This is the one item the desk answers in place: ADR 0199's "a button on the desk only opens"
  stands for everything else, because an ask's whole content is the question and the steps already shown.
- **In the conversation**, the same card sits after the reply that offered it. Once answered it is one line:
  "2 steps added to my work queue; 1 left out."
- **In the work queue**, a task that came from an ask is named by its step's words, not by its skill, so the cards are
  the steps the owner kept.
- A second open ask on the desk is a row that opens its conversation at the card.

## Consequences

- The employee can start a piece of work with a question, and the owner can shape it without writing a brief.
- The owner's edits are saved on the ask, so another approver sees the same list, and the record shows what the
  employee offered and what was accepted.
- Every reply by an opted-in role carries about 400 more bytes of instructions.
- The schema gains one step (`co_asks`). A company opened by this build cannot be opened by an older one, as with
  every earlier schema step: back up before installing.
- An ask can be offered when the owner only wanted an answer. The instruction asks for restraint; "No thanks" is one
  click, and a newer ask replaces an open one, so they do not pile up.

## Not decided here

- **One yes that also starts the work.** Today yes queues; a company that reviews each run still reviews each run.
  Letting an approved ask carry a spend limit for its steps is a change to what the owner authorizes and needs its own
  decision.
- **A shift round's jobs as an ask.** Marketing's round still lists its jobs for the day in its report, with its own
  Do it button. Moving those onto asks would make the round the main source of them.
- **Adding a step** the employee did not offer, reordering steps, and steps for more than one employee.
- **Why this, why now**: a line of reasoning or evidence shown with the ask.
- Developer, Support and the other roles have not opted in.
