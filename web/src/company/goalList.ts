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

// The places a new goal can take: "1 · most important" down to "last".
export function goalPlaces(count: number) {
  return Array.from({ length: count + 1 }, (_, i) => ({
    value: String(i + 1),
    label: i === 0 ? "1 · most important" : i === count ? `${i + 1} · last` : String(i + 1),
  }));
}
