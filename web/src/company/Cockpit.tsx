import { customerView, tokens, tokensUsed } from "./audience";
import { useEffect, useState, type CSSProperties } from "react";
import {
  ChevronDown,
  CircleAlert,
  Clock3,
  GripVertical,
  ListOrdered,
  LockKeyhole,
  PanelRightClose,
  Plus,
  X,
} from "lucide-react";
import { roleIdentity } from "../roles/company";
import { employeeLabel } from "./voice";
import { api } from "../lib/api";
import type { Snapshot, Work } from "./api";
import { shortId, taskState, workName } from "./labels";
import { ago, elapsed, useNow } from "./time";
import { dollars } from "./money";
import { useMemberAccess } from "./MemberAccess";
import { WorkContext } from "./WorkContext";
import { optionalDraftReview } from "./readyDrafts";
import { movePriority, priorityItems, type PriorityGroup, type WorkPriority } from "./workPriority";
import { useWorkspacePreference } from "./workspacePreferences";

export type Need = {
  kind: string;
  title: string;
  detail: string;
  employeeId?: string;
  taskId?: string;
  targetId?: string;
  // The conversation an item lives in (a Connect card).
  threadId?: string | null;
  key: string;
  priority: string;
  // The version of the owner's priority or snooze for this item, to save a new one against (owner.mark).
  markVersion?: number;
};

export const workGroups = {
  review: ["awaiting_review", "awaiting_authorization", "unknown"],
  progress: ["running", "gathering"],
  next: ["queued", "blocked"],
  done: ["completed", "failed", "cancelled", "canceled", "withheld"],
} as const;
const cancellable = ["queued", "blocked", "running"];

// The state chip's tone: one color per kind of state, the label from taskState (docs/adr/0197).
export function stateTone(state: string) {
  if ((workGroups.review as readonly string[]).includes(state)) return "review";
  if ((workGroups.progress as readonly string[]).includes(state)) return "progress";
  if (state === "blocked") return "waiting";
  if (state === "queued") return "queued";
  if (state === "completed") return "ready";
  return "stopped";
}

// A claimed task has not necessarily started: the sealed proposal still waits for the owner's starting bell.
export function workState(snapshot: Snapshot, task: Work) {
  if (
    ["queued", "blocked", "running", "awaiting_review"].includes(task.state) &&
    snapshot.data.browserRunningTaskIds?.includes(task.id)
  )
    return "running";
  return task.state === "running" &&
    snapshot.data.measured?.some((a) => a.taskId === task.id && a.job.state === "proposed")
    ? "awaiting_authorization"
    : task.state;
}

export function useNeeds(version: number) {
  const [needs, setNeeds] = useState<Need[]>([]);
  // Items the owner hid until a later day (owner.mark); they are counted, not listed.
  const [snoozed, setSnoozed] = useState(0);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    setLoading(true);
    api<{ needsYou: Need[]; snoozed?: number }>("/company/today")
      .then((today) => {
        if (!current) return;
        setNeeds(today.needsYou);
        setSnoozed(today.snoozed ?? 0);
        setError("");
      })
      .catch(() => current && setError("Couldn’t update items needing attention."))
      .finally(() => current && setLoading(false));
    return () => {
      current = false;
    };
  }, [version, attempt]);
  return { needs, snoozed, error, loading, retry: () => setAttempt((value) => value + 1) };
}

export function workRequestLine(task: Work) {
  const line = task.input.trim().split(/\r?\n/)[0];
  if (!line || /^[\[{]/.test(line) || task.kind === "context-draft") return "";
  return line.length > 90 ? line.slice(0, 90) + "…" : line;
}

export function workTitle(snapshot: Snapshot, task: Work) {
  if (task.scheduleRunId && snapshot.data.browserTaskIds?.includes(task.id)) return "Scheduled website review";
  if (task.scheduleRunId && snapshot.data.sandboxTaskIds?.includes(task.id)) return "Scheduled script report";
  if (task.kind === "context-draft") return task.contextScope === "company" ? "Company facts draft" : "Context draft";
  if (task.planId && task.kind === "work" && task.skill === "chat") return workRequestLine(task) || "Plan assignment";
  const d = snapshot.data,
    employee = d.employees.find((e) => e.id === task.employeeId);
  // A step of an accepted ask is named by its own words, so the queue shows the steps the owner kept (ADR 0205).
  if (d.asks?.some((ask) => ask.tasks?.includes(task.id)) && workRequestLine(task)) return workRequestLine(task);
  return workName(
    d.roles.find((r) => r.id === employee?.roleId),
    task.skill,
  );
}

function queueTaskTitle(snapshot: Snapshot, task: Work) {
  if ((task.kind ?? "work") === "work" && task.skill === "chat" && !task.scheduleRunId && !task.meetingId) {
    return workRequestLine(task) || workTitle(snapshot, task);
  }
  return workTitle(snapshot, task);
}

export function waitingDependencies(snapshot: Snapshot, task: Work) {
  if (workState(snapshot, task) !== "blocked") return [];
  return (task.dependencies ?? []).filter(
    (id) => !snapshot.data.tasks.some((other) => other.id === id && other.state === "completed"),
  );
}

export function inWorkGroup(snapshot: Snapshot, task: Work, group: keyof typeof workGroups) {
  return (workGroups[group] as readonly string[]).includes(workState(snapshot, task));
}

export function needsSeparateReview(task: Work) {
  return ["handoff-awaiting-approval", "revision-awaiting-approval"].includes(task.reason ?? "");
}

type QueueEntry = { id: string; employeeId?: string; task?: Work; need?: Need };

export function Cockpit({
  snapshot,
  needs,
  scope,
  priority,
  onPriority,
  busy,
  run,
  onOpenWork,
  onOpenNeed,
  onClose,
  onSchedules,
  onNewOutcome,
  needsError = "",
  needsLoading = false,
  onRetryNeeds,
  dismissed = [],
  onDismissed,
}: {
  snapshot: Snapshot;
  needs: Need[];
  scope?: string;
  priority: WorkPriority;
  onPriority: (order: WorkPriority) => void;
  dismissed?: string[];
  onDismissed?: (keys: string[]) => void;
  busy: boolean;
  run: (action: string, fields: Record<string, unknown>) => Promise<unknown>;
  onOpenWork: (task: Work) => void;
  onOpenNeed: (need: Need) => void;
  onClose: () => void;
  onSchedules: () => void;
  onNewOutcome?: () => void;
  needsError?: string;
  needsLoading?: boolean;
  onRetryNeeds?: () => void;
}) {
  const { canWork } = useMemberAccess();
  const d = snapshot.data;
  const [everyone, setEveryone] = useState(false);
  const [dragging, setDragging] = useState<{ group: PriorityGroup; id: string }>();
  const [target, setTarget] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const [folded, setFolded] = useWorkspacePreference("queue-folded", {
    next: false,
    review: false,
    ready: false,
  });
  const now = useNow(15_000);
  const owner = everyone ? undefined : scope;
  const mine = (employeeId?: string) => !owner || employeeId === owner;
  const nameOf = (id?: string) => d.employees.find((e) => e.id === id)?.name ?? "Former employee";
  // In Everyone, each item carries its employee's role in the role's colour, so the fronts are told apart at a glance.
  const who = (id?: string) => {
    const e = d.employees.find((x) => x.id === id);
    if (!e) return { label: "Former employee", style: undefined };
    const role = e.roleTitle || d.roles.find((r) => r.id === e.roleId)?.name || "";
    const hue = roleIdentity(e.roleId)?.hue;
    return {
      label: employeeLabel(e.name, role).lead,
      style: hue === undefined ? undefined : ({ "--hz-hue": String(hue) } as CSSProperties),
    };
  };
  const tagged = everyone || !scope;
  const title = (entry: QueueEntry) => entry.need?.title ?? queueTaskTitle(snapshot, entry.task!);
  const asEntry = (task: Work): QueueEntry => ({ id: task.id, employeeId: task.employeeId, task });
  const full: Record<PriorityGroup, QueueEntry[]> = {
    next: d.tasks.filter((t) => inWorkGroup(snapshot, t, "next") && !needsSeparateReview(t)).map(asEntry),
    review: [],
  };
  const ready: QueueEntry[] = [];
  for (const need of needs) {
    const task = need.taskId ? d.tasks.find((item) => item.id === need.taskId) : undefined;
    if (optionalDraftReview(snapshot, need)) {
      if (mine(need.employeeId ?? task?.employeeId) && !dismissed.includes(need.key))
        ready.push({ id: `need:${need.key}`, task, need, employeeId: need.employeeId ?? task?.employeeId });
      continue;
    }
    // Use the task ID for the first task-backed decision so the board and queue share it.
    const id = task && !full.review.some((item) => item.id === task.id) ? task.id : `need:${need.key}`;
    full.review.push({ id, task, need, employeeId: need.employeeId ?? task?.employeeId });
  }
  const visible = (group: PriorityGroup) =>
    priorityItems(full[group], priority[group]).filter((item) => mine(item.employeeId));
  const working = d.tasks.filter((task) => mine(task.employeeId) && inWorkGroup(snapshot, task, "progress"));
  // Approved plans run here too (docs/adr/0194); they open at their card in the employee's conversation.
  const runningPlans = (d.sealedPlans ?? []).filter((plan) => plan.state === "running" && mine(plan.employeeId));
  const hiddenDrafts = needs.filter(
    (need) => dismissed.includes(need.key) && mine(need.employeeId) && optionalDraftReview(snapshot, need),
  ).length;
  const review = visible("review");
  const next = visible("next");
  const move = (group: PriorityGroup, from: string, to: string) => {
    const order = movePriority(full[group], priority[group], owner, from, to);
    if (!order) return;
    onPriority({ ...priority, [group]: order });
    const position = (group === "next" ? next : review).findIndex((entry) => entry.id === to) + 1;
    setAnnouncement(`${title(full[group].find((entry) => entry.id === from)!)} moved to position ${position}.`);
  };
  const endDrag = () => {
    setDragging(undefined);
    setTarget("");
  };
  const sectionHeader = (key: keyof typeof folded, label: string, count: number | string) => (
    <button
      className="co-queue-section"
      aria-expanded={!folded[key]}
      aria-controls={`co-queue-${key}`}
      onClick={() => setFolded({ ...folded, [key]: !folded[key] })}
    >
      <span>{label}</span>
      <span className="fe-count">{count}</span>
      <ChevronDown size={15} aria-hidden="true" />
    </button>
  );
  const when = (task: Work) => {
    const times = d.taskTimes?.[task.id];
    if (!times) return "";
    return " · " + (inWorkGroup(snapshot, task, "progress") ? elapsed(times.started, now) : ago(times.updated, now));
  };
  const row = (entry: QueueEntry, list: QueueEntry[], index: number, group?: PriorityGroup) => {
    const { task, need } = entry;
    const dependencies = task ? waitingDependencies(snapshot, task) : [];
    const optional = need && optionalDraftReview(snapshot, need);
    const description = dependencies.length
      ? `Waiting on ${dependencies.join(", ")}`
      : optional
        ? "Draft ready"
        : need
          ? canWork
            ? need.detail
            : need.detail.replace(/\byour /g, "")
          : taskState(workState(snapshot, task!), canWork);
    // Work's own state shows as a chip in its color (docs/adr/0197); a need keeps its sentence.
    const tone = optional
      ? "ready"
      : task && !need
        ? dependencies.length
          ? "waiting"
          : stateTone(workState(snapshot, task))
        : undefined;
    const cancel = task && canWork && cancellable.includes(task.state) && group !== "review";
    const number = shortId(task ?? d.tasks.find((t) => t.id === need?.taskId));
    return (
      <li
        key={entry.id}
        data-work-id={task?.id}
        className={(target === entry.id ? "co-queue-drop" : "") + (tagged ? " co-queue-tagged" : "") || undefined}
        style={tagged ? who(entry.employeeId).style : undefined}
        onDragOver={
          group
            ? (event) => {
                if (dragging?.group !== group || dragging.id === entry.id) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
                setTarget(entry.id);
              }
            : undefined
        }
        onDrop={
          group
            ? (event) => {
                if (dragging?.group !== group) return;
                event.preventDefault();
                move(group, dragging.id, entry.id);
                endDrag();
              }
            : undefined
        }
      >
        {group && (
          // Drag to reorder; with the keyboard, Alt+Up and Alt+Down. Only this browser's order changes.
          <button
            type="button"
            className="co-queue-grip"
            draggable
            aria-label={`Move ${title(entry)}: drag, or press Alt+Up or Alt+Down`}
            title="Drag to reorder"
            onKeyDown={(event) => {
              if (!event.altKey || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) return;
              event.preventDefault();
              const other = list[index + (event.key === "ArrowUp" ? -1 : 1)];
              if (other) move(group, entry.id, other.id);
            }}
            onDragStart={(event) => {
              event.dataTransfer.setData("text/plain", entry.id);
              event.dataTransfer.effectAllowed = "move";
              setDragging({ group, id: entry.id });
            }}
            onDragEnd={endDrag}
          >
            <GripVertical size={16} aria-hidden="true" />
          </button>
        )}
        <button className="fe-up-next-title" onClick={() => (need ? onOpenNeed(need) : onOpenWork(task!))}>
          <span>{title(entry)}</span>
          <WorkContext snapshot={snapshot} taskId={task?.id ?? need?.taskId} />
          <small>
            {number && <span className="co-short-id">{number}</span>}
            {entry.employeeId &&
              (tagged ? (
                <span className="co-queue-who">{who(entry.employeeId).label}</span>
              ) : (
                `${nameOf(entry.employeeId)} · `
              ))}
            {tone ? (
              <span className={"co-state-chip co-state-" + tone}>
                {dependencies.length > 0 && <LockKeyhole size={11} aria-hidden="true" />}
                {description}
              </span>
            ) : (
              description
            )}
            {task && !need && when(task)}
          </small>
        </button>
        {optional && onDismissed && need && (
          <button
            className="fe-icon-button co-queue-dismiss"
            aria-label={`Dismiss ${title(entry)} from the queue`}
            title="Dismiss from the queue. The draft stays in its conversation."
            onClick={() => onDismissed([...dismissed, need.key])}
          >
            <X size={13} />
          </button>
        )}
        {cancel && (
          <button
            className="fe-icon-button"
            aria-label={`Cancel ${title(entry)} for ${nameOf(task.employeeId)}`}
            title="Cancel"
            disabled={busy}
            onClick={() => void run("task.cancel", { id: task.id, expectedVersion: task.version })}
          >
            <X size={13} />
          </button>
        )}
      </li>
    );
  };
  const spend = d.spend;
  return (
    <aside className="fe-cockpit co-cockpit co-work-queue" id="co-work-queue" aria-label="Work queue">
      <header className="fe-cockpit-head">
        <ListOrdered size={18} aria-hidden="true" />
        <h2>Work queue</h2>
        {onNewOutcome && (
          <button className="co-cockpit-add" onClick={onNewOutcome} title="New outcome" aria-label="New outcome">
            <Plus size={16} />
          </button>
        )}
        <button className="fe-icon-button" aria-label="Collapse work queue" onClick={onClose} data-autofocus>
          <PanelRightClose size={17} />
        </button>
      </header>
      <div className="co-queue-controls">
        {scope ? (
          <div className="co-cockpit-scope" role="group" aria-label="Work queue scope">
            <button
              className="co-queue-scope-employee"
              title={nameOf(scope)}
              aria-pressed={!everyone}
              onClick={() => setEveryone(false)}
            >
              {nameOf(scope)}
            </button>
            <button className="co-queue-scope-everyone" aria-pressed={everyone} onClick={() => setEveryone(true)}>
              Everyone
            </button>
          </div>
        ) : (
          <span>Everyone</span>
        )}
      </div>
      <p className="co-hidden-label" role="status">
        {announcement}
      </p>
      <div className="fe-cockpit-body">
        {/* Only what can be acted on now (owner, 2026-12-04): an empty section is left out, and finished work is
            in Team work and each employee's Work, not here. */}
        {(working.length > 0 || runningPlans.length > 0) && (
          <section className="fe-cockpit-section fe-working-on active" aria-label="Working on">
            <h3>Working on</h3>
            {working.length > 0 && (
              <ol className="fe-up-next">{working.map((task, index) => row(asEntry(task), [], index))}</ol>
            )}
            {runningPlans.length > 0 && (
              <ol className="fe-up-next" aria-label="Running plans">
                {runningPlans.map((plan) => (
                  <li
                    key={plan.id}
                    data-plan-id={plan.id}
                    className={tagged ? "co-queue-tagged" : undefined}
                    style={tagged ? who(plan.employeeId).style : undefined}
                  >
                    <button
                      className="fe-up-next-title"
                      onClick={() =>
                        onOpenNeed({
                          kind: "sealed-plan",
                          title: plan.title,
                          detail: "",
                          employeeId: plan.employeeId,
                          threadId: plan.threadId,
                          targetId: plan.id,
                          key: "sealed-plan:" + plan.id,
                          priority: "normal",
                        })
                      }
                    >
                      <span>{plan.title}</span>
                      <small>
                        {tagged && <span className="co-queue-who">{who(plan.employeeId).label}</span>}
                        {`Plan · step ${Math.min(plan.next + 1, plan.through + 1)} of ${plan.through + 1}` +
                          (d.workControl?.paused ? " · paused" : "")}
                      </small>
                    </button>
                  </li>
                ))}
              </ol>
            )}
          </section>
        )}
        {next.length > 0 && (
          <section className="fe-cockpit-section" aria-label="Up next">
            {sectionHeader("next", "Up next", next.length)}
            <div id="co-queue-next" hidden={folded.next}>
              <ol className="fe-up-next">{next.map((item, index) => row(item, next, index, "next"))}</ol>
            </div>
          </section>
        )}
        {(review.length > 0 || !!needsError || needsLoading) && (
          <section className="fe-cockpit-section co-needs" aria-label={canWork ? "Needs you" : "Needs attention"}>
            {sectionHeader("review", canWork ? "Needs you" : "Needs attention", needsError ? "?" : review.length)}
            <div id="co-queue-review" hidden={folded.review}>
              {needsError ? (
                <div className="co-needs-error" role="status">
                  <p>
                    {needsError} {needs.length > 0 && "Showing the last checked items."}
                  </p>
                  <button disabled={needsLoading} onClick={onRetryNeeds}>
                    Retry needs
                  </button>
                </div>
              ) : (
                needsLoading &&
                !review.length && (
                  <p className="fe-cockpit-clear" role="status">
                    Checking items needing attention…
                  </p>
                )
              )}
              {review.length > 0 && (
                <ol className="fe-up-next">{review.map((item, index) => row(item, review, index, "review"))}</ol>
              )}
            </div>
          </section>
        )}
        {(ready.length > 0 || hiddenDrafts > 0) && (
          <section className="fe-cockpit-section" aria-label="Drafts ready">
            {sectionHeader("ready", "Drafts ready", ready.length)}
            <div id="co-queue-ready" hidden={folded.ready}>
              {ready.length > 0 && (
                <ol className="fe-up-next">{ready.map((item, index) => row(item, ready, index))}</ol>
              )}
              {hiddenDrafts > 0 && onDismissed && (
                <button
                  className="co-link co-queue-undismiss"
                  onClick={() =>
                    onDismissed(
                      dismissed.filter((key) => !needs.some((need) => need.key === key && mine(need.employeeId))),
                    )
                  }
                >
                  Show {hiddenDrafts} dismissed {hiddenDrafts === 1 ? "draft" : "drafts"}
                </button>
              )}
            </div>
          </section>
        )}
        {!working.length &&
          !runningPlans.length &&
          !next.length &&
          !review.length &&
          !ready.length &&
          !needsError &&
          !needsLoading && <p className="fe-cockpit-clear co-queue-clear">Nothing needs you right now.</p>}
        {customerView()
          ? tokensUsed(d) > 0 && <p className="co-cockpit-foot">Model use: {tokens(tokensUsed(d))}</p>
          : spend &&
            spend.pricedJobs + spend.unpricedJobs > 0 && (
              <p className="co-cockpit-foot">
                Model costs &amp; estimates: {spend.pricedJobs === 0 ? "no dollar price yet" : dollars(spend.usd)}
                {spend.unpricedJobs > 0 &&
                  ` · ${spend.unpricedJobs} ${spend.unpricedJobs === 1 ? "job" : "jobs"} without a dollar price`}
              </p>
            )}
      </div>
      <button className="co-queue-schedule" onClick={onSchedules}>
        <Clock3 size={17} aria-hidden="true" /> Shift schedule
      </button>
    </aside>
  );
}
