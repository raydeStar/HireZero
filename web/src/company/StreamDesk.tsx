import { useState, type CSSProperties } from "react";
import { ArrowRight, Check, Clock, LayoutDashboard, Plus } from "lucide-react";
import type { Employee, Event, Snapshot, Work } from "./api";
import { workGroups, workState, workTitle, type Need } from "./Cockpit";
import type { ConversationDraft } from "./CompanyConversation";
import { deskThread, doneSince, scorecard } from "./deskFacts";
import { EmployeeAvatar } from "./EmployeeAvatar";
import { roleName } from "./labels";
import { PlanCard } from "./PlanCard";
import { leadEmployee } from "./TeamNote";
import { useNow } from "./time";
import { deskHeadline, employeeLabel, needVoice } from "./voice";
import { homeActions, homeCards, roleIdentity } from "../roles/company";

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

// The stream desk (docs/adr/0199-the-stream-desk-and-item-reader.md): one centred column. What waits on the owner is
// a short stream in each employee's own words, the first item as the lead card. The conversation is not embedded
// here; the message box carries what the owner writes into that employee's conversation, where it is sent.
export function StreamDesk({
  snapshot,
  needs,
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
  onDashboard: () => void;
}) {
  const now = useNow(60_000);
  const d = snapshot.data;
  const active = d.employees.filter((e) => e.state === "active");
  const lead = leadEmployee(snapshot)!;
  const [who, setWho] = useState("");
  const [message, setMessage] = useState("");
  const recipient = active.find((e) => e.id === who) ?? lead;
  const label = (e: Employee) => employeeLabel(e.name, e.roleTitle || roleName(d.roles, e.roleId));
  const waiting = needsError ? [] : needs;
  const speakers = new Set(waiting.map((n) => n.employeeId ?? ""));
  const only = speakers.size === 1 ? d.employees.find((e) => e.id === waiting[0]?.employeeId) : undefined;
  const quiet = active.filter((e) => !speakers.has(e.id));
  const plans = d.sealedPlans ?? [];
  const running = d.tasks.filter((t) => (workGroups.progress as readonly string[]).includes(workState(snapshot, t)));
  const queued = d.tasks.filter(
    (t) => t.kind !== "conversation" && (workGroups.next as readonly string[]).includes(workState(snapshot, t)),
  );
  const done = doneSince(snapshot, now);
  const number = scorecard(snapshot)[0];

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

  function item(need: Need, first: boolean) {
    const employee = d.employees.find((e) => e.id === need.employeeId);
    const plan = need.kind === "sealed-plan" ? plans.find((p) => p.id === need.targetId) : undefined;
    if (plan) return <PlanCard key={need.key} hero={first} snapshot={snapshot} plan={plan} busy={busy} run={run} />;
    const voice = needVoice(need);
    const hue = roleIdentity(employee?.roleId)?.hue;
    const style = hue === undefined ? undefined : ({ "--hz-hue": String(hue) } as CSSProperties);
    const named = employee ? label(employee) : undefined;
    // Several items can read the same ("My morning round is ready"); the day each was last touched tells them apart.
    const touched = need.taskId ? d.taskTimes?.[need.taskId]?.updated : undefined;
    const when = touched
      ? new Date(touched).toLocaleDateString(undefined, { month: "short", day: "numeric" })
      : undefined;
    const face = employee ? (
      <EmployeeAvatar name={employee.name} roleId={employee.roleId} />
    ) : (
      <span className="co-avatar co-avatar-company" aria-hidden="true">
        {(d.business?.name || "H")[0]}
      </span>
    );
    if (first)
      return (
        <article className="hz-lead" key={need.key} style={style} aria-label="Most important now">
          <div className="hz-who">
            {face}
            <span>
              <b>{named?.lead ?? d.business?.name ?? "Your company"}</b>
              {named?.also && <small>{named.also}</small>}
            </span>
          </div>
          <h2>{voice.say}</h2>
          {voice.more && <p>{voice.more}</p>}
          <div className="hz-actions">
            <button className="hz-button hz-button-lead" onClick={() => onOpenNeed(need)}>
              {voice.open}
            </button>
            {employee && deskThread(snapshot, employee) && (
              <button className="hz-button hz-button-ghost" onClick={() => talkTo(employee)}>
                Talk to {named?.also ?? named?.lead} about it
              </button>
            )}
          </div>
        </article>
      );
    return (
      <article className="hz-row" key={need.key} style={style}>
        {face}
        <button className="hz-row-text" onClick={() => onOpenNeed(need)}>
          {voice.say}
          {when && <small>{when}</small>}
        </button>
        <button className="hz-button" onClick={() => onOpenNeed(need)}>
          {voice.open}
        </button>
      </article>
    );
  }

  return (
    <div className="hz-desk">
      <div className="hz-desk-head">
        <p className="hz-muted">
          {new Date(now).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}
        </p>
        <h2 className="hz-display">
          {greeting(now)}.{" "}
          {needsError
            ? "I couldn't check what needs you."
            : needsLoading && !waiting.length
              ? "Checking what needs you…"
              : deskHeadline(waiting.length, only ? label(only).lead : undefined)}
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
          !!waiting.length &&
          !!quiet.length && (
            <p className="hz-muted">
              {quiet.map((e) => label(e).lead).join(" and ")} {quiet.length === 1 ? "has" : "have"} nothing waiting.
            </p>
          )
        )}
      </div>

      {waiting[0] && item(waiting[0], true)}

      {waiting.length > 1 && (
        <section className="hz-section" aria-label="Also waiting">
          <h3 className="hz-label">Also waiting</h3>
          {waiting.slice(1).map((need) => item(need, false))}
        </section>
      )}

      {!!running.length && (
        <section className="hz-section" aria-label="Working on">
          <h3 className="hz-label">Working on</h3>
          {running.map((task) => (
            <button className="hz-line" key={task.id} onClick={() => onOpenWork(task)}>
              <span className="hz-pulse" aria-hidden="true" />
              {workTitle(snapshot, task)}
              <ArrowRight size={16} aria-hidden="true" />
            </button>
          ))}
        </section>
      )}

      {!!queued.length && (
        <section className="hz-section" aria-label="Up next">
          <h3 className="hz-label">Up next</h3>
          {queued.slice(0, 4).map((task) => (
            <button className="hz-line" key={task.id} onClick={() => onOpenWork(task)}>
              <Clock size={16} aria-hidden="true" />
              {workTitle(snapshot, task)}
            </button>
          ))}
          {queued.length > 4 && <p className="hz-line hz-muted">and {queued.length - 4} more in the work queue</p>}
        </section>
      )}

      {!!done.length && (
        <section className="hz-section" aria-label="Done since yesterday">
          <h3 className="hz-label">Done since yesterday</h3>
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

      {number && (
        <section className="hz-number" aria-label="Scorecard">
          <strong className="hz-display">{number.value.toLocaleString()}</strong>
          <span>
            {number.name.toLowerCase()}, week of{" "}
            {new Date(number.week + "T00:00:00").toLocaleDateString(undefined, { month: "short", day: "numeric" })}
            {number.previous !== undefined && ` (${number.previous.toLocaleString()} the week before)`}
          </span>
          <button className="hz-link" onClick={onDashboard}>
            All numbers
          </button>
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
          <button className="hz-button" onClick={onNewOutcome} title="Start a new goal with its own plan">
            <Plus size={16} aria-hidden="true" /> New outcome
          </button>
        )}
        <button className="hz-button" onClick={onOverview} title="Results, goal ladder and team">
          <LayoutDashboard size={16} aria-hidden="true" /> Overview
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
