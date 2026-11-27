import { Maximize2, MessageSquareText, X } from "lucide-react";
import { useState } from "react";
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

// The task drawer's tabs, in the order the owner reads them (docs/adr/0197). "conversation" keeps its name in links.
const taskPanels = ["conversation", "proposal", "evidence", "history"] as const;
export type WorkPanel = (typeof taskPanels)[number];
const panelLabels: Record<WorkPanel, string> = {
  conversation: "Chat",
  proposal: "Proposal",
  evidence: "Evidence",
  history: "History",
};

const tokens = (value: number) => new Intl.NumberFormat(undefined, { notation: "compact" }).format(value);
export function readWorkPanel(value: string | null) {
  return taskPanels.find((panel) => value === panel);
}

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
  const nameOf = (id: string) => d.employees.find((e) => e.id === id)?.name ?? "Former employee";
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

// The work window: the same job card the conversation shows, with its review, execution and publication steps.
export function WorkWindow({
  snapshot,
  task,
  busy,
  run,
  refresh,
  open,
  onChat,
  onExpand,
  onClose,
  onOpenResult,
  onOpenPlans,
  onRememberResult,
  onRepeatWork,
  events,
  panel = "proposal",
  onPanel,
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
  onExpand?: () => void;
  onClose: () => void;
  onOpenResult?: (task: Work) => void;
  onOpenPlans?: () => void;
  onRememberResult?: (artifactId: string) => void;
  onRepeatWork?: (taskId: string) => void;
  // The workspace's activity feed, for this work's trail.
  events?: Event[];
  panel?: WorkPanel;
  onPanel: (panel: WorkPanel) => void;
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
  return (
    <section className="fe-window co-work-window" tabIndex={-1} aria-label={"Work: " + workTitle(snapshot, task)}>
      <header className="co-work-window-head">
        <EmployeeAvatar name={employee?.name ?? "Former employee"} roleId={employee?.roleId} />
        <div>
          <strong>{workTitle(snapshot, task)}</strong>
          <WorkContext snapshot={snapshot} taskId={task.id} />
          <small>
            {shortId(task) && <span className="co-short-id">{shortId(task)}</span>}
            <span className={"co-state-chip co-state-" + stateTone(state)}>
              {task.state === "awaiting_review" &&
              snapshot.data.artifacts.some((artifact) => artifact.taskId === task.id)
                ? "Draft ready"
                : taskState(state, canWork)}
            </span>
            {employee?.name ?? "Former employee"}
          </small>
        </div>
        {onExpand && (
          <button className="fe-icon-button" aria-label="Expand work" title="Expand work" onClick={onExpand}>
            <Maximize2 size={16} />
          </button>
        )}
        {onChat && (
          <button className="fe-icon-button" aria-label="Show in chat" title="Show in chat" onClick={onChat}>
            <MessageSquareText size={16} />
          </button>
        )}
        <button className="fe-icon-button" aria-label="Close work" title="Close" onClick={onClose}>
          <X size={16} />
        </button>
      </header>
      <nav className="co-task-panels" aria-label="Task view">
        {taskPanels.map((item) => (
          <button key={item} aria-current={panel === item ? "page" : undefined} onClick={() => onPanel(item)}>
            {panelLabels[item]}
          </button>
        ))}
      </nav>
      <div className="co-work-window-body">
        <TaskStateNote
          snapshot={snapshot}
          task={task}
          events={events}
          onProposal={panel !== "proposal" ? () => onPanel("proposal") : undefined}
        />
        {panel === "history" && (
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
        )}
        {panel === "evidence" && (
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
        )}
        {panel === "conversation" && (
          <section className="co-task-conversation" aria-label="Task conversation">
            {original && (
              <article>
                <details>
                  <summary>
                    <b>{employee?.name ?? "Employee"} · original draft (kept, not approved)</b>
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
            {artifact?.body && (
              <article>
                <b>
                  {employee?.name ?? "Employee"} · {original ? "revised draft" : "draft"} {artifact.version}
                </b>
                {original && (
                  <>
                    <p className="co-muted">What changed from the original:</p>
                    <RevisionDiff before={original.body} after={artifact.body} />
                  </>
                )}
                <DraftMarkdown>{artifact.body}</DraftMarkdown>
              </article>
            )}
            {!artifact && (
              <p className="co-muted">
                {task.reason === "revision-awaiting-approval"
                  ? "Review the revised scope in Proposal before the employee begins."
                  : "The employee’s draft will appear here when it is ready."}
              </p>
            )}
            {!task.revision && artifact?.reviewFeedback && (
              <article>
                <b>Your requested changes</b>
                <p>{artifact.reviewFeedback}</p>
              </article>
            )}
            {followUp && <button onClick={() => onOpenResult?.(followUp)}>Open revision</button>}
          </section>
        )}
        {panel === "proposal" && events && workGroups.progress.some((state) => state === workState(snapshot, task)) && (
          <WorkTrail snapshot={snapshot} task={task} events={events} />
        )}
        {panel === "proposal" &&
          (task.kind === "conversation" ? (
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
          ))}
      </div>
      {panel === "conversation" &&
        canWork &&
        artifact &&
        artifact.state === "needs_review" &&
        canRequestRevision(task, role) && (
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
        )}
    </section>
  );
}
