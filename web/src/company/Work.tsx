import { ArrowLeft, MessageSquareText } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Event, Snapshot, Work } from "./api";
import { ConversationJob } from "./ConversationJob";
import { WorkTrail } from "./WorkTrail";
import {
  needsSeparateReview,
  stateTone,
  waitingDependencies,
  workGroups,
  workRequestLine,
  workState,
  workTitle,
} from "./Cockpit";
import { priorityItems, type WorkFilter, type WorkPriority } from "./workPriority";
import { shortId, taskState } from "./labels";
import { ago, useNow } from "./time";
import { EmployeeAvatar } from "./EmployeeAvatar";
import { TaskStateNote } from "./TaskStateNote";
import { useMemberAccess } from "./MemberAccess";
import { WorkContext } from "./WorkContext";
import { ArtifactRevision, RevisionDiff } from "./ArtifactRevision";
import { ArtifactSources } from "./ArtifactSources";
import { DraftMarkdown } from "./DraftMarkdown";
import { canRequestRevision, pendingDraft } from "./workRevision";
import { employeeLabel, type Voice } from "./voice";

const tokens = (value: number) => new Intl.NumberFormat(undefined, { notation: "compact" }).format(value);
// The Work list's sections, and the filters over them (docs/adr/0197): All, Needs review, In progress, Up next,
// Ready and Declined. "done" keeps its name in links and means Ready; stopped and replaced work shows under All.
const sections = [
  ["review", "Needs review", workGroups.review],
  ["progress", "In progress", workGroups.progress],
  ["next", "Up next", workGroups.next],
  ["done", "Ready", ["completed"]],
  ["declined", "Declined", ["cancelled", "canceled", "withheld"]],
  ["stopped", "Stopped", ["failed"]],
  ["replaced", "Replaced", ["superseded"]],
] as const;
const filters = [undefined, "review", "progress", "next", "done", "declined"] as const;

// The Work board (docs/adr/0040-the-muse-layout.md): a conversation's work by what it needs next.
export function WorkBoard({
  snapshot,
  tasks,
  everyone,
  open,
  onOpen,
  filter,
  onFilter,
  priority,
}: {
  snapshot: Snapshot;
  tasks: Work[];
  everyone: boolean;
  open: string;
  onOpen: (task: Work) => void;
  filter?: WorkFilter;
  onFilter: (filter?: WorkFilter) => void;
  priority: WorkPriority;
}) {
  const { canWork } = useMemberAccess();
  const d = snapshot.data;
  // The role leads (docs/adr/0199): "Marketing", or "Marketing (Chip)" when the owner named them.
  const nameOf = (id: string) => {
    const e = d.employees.find((x) => x.id === id);
    if (!e) return "Former employee";
    const { lead, also } = employeeLabel(e.name, e.roleTitle || d.roles.find((r) => r.id === e.roleId)?.name || "");
    return also ? `${lead} (${also})` : lead;
  };
  const work = tasks.filter((t) => t.kind !== "conversation");
  const now = useNow();
  // Finished sections show their latest twelve, newest first; the rest stay one click away, per section.
  const [limits, setLimits] = useState<Record<string, number>>({});
  const finished = (group: string) => group === "done" || group === "declined" || group === "stopped";
  return (
    <section className="co-work-board" aria-label="Work">
      <nav className="co-work-filters" aria-label="Work filter">
        {filters.map((option) => (
          <button
            key={option ?? "all"}
            aria-current={filter === option ? "page" : undefined}
            onClick={() => onFilter(option as WorkFilter | undefined)}
          >
            {option ? sections.find(([key]) => key === option)?.[1] : "All"}
          </button>
        ))}
      </nav>
      {work.length === 0 && (
        <p className="fe-cockpit-clear">
          {canWork
            ? "No work yet. Ask for something in Chat, or start an action."
            : "No work has been saved in this conversation yet."}
        </p>
      )}
      {sections
        .filter(([group]) => !filter || filter === group)
        .map(([group, label, states]) => {
          const items = work.filter((task) =>
            needsSeparateReview(task)
              ? group === "review"
              : (states as readonly string[]).includes(workState(snapshot, task)),
          );
          const shown = finished(group)
            ? items.slice(-(limits[group] ?? 12)).reverse()
            : group === "next" || group === "review"
              ? priorityItems(items, priority[group])
              : items;
          if (filter && !items.length && work.length)
            return (
              <p className="fe-cockpit-clear" key={label}>
                No work in this view.
              </p>
            );
          return (
            items.length > 0 && (
              <div key={label} className="co-work-group" role="group" aria-label={label}>
                <h3>
                  {label} <span className="fe-count">{items.length}</span>
                </h3>
                <ul>
                  {shown.map((t) => (
                    <li key={t.id}>
                      <button
                        className="co-work-item"
                        aria-current={open === t.id ? "true" : undefined}
                        onClick={() => onOpen(t)}
                      >
                        <span>{workTitle(snapshot, t)}</span>
                        <WorkContext snapshot={snapshot} taskId={t.id} />
                        {workRequestLine(t) && <q className="co-work-asked">{workRequestLine(t)}</q>}
                        <small>
                          {shortId(t) && <span className="co-short-id">{shortId(t)}</span>}
                          {(everyone ? nameOf(t.employeeId) + " · " : "") + taskState(workState(snapshot, t), canWork)}
                          {waitingDependencies(snapshot, t).length
                            ? " · Waiting on " + waitingDependencies(snapshot, t).join(", ")
                            : t.reason && t.state !== "completed"
                              ? " · " + t.reason.replaceAll("-", " ")
                              : ""}
                          {d.taskTimes?.[t.id] ? " · " + ago(d.taskTimes[t.id]!.updated, now) : ""}
                        </small>
                      </button>
                    </li>
                  ))}
                </ul>
                {finished(group) && shown.length < items.length && (
                  <button
                    className="co-work-older"
                    onClick={() => setLimits({ ...limits, [group]: (limits[group] ?? 12) + 12 })}
                  >
                    Show earlier work ({items.length - shown.length} more)
                  </button>
                )}
              </div>
            )
          );
        })}
    </section>
  );
}

// An open item, read as one full screen (docs/adr/0199-the-stream-desk-and-item-reader.md): the same job card the
// conversation shows, with its review, execution and publication steps, led by what its employee says about it.
export function WorkWindow({
  snapshot,
  task,
  busy,
  run,
  refresh,
  open,
  onChat,
  onBack,
  voice,
  onOpenResult,
  onOpenPlans,
  onRememberResult,
  onRepeatWork,
  events,
  onOpenWiki,
  onConnect,
}: {
  snapshot: Snapshot;
  task: Work;
  busy: boolean;
  run: (action: string, fields: Record<string, unknown>) => Promise<unknown>;
  refresh: () => Promise<void>;
  open: (employeeId: string, threadId: string) => void;
  onChat?: () => void;
  // Back to where the item was opened from.
  onBack: () => void;
  // What the employee says about the item, when it is one of the things waiting on the owner.
  voice?: Voice;
  onOpenResult?: (task: Work) => void;
  onOpenPlans?: () => void;
  onRememberResult?: (artifactId: string) => void;
  onRepeatWork?: (taskId: string) => void;
  // The workspace's activity feed, for this work's trail.
  events?: Event[];
  onOpenWiki: () => void;
  onConnect?: () => void;
}) {
  const { canWork } = useMemberAccess();
  const employee = snapshot.data.employees.find((e) => e.id === task.employeeId);
  const role = snapshot.data.roles.find((entry) => entry.id === employee?.roleId);
  const artifact = pendingDraft(task, snapshot.data.artifacts);
  const entry = snapshot.data.measured?.filter((item) => item.taskId === task.id).at(-1);
  const followUp = snapshot.data.tasks.find((item) => item.revision?.sourceTaskId === task.id);
  const original = task.revision
    ? snapshot.data.artifacts.find((item) => item.id === task.revision?.artifactId)
    : undefined;
  const state = workState(snapshot, task);
  // A connection this work asked for and does not have yet: Evidence says so instead of staying empty. Only a request
  // made for this task counts; a conversation's request shows as a Connect card in that conversation.
  const missing = snapshot.data.connections?.find((item) => item.state === "open" && item.taskId === task.id);
  const times = snapshot.data.taskTimes?.[task.id];
  const usage = (snapshot.data.measured ?? [])
    .filter((item) => item.taskId === task.id && item.usage)
    .reduce(
      (sum, item) => ({
        input: sum.input + item.usage!.inputTokens,
        output: sum.output + item.usage!.outputTokens,
        runs: sum.runs + 1,
      }),
      { input: 0, output: 0, runs: 0 },
    );
  // The reader opens at its top, whatever the screen before it was scrolled to, and takes keyboard focus as the new
  // screen it is.
  const top = useRef<HTMLElement>(null);
  useEffect(() => {
    top.current?.parentElement?.scrollTo({ top: 0 });
    top.current?.focus({ preventScroll: true });
  }, []);
  const who = employee?.name ?? "Former employee";
  const named: { lead: string; also?: string } = employee
    ? employeeLabel(employee.name, employee.roleTitle || role?.name || "")
    : { lead: who };
  const chip = (
    <span className={"co-state-chip co-state-" + stateTone(state)}>
      {task.state === "awaiting_review" && snapshot.data.artifacts.some((artifact) => artifact.taskId === task.id)
        ? "Draft ready"
        : taskState(state, canWork)}
    </span>
  );
  const history = (
    <>
      {/* Record identifiers live here, not in the header the owner reads first. */}
      <p className="co-task-identity">
        Task {task.id} · work version {task.version}
        {artifact && ` · draft version ${artifact.version}`}
      </p>
      <dl className="co-task-facts">
        {times && (
          <div>
            <dt>Started</dt>
            <dd>{new Date(times.started).toLocaleString()}</dd>
          </div>
        )}
        {times && (
          <div>
            <dt>Last change</dt>
            <dd>{new Date(times.updated).toLocaleString()}</dd>
          </div>
        )}
        {usage.runs > 0 && (
          <div>
            <dt>Model use</dt>
            <dd>
              {tokens(usage.input)} in · {tokens(usage.output)} out over {usage.runs}{" "}
              {usage.runs === 1 ? "run" : "runs"}
            </dd>
          </div>
        )}
        {task.modelRoute && (
          <div>
            <dt>Model</dt>
            <dd>{task.modelRoute}</dd>
          </div>
        )}
      </dl>
      {events && <WorkTrail snapshot={snapshot} task={task} events={events} expanded />}
      {task.revision && (
        <p className="co-muted">
          Previous task {task.revision.sourceTaskId} · artifact version {task.revision.artifactVersion}
        </p>
      )}
      {followUp && <button onClick={() => onOpenResult?.(followUp)}>Open revision</button>}
    </>
  );
  const evidence = (
    <>
      {missing && (
        <section className="co-state-note co-state-note-waiting" aria-label="Connection needed">
          <b>{missing.name} isn’t connected</b>
          <p>{missing.reason}</p>
          <p className="co-state-next">
            Until it is, this work has no evidence from {missing.name}.{" "}
            {onConnect && (
              <button className="co-link" onClick={onConnect}>
                Connect {missing.name}
              </button>
            )}
          </p>
        </section>
      )}
      <button className="co-link" onClick={onOpenWiki}>
        Open current company wiki
      </button>
      {artifact ? (
        <ArtifactSources artifact={artifact} entry={entry} expanded>
          <p>Evidence for draft version {artifact.version}</p>
        </ArtifactSources>
      ) : (
        <p className="co-muted">Evidence becomes available when the first draft is saved.</p>
      )}
    </>
  );
  const proposal =
    task.kind === "conversation" ? (
      <p className="fe-muted">This is a reply in the conversation. Its review and send steps are in Chat.</p>
    ) : employee ? (
      <ConversationJob
        focused
        task={task}
        snapshot={snapshot}
        busy={busy}
        run={run}
        refresh={refresh}
        open={open}
        onOpenResult={onOpenResult}
        onOpenPlans={onOpenPlans}
        onRememberResult={onRememberResult}
        onRepeatWork={onRepeatWork}
      />
    ) : (
      <p className="fe-muted">This work belonged to an employee who is no longer here.</p>
    );
  const canRevise = canWork && !!artifact && artifact.state === "needs_review" && canRequestRevision(task, role);
  const composer = canRevise && artifact && (
    <div className="co-task-composer">
      <ArtifactRevision
        capabilities={snapshot.capabilities}
        key={`${artifact.id}:${artifact.version}`}
        artifact={artifact}
        busy={busy}
        run={run}
        canRevise
        inline
        onCreated={onOpenResult}
      />
    </div>
  );
  const trail = events && workGroups.progress.some((item) => item === state) && (
    <WorkTrail snapshot={snapshot} task={task} events={events} />
  );
  // The reader (docs/adr/0199): one full screen in place of the tabs. Who it is from, the question in their words,
  // the decision with its own buttons, evidence and history folded below, and the task's conversation beside it.
  // The draft is shown once, in the decision, so the conversation keeps only what changed.
  return (
    <section
      ref={top}
      className="hz-reader co-work-window"
      tabIndex={-1}
      aria-label={"Work: " + workTitle(snapshot, task)}
    >
      <header className="hz-reader-bar co-work-window-head">
        <button className="hz-button" onClick={onBack}>
          <ArrowLeft size={16} aria-hidden="true" /> Back
        </button>
        <div>
          <strong>{workTitle(snapshot, task)}</strong>
          <WorkContext snapshot={snapshot} taskId={task.id} />
          <small>
            {shortId(task) && <span className="co-short-id">{shortId(task)}</span>}
            {chip}
            {named.also ? named.lead + " · " + named.also : named.lead}
          </small>
        </div>
        {onChat && (
          <button className="hz-button" onClick={onChat}>
            <MessageSquareText size={16} aria-hidden="true" /> Open the conversation
          </button>
        )}
      </header>
      <div className="hz-reader-grid">
        <div className="hz-reader-main">
          <div className="hz-who">
            <EmployeeAvatar name={who} roleId={employee?.roleId} />
            <span>
              <b>{named.lead}</b>
              {named.also && <small>{named.also}</small>}
            </span>
          </div>
          <h2 className="hz-display">{voice?.say ?? workTitle(snapshot, task)}</h2>
          {voice?.more && <p className="hz-muted">{voice.more}</p>}
          <TaskStateNote snapshot={snapshot} task={task} events={events} />
          {trail}
          <section className="hz-reader-decision" aria-label="Your decision">
            {proposal}
          </section>
          <details className="hz-reader-fold">
            <summary>Evidence</summary>
            {evidence}
          </details>
          <details className="hz-reader-fold">
            <summary>History</summary>
            {history}
          </details>
        </div>
        <aside className="hz-reader-talk" aria-label="Task conversation">
          <h3 className="hz-label">About this item</h3>
          <div className="co-task-conversation">
            {original && (
              <article>
                <details>
                  <summary>
                    <b>Original draft (kept, not approved)</b>
                  </summary>
                  <DraftMarkdown>{original.body}</DraftMarkdown>
                </details>
              </article>
            )}
            {task.revision && (
              <article>
                <b>Your revision request</b>
                <p>{task.revision.feedback}</p>
              </article>
            )}
            {original && artifact?.body && (
              <article>
                <b>What changed from the original</b>
                <RevisionDiff before={original.body} after={artifact.body} />
              </article>
            )}
            {!task.revision && artifact?.reviewFeedback && (
              <article>
                <b>Your requested changes</b>
                <p>{artifact.reviewFeedback}</p>
              </article>
            )}
            {followUp && <button onClick={() => onOpenResult?.(followUp)}>Open revision</button>}
          </div>
          {composer || (
            <p className="hz-muted">
              Nothing to change on this item right now.{" "}
              {onChat && (
                <button className="hz-link" onClick={onChat}>
                  Talk to {named.also ?? named.lead} about it
                </button>
              )}
            </p>
          )}
        </aside>
      </div>
    </section>
  );
}
