import { useState } from "react";
import { Check, CircleDot, CircleHelp, CircleSlash, ExternalLink, LoaderCircle, X } from "lucide-react";
import type { SealedPlan, Snapshot } from "./api";
import { EmployeeAvatar } from "./EmployeeAvatar";
import { useMemberAccess } from "./MemberAccess";
import { useNow } from "./time";

const compact = (value: number) => new Intl.NumberFormat(undefined, { notation: "compact" }).format(value);
const minutes = (seconds: number) =>
  seconds < 90 ? `${seconds} s` : `${Math.round(seconds / 60).toLocaleString()} min`;

const until = (iso: string, now: number) => {
  const hours = Math.max(0, Math.round((Date.parse(iso) - now) / 3_600_000));
  return hours < 1 ? "within the hour" : hours < 48 ? `in ${hours} h` : `in ${Math.round(hours / 24)} days`;
};

const stateLabels: Record<string, [string, string]> = {
  proposed: ["Needs your yes", "review"],
  running: ["In progress", "progress"],
  completed: ["Done", "ready"],
  stopped: ["Stopped", "stopped"],
  failed: ["Stopped", "stopped"],
  unknown: ["Outcome unknown", "waiting"],
  checked: ["Checked", "stopped"],
  declined: ["Declined", "stopped"],
  expired: ["Expired", "stopped"],
};

// The plan card (docs/adr/0194, docs/adr/0197 step 7). Before the yes: the problem and evidence, the steps, the scope
// and limits, the end state to choose and one button worded as the action. After it: each step's receipt as it
// arrives, what the plan has used, Stop while it runs, and why it ended. The milestones also arrive as messages.
// As the desk's hero it is compact: the problem, where it stands, the choice and the buttons, with the rest one click
// away, so the yes is in view without scrolling.
export function PlanCard({
  snapshot,
  plan,
  busy,
  run,
  hero = false,
}: {
  snapshot: Snapshot;
  plan: SealedPlan;
  busy: boolean;
  run: (action: string, fields: Record<string, unknown>) => Promise<unknown>;
  hero?: boolean;
}) {
  const { canManage, canWork } = useMemberAccess();
  const now = useNow(plan.state === "running" ? 2_000 : 60_000);
  const employee = snapshot.data.employees.find((e) => e.id === plan.employeeId);
  const [endState, setEndState] = useState(plan.endState ?? plan.endStates[0]?.id ?? "");
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const proposed = plan.state === "proposed";
  const expired = proposed && Date.parse(plan.expiresAt) <= now;
  const chosen = plan.endStates.find((e) => e.id === (proposed ? endState : plan.endState));
  const through = proposed ? (chosen?.through ?? plan.steps.length - 1) : plan.through;
  const [label, tone] = stateLabels[expired ? "expired" : plan.state] ?? [plan.state, "stopped"];
  const paused = plan.state === "running" && !!snapshot.data.workControl?.paused;
  const done = plan.receipts.filter((r) => r.outcome === "done").length;
  const progress =
    plan.state === "running"
      ? `Step ${Math.min(plan.next + 1, through + 1)} of ${through + 1}: ${plan.steps[plan.next]?.label ?? ""}` +
        (plan.dispatchTaken ? " · running now" : paused ? " · waiting" : "")
      : plan.state === "completed"
        ? `All ${done} steps done.`
        : !proposed
          ? `${done} of ${through + 1} steps done.`
          : "";
  const act = async (action: string, fields: Record<string, unknown>) => {
    setError("");
    try {
      await run(action, { id: plan.id, expectedVersion: plan.version, ...fields });
    } catch (failure) {
      setError((failure as Error).message);
    }
  };
  const details = (
    <>
      <section aria-label="The change">
        <h4>The change</h4>
        <p>{plan.change}</p>
      </section>
      {plan.evidence.length > 0 && (
        <section aria-label="Evidence">
          <h4>Evidence</h4>
          <ul className="co-plan-evidence">
            {plan.evidence.map((item, index) => (
              <li key={index}>
                {item.url ? (
                  <a href={item.url} target="_blank" rel="noreferrer noopener">
                    {item.label} <ExternalLink size={12} aria-hidden="true" />
                  </a>
                ) : (
                  item.label
                )}
                {item.detail && <small> · {item.detail}</small>}
              </li>
            ))}
          </ul>
        </section>
      )}
      <section aria-label="Steps">
        <h4>Steps</h4>
        <ol className="co-plan-steps">
          {plan.steps.map((step, index) => {
            const receipt = plan.receipts.filter((r) => r.step === index).at(-1);
            const active = plan.state === "running" && index === plan.next && plan.dispatchTaken;
            const skipped = index > through;
            // Once a plan has ended, a step it never reached will not run.
            const ended = !["proposed", "running"].includes(plan.state);
            const state = receipt
              ? receipt.outcome
              : active
                ? "running"
                : skipped
                  ? "skipped"
                  : ended
                    ? "not-started"
                    : plan.state === "running" && index === plan.next
                      ? "next"
                      : "pending";
            const Icon =
              state === "done"
                ? Check
                : state === "running"
                  ? LoaderCircle
                  : state === "uncertain"
                    ? CircleHelp
                    : state === "failed" || state === "outside" || state === "not-sent"
                      ? X
                      : state === "skipped" || state === "not-started"
                        ? CircleSlash
                        : CircleDot;
            return (
              <li key={index} className={"co-plan-step co-plan-step-" + state}>
                <Icon size={15} aria-hidden="true" className={state === "running" ? "co-spin" : undefined} />
                <span>
                  {step.label}
                  {state === "skipped" && <small> · not in this plan</small>}
                  {state === "not-started" && <small> · not started</small>}
                  {state === "running" && <small> · running now</small>}
                  {receipt && (
                    <small>
                      {" "}
                      · {receipt.summary}
                      {receipt.link && (
                        <>
                          {" "}
                          <a href={receipt.link} target="_blank" rel="noreferrer noopener">
                            Open
                          </a>
                        </>
                      )}
                    </small>
                  )}
                </span>
              </li>
            );
          })}
        </ol>
      </section>
      <dl className="co-task-facts co-plan-facts">
        <div>
          <dt>Repository</dt>
          <dd>{plan.scope.target}</dd>
        </div>
        <div>
          <dt>Scope</dt>
          <dd>
            {plan.scope.areas.join(", ")} · at most {plan.scope.maxSize.toLocaleString()} {plan.scope.unit}
            {!proposed && plan.usedSize > 0 && ` (${plan.usedSize.toLocaleString()} so far)`}
            <small className="co-plan-rules">{plan.scope.rules}</small>
          </dd>
        </div>
        <div>
          <dt>Limits</dt>
          <dd>
            {proposed
              ? `Up to ${compact(plan.limits.tokens)} tokens and ${minutes(plan.limits.seconds)}` +
                (plan.limits.spendCents > 0 ? `, $${(plan.limits.spendCents / 100).toFixed(2)} spend` : ", no spend")
              : `Used ${compact(plan.usedTokens)} of ${compact(plan.limits.tokens)} tokens, ${minutes(plan.usedSeconds)} of ${minutes(plan.limits.seconds)}`}
          </dd>
        </div>
        {proposed && (
          <div>
            <dt>Expires</dt>
            <dd>
              {expired ? "Expired. Ask for a fresh plan." : "Unless approved, it expires " + until(plan.expiresAt, now)}
            </dd>
          </div>
        )}
      </dl>
    </>
  );
  return (
    <article
      className={"co-plan-card" + (hero ? " co-plan-hero" : "") + " co-plan-" + plan.state}
      aria-label={"Plan: " + plan.title}
      data-plan-id={plan.id}
    >
      <header className="co-plan-head">
        <EmployeeAvatar name={employee?.name ?? "Former employee"} roleId={employee?.roleId} />
        <span>
          {employee?.name ?? "Former employee"} · plan
          <span className={"co-state-chip co-state-" + tone}>{label}</span>
        </span>
      </header>
      <h3>{plan.title}</h3>
      <p>{plan.problem}</p>
      {hero && progress && <p className="co-plan-progress">{progress}</p>}
      {paused && (
        <p className="co-state-note co-state-note-waiting">
          New work is paused for this company. The next step waits until an owner resumes it in Companies.
        </p>
      )}
      {!hero && details}
      {proposed && !expired && (
        <fieldset className="co-plan-end" disabled={busy || !canManage}>
          <legend>When it’s done</legend>
          {plan.endStates.map((option) => (
            <label key={option.id}>
              <input
                type="radio"
                name={"end-" + plan.id}
                value={option.id}
                checked={endState === option.id}
                onChange={() => setEndState(option.id)}
              />
              <span>
                <b>{option.label}</b>
                <small>{option.note}</small>
              </span>
            </label>
          ))}
        </fieldset>
      )}
      {plan.reason && !proposed && plan.state !== "running" && (
        <p className={"co-state-note co-state-note-" + (plan.state === "unknown" ? "uncertain" : "stopped")}>
          {plan.state === "unknown" ? "What is known: " : ""}
          {plan.reason}
          {plan.state === "unknown" &&
            " It was not retried. Check the outside system, then tell " +
              (employee?.name ?? "the employee") +
              " what you find."}
        </p>
      )}
      {error && (
        <p role="alert" className="co-error">
          {error}
        </p>
      )}
      {proposed && !expired && canWork && (
        <div className="co-actions">
          {canManage ? (
            <button
              className="co-primary"
              disabled={busy}
              onClick={() => void act("sealed.approve", { digest: plan.digest, decision: endState })}
            >
              {chosen?.action ?? "Approve"}
            </button>
          ) : (
            <span className="co-muted">Only an owner can approve a plan.</span>
          )}
          {!declining ? (
            <button disabled={busy} onClick={() => setDeclining(true)}>
              Decline
            </button>
          ) : (
            <span className="co-plan-decline">
              <input
                aria-label="Why decline (optional)"
                placeholder="Why not? (optional)"
                value={reason}
                maxLength={600}
                onChange={(event) => setReason(event.target.value)}
              />
              <button disabled={busy} onClick={() => void act("sealed.decline", { body: reason.trim() || undefined })}>
                Decline plan
              </button>
            </span>
          )}
        </div>
      )}
      {plan.state === "unknown" && canWork && (
        <div className="co-actions co-plan-decline">
          <input
            aria-label="What you found"
            placeholder="What did you find? (optional)"
            value={reason}
            maxLength={600}
            onChange={(event) => setReason(event.target.value)}
          />
          <button disabled={busy} onClick={() => void act("sealed.acknowledge", { body: reason.trim() || undefined })}>
            Mark as checked
          </button>
        </div>
      )}
      {plan.state === "running" && canWork && (
        <div className="co-actions">
          <button disabled={busy} onClick={() => void act("sealed.stop", {})}>
            Stop
          </button>
          <span className="co-muted">Steps already taken stay taken; the next one won’t start.</span>
        </div>
      )}
      {hero && (
        <details className="co-plan-details">
          <summary>{proposed ? "The change, evidence, steps and scope" : "Steps, receipts and scope"}</summary>
          {details}
        </details>
      )}
    </article>
  );
}
