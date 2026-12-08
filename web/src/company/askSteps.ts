// What an ask's card says (docs/adr/0205-asks-with-steps.md). Pure functions; no host or browser.
import type { Ask, AskStep } from "./api";

export const askStepLength = 200;

export function keptSteps(ask: Pick<Ask, "steps">): AskStep[] {
  return ask.steps.filter((step) => !step.removed);
}

export function droppedSteps(ask: Pick<Ask, "steps">): AskStep[] {
  return ask.steps.filter((step) => step.removed);
}

const steps = (count: number) => (count === 1 ? "1 step" : `${count} steps`);

// The yes button names exactly what it does: how many cards land on the work queue.
export function queueLabel(ask: Pick<Ask, "steps">): string {
  const kept = keptSteps(ask).length;
  return kept ? `Add ${steps(kept)} to the work queue` : "No steps left to add";
}

// What a closed ask says in the conversation, in the employee's words.
export function closedLine(ask: Pick<Ask, "state" | "steps" | "tasks">): string | undefined {
  if (ask.state === "queued") {
    const left = droppedSteps(ask).length;
    return (
      `${steps(ask.tasks?.length ?? keptSteps(ask).length)} added to my work queue` +
      (left ? `; ${left} left out.` : ".")
    );
  }
  return ask.state === "declined" ? "You said no to this. Nothing was added to my work queue." : undefined;
}

// A step's new words as they will be saved: one line, trimmed. Empty or unchanged words save nothing.
export function stepEdit(step: AskStep, typed: string): string | undefined {
  const text = typed.replace(/\s+/g, " ").trim().slice(0, askStepLength);
  return !text || text === step.text ? undefined : text;
}
