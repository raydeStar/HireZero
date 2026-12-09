import { useState, type CSSProperties } from "react";
import { ArrowDown, ArrowRight, Check, Clock, LayoutDashboard, Plus } from "lucide-react";
import type { Employee, Event, Snapshot, Work } from "./api";
import { workGroups, workState, workTitle, type Need } from "./Cockpit";
import type { ConversationDraft } from "./CompanyConversation";
import { DeskBusinessPanel } from "./NumbersPanel";
import { deskBusiness, isDecision, splitNeeds, waitingDays } from "./deskBusiness";
import { deskThread, doneSince } from "./deskFacts";
import { EmployeeAvatar } from "./EmployeeAvatar";
import { roleName } from "./labels";
import { useMemberAccess } from "./MemberAccess";
import { PlanCard } from "./PlanCard";
import { weekLabel } from "./StatCharts";
import { leadEmployee } from "./TeamNote";
import { AskCard } from "./AskCard";
import { GoalsPanel } from "./Goals";
import { useNow } from "./time";
import { deskFactsLine, deskHeadline, employeeLabel, needVoice } from "./voice";
import { deskGoal, homeActions, homeCards, noteLines, roleIdentity } from "../roles/company";

function greeting(now: number) {
  const hour = new Date(now).getHours();
  return hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
}

const emptyDraft: ConversationDraft = {
  body: "",
  skill: "chat",
  brief: {},
  evidence: [],
  recipient: "",
  delivery: "send",
};

const dayLabel = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
const dayCount = (count: number) => (count === 1 ? "1 day" : `${count} days`);
const things = (count: number) => (count === 1 ? "1 thing" : `${count} things`);

// The stream desk (docs/adr/0199-the-stream-desk-and-item-reader.md), business first
// (docs/adr/0204-the-business-first-desk.md): one column that reads top to bottom as the company's numbers, the one
// thing to decide today, the team, the rest of what waits and what was done. The conversation is not embedded here;
// the message box carries what the owner writes into that employee's conversation, where it is sent.
export function StreamDesk({
  snapshot,
  needs,
  snoozed = 0,
  needsError,
  needsLoading,
  onRetryNeeds,
  busy,
  updateDraft,
  run,
  refresh,
  onOpenWork,
  onOpenNeed,
  onOpenConversation,
  onOverview,
  onNewOutcome,
  onDashboard,
}: {
  snapshot: Snapshot;
  events: Event[];
  needs: Need[];
  // How many waiting items the owner hid until a later day.
  snoozed?: number;
  needsError: string;
  needsLoading?: boolean;
  onRetryNeeds?: () => void;
  busy: boolean;
  updateDraft: (scope: string, update: (current: ConversationDraft | undefined) => ConversationDraft) => void;
  run: (action: string, fields: Record<string, unknown>) => Promise<unknown>;
  refresh: () => Promise<void>;
  onOpenWork: (task: Work) => void;
  onOpenNeed: (need: Need) => void;
  onOpenConversation: (employeeId: string, threadId: string) => void;
  onOverview: () => void;
  onNewOutcome?: () => void;
  // Opens that employee's Stats page, where every chart of their numbers is.
  onDashboard: (employeeId: string) => void;
}) {
  const now = useNow(60_000);
  const { canWork, canManage } = useMemberAccess();
  const d = snapshot.data;
  const active = d.employees.filter((e) => e.state === "active");
  const lead = leadEmployee(snapshot)!;
  const [who, setWho] = useState("");
  const [message, setMessage] = useState("");
  const [showReading, setShowReading] = useState(false);
  const [markError, setMarkError] = useState("");
  // What "Not today" hid in this visit, so it can be brought straight back.
  const [hidden, setHidden] = useState<{ need: Need; version: number }[]>([]);
  const recipient = active.find((e) => e.id === who) ?? lead;
  const label = (e: Employee) => employeeLabel(e.name, e.roleTitle || roleName(d.roles, e.roleId));
  const waiting = needsError ? [] : needs;
  const plans = d.sealedPlans ?? [];
  const running = d.tasks.filter((t) => (workGroups.progress as readonly string[]).includes(workState(snapshot, t)));
  const queued = d.tasks.filter(
    (t) => t.kind !== "conversation" && (workGroups.next as readonly string[]).includes(workState(snapshot, t)),
  );
  const done = doneSince(snapshot, now);
  const touched = (need: Need) => (need.taskId ? d.taskTimes?.[need.taskId]?.updated : undefined);
  const queue = splitNeeds(waiting);
  const decisions = queue.lead ? queue.after.length + 1 : 0;
  const business = deskBusiness(snapshot, now, lead.id);
  const numbersOf = business && d.employees.find((e) => e.id === business.employeeId);
  const headline = business?.numbers[0];

  // Today in one line (docs/adr/0206-today-in-one-line.md): how many decisions wait (docs/adr/0208), with a way
  // straight to them, then the facts under it. Whether the numbers are up to date is said in the numbers panel, next to the way to add them.
  const needsLine = needsError
    ? "I couldn't check what needs you."
    : needsLoading && !waiting.length
      ? "Checking what needs you…"
      : deskHeadline(decisions, queue.reading.length);
  const factsLine = deskFactsLine({
    working: active.filter((e) => running.some((t) => t.employeeId === e.id)).map((e) => label(e).lead),
    queued: queued.length,
    number: headline?.latest && {
      name: headline.name,
      value: headline.latest.value,
      week: weekLabel(headline.latest.week),
      change:
        headline.previous !== undefined && !business?.quiet ? headline.latest.value - headline.previous : undefined,
    },
  });

  function talkTo(employee: Employee, body?: string) {
    const thread = deskThread(snapshot, employee);
    if (!thread) return;
    if (body !== undefined)
      updateDraft(employee.id + ":" + thread, (previous) => ({
        ...(previous ?? emptyDraft),
        body,
        reviseTaskId: undefined,
        pinned: undefined,
      }));
    onOpenConversation(employee.id, thread);
  }

  // "Not today": the owner's own snooze, saved with the item (owner.mark), until tomorrow. Nothing is decided.
  async function notToday(need: Need) {
    const tomorrow = new Date(now + 24 * 60 * 60_000);
    const until = [tomorrow.getFullYear(), tomorrow.getMonth() + 1, tomorrow.getDate()]
      .map((part) => String(part).padStart(2, "0"))
      .join("-");
    setMarkError("");
    try {
      const mark = (await run("owner.mark", {
        id: need.key,
        expectedVersion: need.markVersion ?? 0,
        decision: need.priority || "normal",
        body: until,
      })) as { version?: number } | undefined;
      if (mark?.version)
        setHidden((list) => [...list.filter((h) => h.need.key !== need.key), { need, version: mark.version! }]);
    } catch (failure) {
      setMarkError((failure as Error).message);
    }
  }

  async function bringBack(entry: { need: Need; version: number }) {
    setMarkError("");
    try {
      await run("owner.mark", {
        id: entry.need.key,
        expectedVersion: entry.version,
        decision: entry.need.priority || "normal",
        body: "",
      });
      setHidden((list) => list.filter((h) => h.need.key !== entry.need.key));
    } catch (failure) {
      setMarkError((failure as Error).message);
    }
  }

  const cardProps = {
    snapshot,
    refresh,
    openWork: onOpenWork,
    openChat: (e: Employee) => talkTo(e),
    openOverview: onOverview,
    placement: "chat" as const,
    threadId: deskThread(snapshot, lead) ?? "",
    onAnswer: (question: string) => talkTo(lead, `About your question ("${question}"): `),
    onRevise: (_taskId: string, opening: string) => talkTo(lead, opening),
  };

  const hueOf = (employee?: Employee) => {
    const hue = roleIdentity(employee?.roleId)?.hue;
    return hue === undefined ? undefined : ({ "--hz-hue": String(hue) } as CSSProperties);
  };

  // `place` is the decision's place in the desk's count ("1 of 2"); reads and close-outs have none.
  function item(need: Need, first: boolean, place?: string) {
    const employee = d.employees.find((e) => e.id === need.employeeId);
    const plan = need.kind === "sealed-plan" ? plans.find((p) => p.id === need.targetId) : undefined;
    if (plan) return <PlanCard key={need.key} hero={first} snapshot={snapshot} plan={plan} busy={busy} run={run} />;
    const voice = needVoice(need);
    // Work the employee offered is answered here: its whole content is the question and the steps (ADR 0205).
    const ask =
      need.kind === "ask" ? (d.asks ?? []).find((a) => a.id === need.targetId && a.state === "open") : undefined;
    const named = employee ? label(employee) : undefined;
    // Several items can read the same ("My morning round is ready"); the day each was last touched tells them apart.
    const at = touched(need);
    const waited = waitingDays(at, now);
    const when = at ? dayLabel(at) + (waited ? ` · waiting ${dayCount(waited)}` : "") : undefined;
    const face = employee ? (
      <EmployeeAvatar name={employee.name} roleId={employee.roleId} />
    ) : (
      <span className="co-avatar co-avatar-company" aria-hidden="true">
        {(d.business?.name || "H")[0]}
      </span>
    );
    if (first)
      return (
        <article className="hz-lead" key={need.key} style={hueOf(employee)} aria-label="Most important now">
          <header className="hz-lead-strip">
            <span className="hz-eyebrow">{place ? `Decision ${place}` : "Your one thing today"}</span>
            {at && <span>{waited ? `Asked ${dayLabel(at)} · waiting ${dayCount(waited)}` : "Asked today"}</span>}
          </header>
          <div className="hz-lead-body">
            <div className="hz-who">
              {face}
              <span>
                <b>{named?.lead ?? d.business?.name ?? "Your company"}</b>
                {named?.also && <small>{named.also}</small>}
              </span>
            </div>
            <h3 className="hz-lead-say">{voice.say}</h3>
            {voice.more && <p>{voice.more}</p>}
            {ask && <AskCard ask={ask} canWork={canWork} busy={busy} run={run} heading={false} />}
            <div className="hz-actions">
              {!ask && (
                <button className="hz-button hz-button-strong" onClick={() => onOpenNeed(need)}>
                  {voice.open}
                </button>
              )}
              {employee && deskThread(snapshot, employee) && (
                <button className="hz-button" onClick={() => talkTo(employee)}>
                  Talk to {named?.also ?? named?.lead} about it
                </button>
              )}
              {canWork && waiting.length > 1 && (
                <button
                  className="hz-link"
                  disabled={busy}
                  title="Hides this until tomorrow and shows the next item. Nothing is decided."
                  onClick={() => void notToday(need)}
                >
                  Not today
                </button>
              )}
            </div>
            {markError && (
              <p className="hz-meta" role="alert">
                {markError}
              </p>
            )}
          </div>
        </article>
      );
    return (
      <article className="hz-item" key={need.key} style={hueOf(employee)}>
        {face}
        <button className="hz-item-text" onClick={() => onOpenNeed(need)}>
          {voice.say}
          {(place || when) && <small>{[place && `Decision ${place}`, when].filter(Boolean).join(" · ")}</small>}
        </button>
        <button className="hz-button" onClick={() => onOpenNeed(need)}>
          {voice.open}
        </button>
      </article>
    );
  }

  // One line per employee, in their own words: what they are doing, what they wait on, or what is next.
  function teamRow(employee: Employee) {
    const named = label(employee);
    const mine = (t: Work) => t.employeeId === employee.id;
    const doing = running.filter((t) => mine(t) && t.kind !== "conversation")[0];
    const next = queued.filter(mine);
    const asks = waiting.filter((n) => n.employeeId === employee.id && isDecision(n)).length;
    const [tone, state, words] = doing
      ? [
          "on",
          "Working",
          `Working on now: ${workTitle(snapshot, doing)}.` + (next.length ? ` ${next.length} more queued.` : ""),
        ]
      : asks
        ? [
            "warn",
            "Waiting on you",
            `I'm waiting on you for ${things(asks)}.` +
              (next.length ? ` Up next: ${workTitle(snapshot, next[0]!)}.` : ""),
          ]
        : next.length
          ? ["quiet", "Queued", `Up next: ${workTitle(snapshot, next[0]!)}.`]
          : ["quiet", "Nothing queued", "Nothing is on my list. Send me a task any time."];
    return (
      <div className="hz-team-row" key={employee.id} style={hueOf(employee)}>
        <div className="hz-team-who">
          <EmployeeAvatar name={employee.name} roleId={employee.roleId} />
          <span>
            <b>{named.lead}</b>
            {named.also && <small>{named.also}</small>}
          </span>
        </div>
        <div>
          <span className={"hz-badge hz-badge-" + tone}>{state}</span>
        </div>
        <div className="hz-team-words">
          <p>{words}</p>
          <ul className="hz-team-notes">
            {noteLines(d.roles).map(({ roleId, Line }) => (
              <Line key={roleId} snapshot={snapshot} employee={employee} />
            ))}
          </ul>
        </div>
        <button className="hz-button" disabled={!deskThread(snapshot, employee)} onClick={() => talkTo(employee)}>
          Give {named.lead} a task
        </button>
      </div>
    );
  }

  const reads = queue.reading.filter((n) => n.kind === "review").length;
  const readingDays = queue.reading.flatMap((n) => (touched(n) ? [Date.parse(touched(n)!)] : [])).sort((a, b) => a - b);
  const readingSpan =
    readingDays.length > 1
      ? ` from ${dayLabel(new Date(readingDays[0]!).toISOString())} to ${dayLabel(new Date(readingDays.at(-1)!).toISOString())}`
      : "";
  // The headline's "See them": straight to the decisions it counted.
  function seeDecisions() {
    const list = document.getElementById("hz-decisions");
    list?.scrollIntoView({ behavior: "smooth", block: "start" });
    list?.focus({ preventScroll: true });
  }
  const working = active.filter((e) => running.some((t) => t.employeeId === e.id)).length;
  // Only what is still hidden: an item that came back on its own is in the queue again.
  const back = hidden.filter((h) => !waiting.some((n) => n.key === h.need.key));

  return (
    <div className="hz-desk">
      <div className="hz-desk-head">
        <p className="hz-eyebrow">
          {new Date(now).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}
        </p>
        <h2 className="hz-display">
          {greeting(now)}. {needsLine}
          {decisions > 0 && !needsError && (
            <button className="hz-button hz-see-decisions" onClick={seeDecisions}>
              See {decisions === 1 ? "it" : "them"} <ArrowDown size={16} aria-hidden="true" />
            </button>
          )}
        </h2>
        {needsError ? (
          <p className="hz-muted" role="status">
            {needsError} Your saved work is kept.{" "}
            {onRetryNeeds && (
              <button className="hz-link" onClick={onRetryNeeds}>
                Try again
              </button>
            )}
          </p>
        ) : (
          <p className="hz-muted hz-desk-facts">{factsLine}</p>
        )}
      </div>

      <GoalsPanel
        snapshot={snapshot}
        canManage={canManage && !!onNewOutcome}
        busy={busy}
        run={run}
        suggestion={(() => {
          const text = numbersOf ? deskGoal(snapshot, numbersOf.id) : deskGoal(snapshot, lead.id);
          return text ? { who: label(numbersOf || lead).lead, text } : undefined;
        })()}
        onNew={() => onNewOutcome?.()}
      />

      {business && numbersOf && (
        <DeskBusinessPanel
          business={business}
          readings={(d.readings ?? []).filter((r) => r.employeeId === numbersOf.id)}
          who={label(numbersOf).lead}
          hue={roleIdentity(numbersOf.roleId)?.hue}
          now={now}
          canWork={canWork}
          busy={busy}
          run={run}
          onCharts={() => onDashboard(numbersOf.id)}
        />
      )}

      {(queue.lead || snoozed > 0 || back.length > 0) && (
        <div id="hz-decisions" className="hz-decisions" tabIndex={-1} aria-label="Decisions waiting on you">
          {decisions > 0 && (
            <header className="hz-decisions-head">
              <h3>{decisions === 1 ? "1 decision" : `${decisions} decisions`}</h3>
              {decisions > 1 && <span className="hz-meta">Most important first</span>}
            </header>
          )}
          {queue.lead && item(queue.lead, true, `1 of ${decisions}`)}
          {(queue.after.length > 0 || snoozed > 0 || back.length > 0) && (
            <section className="hz-panel" aria-label={queue.after.length ? "More decisions" : "Hidden for now"}>
              {!queue.after.length && (
                <header className="hz-panel-head">
                  <h3>Hidden for now</h3>
                </header>
              )}
              {queue.after.map((need, i) => item(need, false, `${i + 2} of ${decisions}`))}
              {back.map((entry) => (
                <div className="hz-older" key={entry.need.key}>
                  <p>
                    <b>Hidden until tomorrow:</b> {needVoice(entry.need).say}
                  </p>
                  <button className="hz-button" disabled={busy} onClick={() => void bringBack(entry)}>
                    Bring it back
                  </button>
                </div>
              ))}
              {snoozed > back.length && (
                <p className="hz-panel-note">
                  {snoozed - back.length === 1
                    ? "1 more item is hidden until a later day."
                    : `${snoozed - back.length} more items are hidden until a later day.`}{" "}
                  It returns on its day.
                </p>
              )}
            </section>
          )}
        </div>
      )}

      <section className="hz-panel hz-team" aria-label="Your team">
        <header className="hz-panel-head">
          <h3>Your team</h3>
          <span className="hz-meta">
            {working} of {active.length} working now
          </span>
        </header>
        {active.map(teamRow)}
        <p className="hz-panel-note">
          An employee comes to you with questions and finished work. You can send a task at any time.
        </p>
      </section>

      {queue.reading.length > 0 && (
        <section className="hz-panel" aria-label="To read and close out">
          <header className="hz-panel-head">
            <h3>To read and close out</h3>
            <span className="hz-meta">No decision needed</span>
          </header>
          <div className="hz-older">
            <p>
              <b>{queue.reading.length === 1 ? "1 item" : `${queue.reading.length} items`}</b>
              {readingSpan}: {reads} to read, {queue.reading.length - reads} to close out.
            </p>
            <button className="hz-button" aria-expanded={showReading} onClick={() => setShowReading(!showReading)}>
              {showReading ? "Hide them" : "See them"}
            </button>
          </div>
          {showReading && queue.reading.map((need) => item(need, false))}
        </section>
      )}

      {(running.length > 0 || queued.length > 0) && (
        <section className="hz-panel" aria-label="Work queue">
          <header className="hz-panel-head">
            <h3>Work queue</h3>
            <span className="hz-meta">
              {running.length} running · {queued.length} queued
            </span>
          </header>
          {!!running.length && (
            <div role="group" aria-label="Working on">
              <p className="hz-eyebrow hz-panel-sub">Working on now</p>
              {running.map((task) => (
                <button className="hz-line" key={task.id} onClick={() => onOpenWork(task)}>
                  <span className="hz-pulse" aria-hidden="true" />
                  {workTitle(snapshot, task)}
                  <ArrowRight size={16} aria-hidden="true" />
                </button>
              ))}
            </div>
          )}
          {!!queued.length && (
            <div role="group" aria-label="Up next">
              <p className="hz-eyebrow hz-panel-sub">Up next</p>
              {queued.slice(0, 4).map((task) => (
                <button className="hz-line" key={task.id} onClick={() => onOpenWork(task)}>
                  <Clock size={16} aria-hidden="true" />
                  {workTitle(snapshot, task)}
                </button>
              ))}
              {queued.length > 4 && <p className="hz-line hz-muted">and {queued.length - 4} more in the work queue</p>}
            </div>
          )}
        </section>
      )}

      {!!done.length && (
        <section className="hz-panel" aria-label="Done since yesterday">
          <header className="hz-panel-head">
            <h3>Done since yesterday</h3>
            <span className="hz-meta">{done.length === 1 ? "1 result" : `${done.length} results`}</span>
          </header>
          {done.slice(0, 4).map((entry) =>
            entry.task ? (
              <button className="hz-line" key={entry.id} onClick={() => onOpenWork(entry.task)}>
                <Check size={16} aria-hidden="true" />
                {entry.title}
                <small>{entry.outcome}</small>
              </button>
            ) : (
              <p className="hz-line" key={entry.id}>
                <Check size={16} aria-hidden="true" />
                {entry.title}
                <small>{entry.outcome}</small>
              </p>
            ),
          )}
        </section>
      )}

      <form
        className="hz-composer"
        onSubmit={(event) => {
          event.preventDefault();
          if (message.trim()) talkTo(recipient, message.trim());
        }}
      >
        <label className="hz-hidden" htmlFor="hz-desk-message">
          Message your team
        </label>
        <textarea
          id="hz-desk-message"
          rows={2}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          placeholder={`Tell ${label(recipient).lead} what you want next`}
        />
        <div className="hz-composer-foot">
          {active.length > 1 && (
            <select aria-label="Who to tell" value={recipient.id} onChange={(event) => setWho(event.target.value)}>
              {active.map((e) => (
                <option key={e.id} value={e.id}>
                  To {label(e).lead}
                  {label(e).also ? ` (${label(e).also})` : ""}
                </option>
              ))}
            </select>
          )}
          <span className="hz-muted">Opens the conversation with your message ready to send.</span>
          <button className="hz-button hz-button-strong" type="submit" disabled={!message.trim()}>
            Continue
          </button>
        </div>
      </form>

      <div className="hz-tools">
        {homeActions(d.roles).map(({ roleId, Action }) => (
          <Action key={roleId} {...cardProps} />
        ))}
        {onNewOutcome && (
          <button className="hz-button" onClick={onNewOutcome} title="Add a goal for your team to aim at">
            <Plus size={16} aria-hidden="true" /> New goal
          </button>
        )}
        <button className="hz-button" onClick={onOverview} title="Everything your team made, and requests still open">
          <LayoutDashboard size={16} aria-hidden="true" /> Results and requests
        </button>
      </div>

      {/* Each role's own cards (a round to read, numbers to enter) keep their place below the stream. */}
      <div className="hz-role-cards">
        {homeCards(d.roles, "home-lead").map(({ roleId, Card }) => (
          <Card key={roleId} {...cardProps} />
        ))}
        {homeCards(d.roles).map(({ roleId, Card }) => (
          <Card key={"card:" + roleId} {...cardProps} />
        ))}
      </div>
    </div>
  );
}
