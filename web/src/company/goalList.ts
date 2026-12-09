// The owner's ranked goals (docs/adr/0207-ranked-goals.md), as the desk lists them. Pure functions; no browser.
import type { Goal } from "./api";

export const goalLimit = 5;

// The owner's goals in their order, and the ones reached or dropped, newest first.
export function rankedGoals(goals: Goal[] = []) {
  return {
    active: goals.filter((g) => g.state === "active").sort((a, b) => a.rank - b.rank),
    closed: goals
      .filter((g) => g.state !== "active")
      .sort((a, b) => (b.closedAt ?? "").localeCompare(a.closedAt ?? "")),
  };
}

const placeNames = ["Top priority", "Second", "Third", "Fourth", "Fifth"];

// The places a new goal can take, in words: "Top priority", "Second", … with the last one marked.
export function goalPlaces(count: number) {
  return Array.from({ length: count + 1 }, (_, i) => ({
    value: String(i + 1),
    label: i > 0 && i === count ? `${placeNames[i] ?? i + 1} (last)` : (placeNames[i] ?? String(i + 1)),
  }));
}

// A role's suggested goal, split into a short title (its first sentence) and the reason after it, if any.
export function suggestedGoal(text: string) {
  const words = text.trim().replace(/\s+/g, " ");
  const split = words.match(/^(.+?[.!?])\s+(.+)$/);
  const title = (split ? split[1] : words).replace(/[.!]+$/, "");
  return { title, why: split?.[2] };
}
