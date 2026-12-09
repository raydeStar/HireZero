import { useState } from "react";
import { ArrowDown, ArrowUp, Check, Pencil, Plus, X } from "lucide-react";
import type { Employee, Goal, Snapshot, Work } from "./api";
import { Modal } from "./Modal";
import { GoalStart, goalStartDraft } from "./GoalStart";
import { goalLimit, goalPlaces, rankedGoals, suggestedGoal } from "./goalList";

type Run = (action: string, fields: Record<string, unknown>) => Promise<unknown>;

// "Not now" on a role's suggested goal is remembered in this browser until the role's goal changes.
const dismissKey = "hirezero.goalSuggestion.dismissed";
function dismissedSuggestion() {
  try {
    return localStorage.getItem(dismissKey) ?? "";
  } catch {
    return "";
  }
}
function dismissSuggestion(text: string) {
  try {
    localStorage.setItem(dismissKey, text);
  } catch {
    // Private mode: the suggestion is hidden until the page reloads.
  }
  return text;
}

// Your goals (docs/adr/0207-ranked-goals.md): the owner's goals, ranked, at the top of the desk. Moving one changes
// what every employee aims at first. Nothing here starts, queues or approves work.
export function GoalsPanel({
  snapshot,
  canManage,
  busy,
  run,
  suggestion,
  onNew,
}: {
  snapshot: Snapshot;
  canManage: boolean;
  busy: boolean;
  run: Run;
  // A goal a role already holds (Marketing's goal ladder), offered while the list is empty.
  suggestion?: { who: string; text: string };
  onNew: () => void;
}) {
  const { active, closed } = rankedGoals(snapshot.data.goals);
  const [editing, setEditing] = useState("");
  const [words, setWords] = useState("");
  const [showClosed, setShowClosed] = useState(false);
  const full = active.length >= goalLimit;
  const [dismissed, setDismissed] = useState(dismissedSuggestion);
  const offer = suggestion && suggestion.text !== dismissed ? suggestedGoal(suggestion.text) : undefined;

  async function save(goal: Goal) {
    if (words.trim() && words.trim() !== goal.text)
      await run("goal.edit", { id: goal.id, expectedVersion: goal.version, body: words.trim() });
    setEditing("");
  }

  return (
    <section className="hz-panel hz-goals" aria-label="Your goals">
      <header className="hz-panel-head">
        <div>
          <h3>Your goals</h3>
          <p className="hz-meta">
            {active.length
              ? "Your team works on the top one first, then down the list. Move a goal to change that."
              : "Tell your team what matters most. They work on your top goal first."}
          </p>
        </div>
        {canManage && (
          <button
            className="hz-button"
            disabled={full}
            title={full ? `You have ${goalLimit} goals. Mark one done or drop it to add another.` : undefined}
            onClick={onNew}
          >
            <Plus size={16} aria-hidden="true" /> Add a goal
          </button>
        )}
      </header>
      {!active.length && (
        <div className="hz-goals-empty">
          {offer ? (
            <div className="hz-goal-suggest">
              <p className="hz-eyebrow">Suggested by {suggestion!.who}</p>
              <p className="hz-goal-suggest-title">{offer.title}</p>
              {offer.why && (
                <details className="hz-meta">
                  <summary>Why this goal</summary>
                  {offer.why}
                </details>
              )}
              {canManage && (
                <div className="hz-actions">
                  <button
                    className="hz-button hz-button-strong"
                    disabled={busy}
                    onClick={() => void run("goal.add", { body: offer.title.slice(0, 200), name: "1" })}
                  >
                    Make it my top goal
                  </button>
                  <button className="hz-button" onClick={() => setDismissed(dismissSuggestion(suggestion!.text))}>
                    Not now
                  </button>
                </div>
              )}
            </div>
          ) : (
            <p className="hz-meta">No goals yet.</p>
          )}
        </div>
      )}
      {!!active.length && (
        <ol className="hz-goal-list">
          {active.map((goal, i) => (
            <li key={goal.id} className={i === 0 ? "hz-goal hz-goal-first" : "hz-goal"}>
              <span className="hz-goal-rank" aria-label={i === 0 ? "Top priority" : `Priority ${i + 1}`}>
                {i + 1}
              </span>
              {editing === goal.id ? (
                <form
                  className="hz-goal-edit"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void save(goal);
                  }}
                >
                  <input
                    aria-label={`Goal ${i + 1}`}
                    value={words}
                    maxLength={200}
                    autoFocus
                    onChange={(event) => setWords(event.target.value)}
                    onKeyDown={(event) => event.key === "Escape" && setEditing("")}
                  />
                  <button className="hz-button hz-button-strong" disabled={busy || !words.trim()}>
                    Save
                  </button>
                  <button className="hz-button" type="button" onClick={() => setEditing("")}>
                    Cancel
                  </button>
                </form>
              ) : (
                <p className="hz-goal-text">
                  {goal.text}
                  {i === 0 && active.length > 1 && <span className="hz-goal-tag">Top priority</span>}
                </p>
              )}
              {canManage && editing !== goal.id && (
                <span className="hz-goal-tools">
                  <button
                    className="hz-icon"
                    disabled={busy || i === 0}
                    title="Move up"
                    aria-label={`Move goal ${i + 1} up`}
                    onClick={() =>
                      void run("goal.move", { id: goal.id, expectedVersion: goal.version, name: String(i) })
                    }
                  >
                    <ArrowUp size={16} aria-hidden="true" />
                  </button>
                  <button
                    className="hz-icon"
                    disabled={busy || i === active.length - 1}
                    title="Move down"
                    aria-label={`Move goal ${i + 1} down`}
                    onClick={() =>
                      void run("goal.move", { id: goal.id, expectedVersion: goal.version, name: String(i + 2) })
                    }
                  >
                    <ArrowDown size={16} aria-hidden="true" />
                  </button>
                  <button
                    className="hz-icon"
                    disabled={busy}
                    title="Reword"
                    aria-label={`Reword goal ${i + 1}`}
                    onClick={() => {
                      setWords(goal.text);
                      setEditing(goal.id);
                    }}
                  >
                    <Pencil size={15} aria-hidden="true" />
                  </button>
                  <button
                    className="hz-icon"
                    disabled={busy}
                    title="Mark reached"
                    aria-label={`Mark goal ${i + 1} reached`}
                    onClick={() =>
                      void run("goal.close", { id: goal.id, expectedVersion: goal.version, decision: "done" })
                    }
                  >
                    <Check size={16} aria-hidden="true" />
                  </button>
                  <button
                    className="hz-icon"
                    disabled={busy}
                    title="Drop this goal"
                    aria-label={`Drop goal ${i + 1}`}
                    onClick={() =>
                      void run("goal.close", { id: goal.id, expectedVersion: goal.version, decision: "dropped" })
                    }
                  >
                    <X size={16} aria-hidden="true" />
                  </button>
                </span>
              )}
            </li>
          ))}
        </ol>
      )}
      {!!closed.length && (
        <div className="hz-panel-note hz-goals-closed">
          <button className="hz-link" aria-expanded={showClosed} onClick={() => setShowClosed(!showClosed)}>
            {showClosed ? "Hide" : "Show"} {closed.length === 1 ? "1 earlier goal" : `${closed.length} earlier goals`}
          </button>
          {showClosed && (
            <ul>
              {closed.map((goal) => (
                <li key={goal.id}>
                  <span className={"hz-badge " + (goal.state === "done" ? "hz-badge-on" : "hz-badge-quiet")}>
                    {goal.state === "done" ? "Reached" : "Dropped"}
                  </span>
                  <span>{goal.text}</span>
                  {canManage && (
                    <button
                      className="hz-link"
                      disabled={busy || full}
                      onClick={() => void run("goal.reopen", { id: goal.id, expectedVersion: goal.version })}
                    >
                      Bring it back
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

const examples = ["Get more people in the door this week", "Promote our spring event", "Get ten new sign-ups a week"];

// New goal, in a dialog: a goal for the team to aim at, in the place the owner picks. The one-off draft that the
// work queue's "+" used to start (GoalStart) is one choice away in the same dialog.
export function NewGoalModal({
  snapshot,
  busy,
  run,
  onClose,
  refresh,
  openWork,
  onBusiness,
  onResumeHire,
}: {
  snapshot: Snapshot;
  busy: boolean;
  run: Run;
  onClose: () => void;
  refresh: () => Promise<void>;
  openWork: (task: Work) => void;
  onBusiness?: () => void;
  onResumeHire?: (employee: Employee) => void;
}) {
  const { active } = rankedGoals(snapshot.data.goals);
  const [text, setText] = useState("");
  const [place, setPlace] = useState(String(active.length + 1));
  const [draft, setDraft] = useState<{ text: string; request: number } | undefined>(() =>
    goalStartDraft() ? { text: "", request: 0 } : undefined,
  );
  const [error, setError] = useState("");
  const full = active.length >= goalLimit;

  async function add() {
    const body = text.trim();
    if (!body) return setError("Write the goal in a sentence.");
    setError("");
    const saved = await run("goal.add", { body, name: place });
    if (saved) onClose();
  }

  return (
    <Modal label="New goal" className="co-dialog-layer" onClose={onClose}>
      <section className="co-dialog hz-goal-dialog">
        <div className="hz-desk hz-desk-inset">
          <header className="hz-goal-dialog-head">
            <h2>{draft ? "Get a first draft" : "New goal"}</h2>
            <button className="fe-icon-button" aria-label="Close" onClick={onClose}>
              <X size={18} />
            </button>
          </header>
          {draft ? (
            <>
              <GoalStart
                snapshot={snapshot}
                refresh={refresh}
                openWork={(task) => {
                  onClose();
                  openWork(task);
                }}
                onBusiness={onBusiness}
                onResumeHire={onResumeHire}
                nextGoal={draft.request ? draft : undefined}
              />
              <button className="hz-link" onClick={() => setDraft(undefined)}>
                Back to the goal
              </button>
            </>
          ) : (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void add();
              }}
            >
              <label className="hz-goal-field">
                <span>What do you want to happen?</span>
                <textarea
                  rows={3}
                  maxLength={200}
                  value={text}
                  data-autofocus
                  placeholder={examples[0]}
                  onChange={(event) => setText(event.target.value)}
                />
              </label>
              <div className="hz-goal-examples" aria-label="Examples">
                {examples.map((example) => (
                  <button key={example} type="button" className="hz-chip" onClick={() => setText(example)}>
                    {example}
                  </button>
                ))}
              </div>
              {!!active.length && (
                <label className="hz-goal-field">
                  <span>How important is it?</span>
                  <select value={place} onChange={(event) => setPlace(event.target.value)}>
                    {goalPlaces(active.length).map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <p className="hz-meta">
                Your team works on the top goal first, then down the list. Adding a goal starts nothing and spends
                nothing.
              </p>
              {full && (
                <p className="hz-meta" role="alert">
                  You have {goalLimit} goals. Mark one done or drop it on the desk to add another.
                </p>
              )}
              {error && (
                <p className="hz-meta" role="alert">
                  {error}
                </p>
              )}
              <div className="hz-actions">
                <button className="hz-button hz-button-strong" disabled={busy || full || !text.trim()}>
                  Add goal
                </button>
                {onBusiness && (
                  <button
                    type="button"
                    className="hz-button"
                    disabled={!text.trim()}
                    title="Writes one private draft for this, with its cost shown before anything runs"
                    onClick={() => setDraft({ text: text.trim(), request: 1 })}
                  >
                    Get a one-off draft instead
                  </button>
                )}
              </div>
            </form>
          )}
        </div>
      </section>
    </Modal>
  );
}
