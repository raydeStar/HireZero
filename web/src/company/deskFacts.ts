// What the desk reads from a snapshot (docs/adr/0199-the-stream-desk-and-item-reader.md): the conversation it opens for
// an employee, whether there is enough work for a desk at all, the weekly numbers and what finished in the last day.
// Pure functions; no browser.
import type { Employee, SealedPlan, Snapshot, Work } from "./api";
import { workTitle } from "./Cockpit";
import { startedWork } from "./GoalStart";
import { leadEmployee } from "./TeamNote";

const day = 24 * 60 * 60_000;

// The conversation the desk opens: the employee's private thread with the most recent hands-on work (a goal's
// thread, say), else their first private conversation. Scheduled rounds lead through their own card instead.
export function deskThread(snapshot: Snapshot, employee: Employee): string | undefined {
  const d = snapshot.data;
  const mine = d.threads.filter((t) => t.employeeId === employee.id && (t.scope ?? "employee") === "employee");
  if (!mine.length) return undefined;
  const times = d.taskTimes ?? {};
  const updated = (t: Work) => Date.parse(times[t.id]?.updated ?? "") || 0;
  const recent = d.tasks
    .filter((t) => t.employeeId === employee.id && !t.scheduleRunId && mine.some((m) => m.id === t.threadId))
    .sort((a, b) => updated(b) - updated(a))[0];
  return recent?.threadId ?? mine[0]!.id;
}

// The desk needs an active employee with a private conversation, and some work begun.
export function deskReady(snapshot: Snapshot) {
  const lead = leadEmployee(snapshot);
  return (
    !!lead &&
    !!deskThread(snapshot, lead) &&
    (snapshot.data.tasks.some(startedWork) || !!snapshot.data.sealedPlans?.length)
  );
}

// The latest weekly number per measure across the team, with the week before for comparison.
export function scorecard(snapshot: Snapshot) {
  const live = new Set(snapshot.data.employees.filter((e) => e.state !== "retired").map((e) => e.id));
  const byMeasure = new Map<string, { name: string; week: string; value: number; previous?: number }>();
  const readings = (snapshot.data.readings ?? [])
    .filter((reading) => live.has(reading.employeeId))
    .sort((a, b) => a.week.localeCompare(b.week));
  for (const reading of readings)
    for (const item of reading.values) {
      const key = item.name.toLowerCase();
      const known = byMeasure.get(key);
      byMeasure.set(key, {
        name: item.name,
        week: reading.week,
        value: item.value,
        previous: known && known.week !== reading.week ? known.value : known?.previous,
      });
    }
  return [...byMeasure.values()];
}

// What finished or was decided in the last day: results and decisions, not the queue again.
type Finished =
  | { id: string; title: string; outcome: string; at: string; task: Work; plan?: undefined }
  | { id: string; title: string; outcome: string; at: string; plan: SealedPlan; task?: undefined };

const planOutcomes: Record<string, string> = {
  completed: "Plan done",
  stopped: "Plan stopped",
  failed: "Plan stopped",
  declined: "Plan declined",
  checked: "Plan checked",
};

// What finished or was decided in the last day: results and decisions, not the queue again. Plans count too.
export function doneSince(snapshot: Snapshot, now: number): Finished[] {
  const times = snapshot.data.taskTimes ?? {};
  const recent = (at?: string | null): at is string => !!at && now - Date.parse(at) < day;
  const tasks = snapshot.data.tasks
    .filter((t) => (t.kind ?? "work") === "work" && ["completed", "cancelled", "canceled"].includes(t.state))
    .map((t) => ({
      id: t.id,
      title: workTitle(snapshot, t),
      outcome: t.state === "completed" ? "Done" : "Declined",
      at: times[t.id]?.updated ?? "",
      task: t,
    }));
  const plans = (snapshot.data.sealedPlans ?? [])
    .filter((p) => p.state in planOutcomes)
    .map((p) => ({ id: p.id, title: p.title, outcome: planOutcomes[p.state]!, at: p.finishedAt ?? "", plan: p }));
  return [...tasks, ...plans].filter((item) => recent(item.at)).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
