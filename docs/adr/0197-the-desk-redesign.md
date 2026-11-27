# 0197. The desk redesign

Status: Accepted 2026-11-27, when the owner asked for every item to be built; see "Delivered" below. Date: 2026-11-26. Builds on [ADR 0188](0188-employee-workspace-and-work-queue.md) and prepares
the screens for [ADR 0194](0194-one-approval-runs-a-sealed-plan.md).

## Context

The owner made an interactive mockup of the workspace (version 4, a fictional design studio with three employees).
The mockup and its artwork are kept outside this repository. It is close to how the owner wants HireZero to look and
feel, and it differs a lot from today's screens.

The mockup's structure already matches the current workspace (ADR 0188):
- a team list where each employee has a menu they can customize;
- a reorderable work queue (In progress, Up next, Needs you, Just done);
- the company and employee dashboards, the wiki and the shift schedule.

The differences are the desk, the task drawer, how employees come across, and the visual style. The mockup shows
only the happy path. It also links many tools out to "the live app" rather than drawing them.

**The mockup is the direction, not a cut list.** Every feature the app has today keeps a home. Where the mockup
does not show a feature, this ADR says where it goes.

## Decision

### Principles

- **The employee speaks first.** Opening the app shows what the team noticed and what needs a decision, not an empty
  chat.
- **One decision per card.** A proposal card says what one yes will do, and the yes is the main button.
- **Evidence is one click away, never in the way.** Sources, numbers and history live in tabs, not in the card.
- **Nothing is lost.** Every current screen is reachable from the menu, Workspace tools or search.

### Visual system

- **Type:** Inter for interface text, Instrument Serif for page titles and card headlines. Both are self-hosted, with
  their OFL licenses committed beside them.
- **Color and shape:**
  - a light, quiet base;
  - one deep hero color for the employee's lead card;
  - a color per employee for their avatar and accents;
  - state chips (Needs review, In progress, Queued, Waiting, Ready, Declined).
- **Employees are people:**
  - each has a name (chosen at hiring, with a suggested default), a role title, a department, an illustration and a
    color;
  - "Marketing partner" becomes "Chip · Growth marketer";
  - role illustrations are new artwork in the repository, with no third-party characters.
- **Short task IDs:** a per-company sequence (HZ-104) replaces raw IDs in the interface. Raw IDs stay in History and the
  audit log.
- The theme toggle stays, and dark mode gets the same tokens.

### Screens, current to new

| Today | In the redesign |
| --- | --- |
| Company Desk: a chat with an Overview toggle and Start shift | **Morning desk.** Greeting and summary line. A hero card for the most important decision, with "Review" and "Ask <name>". The company scorecard. "Done since yesterday" (results and decisions, so it does not repeat the queue). A message box for the hero's employee, or company chat. |
| Company conversations | The desk's message box with no employee selected, and "Company chat" in Workspace tools. |
| Employee conversation | **Employee page.** Name, role and Settings. The conversation with inline proposal cards. A **Task context** picker above the message box. |
| Work card / task window (Work.tsx, ConversationJob) | **Task drawer** with four tabs. **Chat** is the task conversation, with the revision diff from ADR 0189. **Proposal** shows the proposed work, the draft, the success measure, then Approve, Request changes and Decline. **Evidence** shows sources with timestamps and the wiki pages at proposal time. **History** shows decisions, versions, raw IDs and costs. |
| Team work | **Work**: one list with filters (All, Needs review, In progress, Up next, Ready, Declined). |
| Dashboard and employee dashboard | The same, plus **Behind the number** (goal, previous period, data source, last updated) and Customize. |
| Wiki: business brief, documents, memory | **Company wiki** with tabs for Business brief, Documents and Memory, and a version and verified state on each page. |
| Work queue | Unchanged in behavior. It is restyled, with "Everyone" and per-employee views. |
| Settings hub (Today, Inbox, Departments, Recurring work, Budgets, Usage, Billing, Progress, Members, Integrations, Audit, Companies) | **Workspace tools**: a panel and a Ctrl+K search that open each screen inside the app. The mockup's links to the live app become in-app routes. |
| Role settings | **My role**: the employee's drafted role, what informed it, and Confirm. Model, schedule and new-work settings stay below. |
| Phone | Menu behind ☰, queue behind "Queue", hero card first. Approve works from the hero card. |

### Where each current feature lives

| Feature | Home |
| --- | --- |
| Start or pause a shift, Shift schedule, Recurring work | The employee's menu (Shift schedule) and the queue footer. Recurring work is in Workspace tools. |
| Goal ladder and outcome picker | The employee's Dashboard ("What I'm working toward") and Role settings. |
| Revise from chat, "Change this", stale drafts not offered (ADRs 0189, 0190) | The Task context picker sets the target. Wording detection stays as the fallback. The diff shows in the task drawer's Chat tab. |
| Run preparation, the context review, acknowledgment and Authorize | The Proposal tab, until ADR 0194 replaces them with the plan card. |
| Proposal feedback, vetoes, standing lessons | Request changes, Decline, and the Memory tab of the wiki. |
| Hire an employee, onboarding, retirement | "+" next to Your team. Onboarding keeps its own flow. Retirement goes under the employee's Settings. |
| Inbox and notices | A bell in the top bar, and Workspace tools. |
| Plans, board meetings, delegation | Workspace tools, with plans also shown as cards in the employee chat. |
| Members, access, invitations, companies | Workspace tools, then Company administration. |
| Integrations and connections | Workspace tools, and Connect cards in the chat where an employee needs one. |
| Budgets, usage, billing, token display (ADR 0187) | Workspace tools. A token line on each proposal and in History. |
| Audit log, Progress, cost reconciliation | Workspace tools, and the History tab per task. |
| Sandbox, browser and coding runs | Shown as steps in the task drawer. Their setup stays in Workspace tools. |
| Theme | The account menu (owner name, bottom left). |

### States the mockup does not show, designed in this pass

- **Day one:** no data yet. The hero card asks for a goal or a website, and the employee says what it will look at.
- **Working:** the hero card and the task show live steps after a yes.
- **Stopped or blocked:** says why, with the next action.
- **Uncertain outcome:** what is known, what was checked, and that it was not retried.
- **Request changes:** the revised draft with its diff.
- **No connection:** a Connect card in place of evidence.
- **Errors and slow loads** on every page.

### Ready for the plan card

Under ADR 0194 the hero and Proposal tab become the plan card:
- the problem and evidence;
- the steps;
- the scope;
- estimated tokens and time;
- the end state ("Open a pull request" or "Merge when checks are green");
- one main button worded as the action ("Yes, fix it").

After the yes, milestones arrive in the conversation ("Pull request opened", "Merged", "Stopped at …"). This ADR
leaves room for that but does not depend on it.

### Delivery, in order

1. Visual system: tokens, fonts, employee identity, short IDs, restyled shell and queue.
2. Task drawer with its four tabs, on the existing proposal, evidence and history data.
3. Morning desk with the hero card, scorecard and "Done since yesterday".
4. Workspace tools as in-app routes and Ctrl+K, with every current section reachable.
5. Employee page with the Task context picker. Dashboards get "Behind the number".
6. The missing states, then the phone pass.
7. The plan card and the after-the-yes states, once ADR 0194 is accepted.

## Consequences

- No feature is removed. A browser check lists every current workspace section and fails if any is unreachable
  from the menu, Workspace tools or search.
- Existing browser smokes are updated step by step, not replaced. Each step ends with desktop (1440×1000) and phone
  (375×812) screenshots.
- Employee names, illustrations and short IDs need small core and role changes: a display name and art key per
  employee, and a per-company task sequence. The core still knows no roles.
- The mockup's sample data stays fictional and outside the repository. Fixtures used by checks are new and fictional.

## Delivered

All seven steps are built on the branch, with the review fixes and [ADR 0198](0198-the-role-words-and-scopes-a-plan.md).
Where the build differs from the text above:

- Illustrations belong to the role, not to each employee: every employee of a role shares its artwork. A per-employee
  art key can follow if the owner wants employees of one role to look different.
- Hiring suggests a person's name and job title per role (for example Chip, Growth marketer). The chat onboarding
  still hires under the role's own name, as its tests and copy expect.
- On a phone the team menu keeps its "Team" button rather than ☰; the queue is behind "Queue" and the hero comes first.
- A brand-new company still starts in onboarding and goal start, which ask for a goal and website; the desk appears
  once there is work or a plan.
- The pages that load data already had loading and error states; the audit found none to add.

