import { useState } from "react";
import { Check, X } from "lucide-react";
import type { Ask, AskStep } from "./api";
import { askStepLength, closedLine, droppedSteps, keptSteps, queueLabel, stepEdit } from "./askSteps";

// Work an employee offered on its own (docs/adr/0205): its question and the steps it would take. Someone who can work
// may reword a step, drop it and put it back; one yes puts each kept step on the work queue. Every change is saved
// against the ask's version, so two people never answer different lists.
export function AskCard({
  ask,
  canWork,
  busy,
  run,
  heading = true,
}: {
  ask: Ask;
  canWork: boolean;
  busy: boolean;
  run: (action: string, fields: Record<string, unknown>) => Promise<unknown>;
  // The desk's lead card already shows the question as its headline.
  heading?: boolean;
}) {
  const [editing, setEditing] = useState<{ id: string; text: string }>();
  const [working, setWorking] = useState(false);
  if (ask.state === "replaced") return null;
  const closed = closedLine(ask);
  if (closed)
    return (
      <p className="hz-ask-closed" data-ask-id={ask.id}>
        {ask.state === "queued" && <Check size={14} aria-hidden="true" />}
        <span>
          <b>{ask.question}</b> {closed}
        </span>
      </p>
    );
  const send = async (action: string, fields: Record<string, unknown> = {}) => {
    setWorking(true);
    try {
      await run(action, { id: ask.id, expectedVersion: ask.version, ...fields });
    } finally {
      setWorking(false);
    }
  };
  const save = async (step: AskStep) => {
    const text = editing ? stepEdit(step, editing.text) : undefined;
    setEditing(undefined);
    if (text) await send("ask.step", { name: step.id, decision: "change", body: text });
  };
  const off = busy || working;
  const kept = keptSteps(ask);
  const dropped = droppedSteps(ask);
  return (
    <section className="hz-ask" aria-label="Work offered" data-ask-id={ask.id}>
      {heading && <h4 className="hz-ask-question">{ask.question}</h4>}
      <p className="hz-eyebrow">I will</p>
      <ol className="hz-ask-steps">
        {kept.map((step, i) => (
          <li key={step.id}>
            <span className="hz-ask-number" aria-hidden="true">
              {i + 1}
            </span>
            {editing?.id === step.id ? (
              <form
                className="hz-ask-edit"
                onSubmit={(event) => {
                  event.preventDefault();
                  void save(step);
                }}
              >
                <input
                  autoFocus
                  aria-label={`Step ${i + 1}`}
                  maxLength={askStepLength}
                  value={editing.text}
                  onChange={(event) => setEditing({ id: step.id, text: event.target.value })}
                  onKeyDown={(event) => event.key === "Escape" && setEditing(undefined)}
                />
                <button className="hz-button" type="submit" disabled={off}>
                  Save
                </button>
                <button className="hz-link" type="button" onClick={() => setEditing(undefined)}>
                  Cancel
                </button>
              </form>
            ) : (
              <>
                <span className="hz-ask-text">
                  {step.text}
                  {step.original && <small title={`I wrote: ${step.original}`}>changed by you</small>}
                </span>
                {canWork && (
                  <span className="hz-ask-tools">
                    <button
                      className="hz-link"
                      disabled={off}
                      onClick={() => setEditing({ id: step.id, text: step.text })}
                    >
                      Change
                    </button>
                    <button
                      className="hz-ask-x"
                      disabled={off}
                      aria-label={`Leave out step ${i + 1}: ${step.text}`}
                      title="Leave this step out. You can put it back."
                      onClick={() => void send("ask.step", { name: step.id, decision: "remove" })}
                    >
                      <X size={16} aria-hidden="true" />
                    </button>
                  </span>
                )}
              </>
            )}
          </li>
        ))}
      </ol>
      {dropped.length > 0 && (
        <ul className="hz-ask-dropped" aria-label="Left out">
          {dropped.map((step) => (
            <li key={step.id}>
              <span>
                <b>Left out:</b> <s>{step.text}</s>
              </span>
              {canWork && (
                <button
                  className="hz-link"
                  disabled={off}
                  onClick={() => void send("ask.step", { name: step.id, decision: "restore" })}
                >
                  Put back
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {canWork ? (
        <div className="hz-actions">
          <button
            className="hz-button hz-button-strong"
            disabled={off || !kept.length || !!editing}
            onClick={() => void send("ask.approve")}
          >
            {queueLabel(ask)}
          </button>
          <button className="hz-link" disabled={off} onClick={() => void send("ask.decline")}>
            No thanks
          </button>
          <span className="hz-meta">Nothing is on my work queue until you say yes.</span>
        </div>
      ) : (
        <p className="hz-meta">An approver or owner can answer this.</p>
      )}
    </section>
  );
}
