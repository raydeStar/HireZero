import type { Event, Snapshot, Work } from "./api";
import { waitingDependencies, workGroups, workState } from "./Cockpit";
import { reasonLabels } from "./ConversationJob";
import { ago, useNow } from "./time";

// The newest recorded step of a task: its own events, its measured attempts' and its results'.
export function latestStep(snapshot: Snapshot, task: Work, events: Event[]) {
  const d = snapshot.data;
  const ids = new Set([
    task.id,
    ...(d.measured ?? []).filter((m) => m.taskId === task.id).map((m) => m.id),
    ...d.artifacts.filter((a) => a.taskId === task.id).map((a) => a.id),
  ]);
  return events.filter((e) => ids.has(e.id)).at(-1);
}

type Note = { tone: "progress" | "waiting" | "stopped" | "uncertain"; title: string; detail: string; next: string };

// What the owner needs to know about a task that is not simply waiting for review (docs/adr/0197, step 6): working,
// waiting, stopped, cancelled or with an uncertain outcome. It says why and what to do next, and never offers a
// retry of an uncertain outcome, which HireZero does not replay on its own.
export function taskStateNote(snapshot: Snapshot, task: Work, events: Event[] = []): Note | undefined {
  const state = workState(snapshot, task);
  const role = snapshot.data.roles.find(
    (entry) => entry.id === snapshot.data.employees.find((e) => e.id === task.employeeId)?.roleId,
  );
  // As in the job card: a measured skill waiting for its one-job authorization is not an outage.
  const awaitingAuthorization =
    task.reason === "provider-unavailable" &&
    !!snapshot.capabilities.measuredOneJob &&
    !!role?.measuredSkills?.includes(task.skill) &&
    !snapshot.data.measured?.some((m) => m.taskId === task.id);
  const reason = awaitingAuthorization
    ? "Waiting for your one-job authorization."
    : task.reason
      ? (reasonLabels[task.reason] ?? task.reason.replaceAll("-", " "))
      : "";
  const step = latestStep(snapshot, task, events);
  const attempt = snapshot.data.measured?.filter((m) => m.taskId === task.id).at(-1);
  if ((workGroups.progress as readonly string[]).includes(state))
    return {
      tone: "progress",
      title: "Working on it now",
      detail: step ? `Latest step: ${step.text}` : "Steps appear here as they happen.",
      next: "Nothing to do yet. You will be asked before anything consequential.",
    };
  if (state !== "unknown" && task.reason === "usage-unknown")
    return {
      tone: "uncertain",
      title: "Cost uncertain",
      detail: reason,
      next: "The reservation stays held until the provider confirms usage. Nothing is retried.",
    };
  if (state === "unknown")
    return {
      tone: "uncertain",
      title: "Outcome unknown",
      detail:
        (attempt?.error
          ? `Known: ${attempt.error}. `
          : step
            ? `Known: the last recorded step was “${step.text}”. `
            : "") + "HireZero could not confirm whether this finished, so it was not retried automatically.",
      next: "Check the outside system yourself, then mark the result or cancel the task in Proposal.",
    };
  if (state === "failed")
    return {
      tone: "stopped",
      title: "Stopped",
      detail: reason || attempt?.error || "The run did not finish. Its history is kept.",
      next: "Request a fresh attempt or cancel it under Manage task in Proposal.",
    };
  if (state === "cancelled" || state === "canceled")
    return {
      tone: "stopped",
      title: "Cancelled",
      detail: "Nothing more runs for this task. Its history and any drafts are kept.",
      next: "Ask for it again in chat if you still want it.",
    };
  if (state === "blocked") {
    const waiting = waitingDependencies(snapshot, task);
    return {
      tone: "waiting",
      title: "Waiting",
      detail: waiting.length ? `Waiting on ${waiting.join(", ")}.` : reason || "Waiting before it can start.",
      next: waiting.length
        ? "It starts when that work is approved."
        : awaitingAuthorization
          ? "Review its model, context and allowance in Proposal, then authorize it."
          : "Open Proposal to see what it needs from you, or request a fresh attempt there.",
    };
  }
  return undefined;
}

export function TaskStateNote({
  snapshot,
  task,
  events,
  onProposal,
}: {
  snapshot: Snapshot;
  task: Work;
  events?: Event[];
  onProposal?: () => void;
}) {
  const now = useNow(15_000);
  const note = taskStateNote(snapshot, task, events);
  if (!note) return null;
  const updated = snapshot.data.taskTimes?.[task.id]?.updated;
  return (
    <section className={"co-state-note co-state-note-" + note.tone} role="status" aria-label={note.title}>
      <b>
        {note.title}
        {updated && <small> · {ago(updated, now)}</small>}
      </b>
      <p>{note.detail}</p>
      <p className="co-state-next">
        {note.next}
        {onProposal && note.tone !== "progress" && note.title !== "Cancelled" && (
          <>
            {" "}
            <button className="co-link" onClick={onProposal}>
              Open Proposal
            </button>
          </>
        )}
      </p>
    </section>
  );
}
