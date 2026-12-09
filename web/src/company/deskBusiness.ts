// What the desk leads with (docs/adr/0204-the-business-first-desk.md): the company's weekly numbers, honest about the
// weeks nobody recorded, and which waiting items are decisions for today and which are old reads to fold away.
// Pure functions; no browser.
import type { Chart, Reading, Snapshot } from "./api";

const day = 24 * 60 * 60_000;
// A read or a close-out untouched for this long is folded under "older items" instead of standing in the queue.

export type DeskPoint = { week: string; value?: number };
export type DeskNumber = {
  name: string;
  // One point per week shown, oldest first. A week nobody recorded has no value: a gap, never a zero.
  points: DeskPoint[];
  latest?: { week: string; value: number };
  // The value for the week before the latest one, when that week was recorded.
  previous?: number;
};
export type DeskStep = { name: string; value?: number; share?: number };
export type DeskBusiness = {
  employeeId: string;
  numbers: DeskNumber[];
  steps?: { title: string; week?: string; values: DeskStep[] };
  // When the newest weekly numbers were saved, and for which week.
  recordedAt?: string;
  latestWeek?: string;
  // More than one full week has passed with nothing recorded (or nothing was ever recorded).
  quiet: boolean;
  quietDays?: number;
};

// The Monday of the viewer's current week, as yyyy-MM-dd (weekly numbers are saved under their Monday).
export function mondayOf(now: number): string {
  const date = new Date(now);
  const monday = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  return monday.toISOString().slice(0, 10);
}

export function addWeeks(week: string, by: number): string {
  const date = new Date(`${week}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + by * 7);
  return date.toISOString().slice(0, 10);
}

const valueOf = (reading: Reading | undefined, name: string) =>
  reading?.values.find((item) => item.name.toLowerCase() === name.toLowerCase())?.value;

const unique = (names: string[]) =>
  names.filter((name, i) => names.findIndex((other) => other.toLowerCase() === name.toLowerCase()) === i);

// The charts an employee's Stats page shows: saved ones first, in their saved order, then any default the layout
// does not list yet. Core's EffectiveLayout and the Stats page do the same.
export function statsCharts(snapshot: Snapshot, employeeId: string): Chart[] {
  const defaults = snapshot.data.chartDefaults?.[employeeId] ?? [];
  const saved = snapshot.data.dashboards?.find((d) => d.id === employeeId)?.charts ?? [];
  const ids = new Set(defaults.map((chart) => chart.id));
  return [
    ...saved.filter((chart) => ids.has(chart.id) || chart.id.includes(":custom:")),
    ...defaults.filter((chart) => !saved.some((s) => s.id === chart.id)),
  ].filter((chart) => !chart.hidden);
}

// The desk's numbers come from one employee's Stats page: whoever has recorded weekly numbers (the preferred
// employee first), else whoever has a steps chart, else the first with any chart. With a steps chart (a goal
// ladder), the two headline numbers are the first recorded step and the one after it; without one they are the
// page's first two single-number charts. The owner changes either by editing that Stats page.
export function deskBusiness(snapshot: Snapshot, now: number, prefer?: string, weeks = 8): DeskBusiness | undefined {
  const d = snapshot.data;
  const readingsOf = (id: string) =>
    (d.readings ?? []).filter((reading) => reading.employeeId === id).sort((a, b) => a.week.localeCompare(b.week));
  const candidates = d.employees
    .filter((e) => e.state === "active" && statsCharts(snapshot, e.id).length)
    .sort((a, b) => Number(b.id === prefer) - Number(a.id === prefer));
  const employee =
    candidates.find((e) => readingsOf(e.id).length) ??
    candidates.find((e) => statsCharts(snapshot, e.id).some((chart) => chart.kind === "steps")) ??
    candidates[0];
  if (!employee) return undefined;

  const charts = statsCharts(snapshot, employee.id);
  const readings = readingsOf(employee.id);
  const recorded = (name: string) => readings.some((reading) => valueOf(reading, name) !== undefined);
  const ladder = charts.find((chart) => chart.kind === "steps" && chart.measures.length > 1);
  const singles = charts.filter((chart) => chart.measures.length === 1).map((chart) => chart.measures[0]!);
  let lead: string[] = [];
  if (ladder) {
    const first = Math.max(0, ladder.measures.findIndex(recorded));
    lead = ladder.measures.slice(first, first + 2);
    if (lead.length < 2) lead = ladder.measures.slice(-2);
  }
  const names = unique([...lead, ...singles]).slice(0, 2);

  const latest = readings.at(-1);
  const lastFull = addWeeks(mondayOf(now), -1);
  const end = latest && latest.week > lastFull ? latest.week : lastFull;
  const span = Array.from({ length: weeks }, (_, i) => addWeeks(end, i - (weeks - 1)));
  const byWeek = new Map(readings.map((reading) => [reading.week, reading]));
  const numbers = names.map((name): DeskNumber => {
    const last = readings.filter((reading) => valueOf(reading, name) !== undefined).at(-1);
    return {
      name,
      points: span.map((week) => ({ week, value: valueOf(byWeek.get(week), name) })),
      latest: last ? { week: last.week, value: valueOf(last, name)! } : undefined,
      previous: last ? valueOf(byWeek.get(addWeeks(last.week, -1)), name) : undefined,
    };
  });
  const recordedAt = readings
    .map((reading) => reading.recordedAt)
    .sort((a, b) => Date.parse(a) - Date.parse(b))
    .at(-1);
  const sinceSaved = recordedAt ? Math.floor((now - Date.parse(recordedAt)) / day) : undefined;
  return {
    employeeId: employee.id,
    numbers,
    steps: ladder && {
      title: ladder.title,
      week: latest?.week,
      values: ladder.measures.map((name, i) => {
        const value = valueOf(latest, name);
        const before = i ? valueOf(latest, ladder.measures[i - 1]!) : undefined;
        return { name, value, share: value !== undefined && before ? Math.round((value / before) * 100) : undefined };
      }),
    },
    recordedAt,
    latestWeek: latest?.week,
    quiet: !latest || latest.week < addWeeks(lastFull, -1),
    quietDays: sinceSaved !== undefined && !Number.isNaN(sinceSaved) ? Math.max(0, sinceSaved) : undefined,
  };
}

// Whole days something has waited, or nothing when its time is unknown.
export function waitingDays(at: string | undefined, now: number): number | undefined {
  const time = Date.parse(at ?? "");
  return Number.isNaN(time) ? undefined : Math.max(0, Math.floor((now - time) / day));
}

// A decision is something only the owner can settle: approve or decline, pick one of several drafts, restart
// recurring work, resolve paused or unknown work (docs/adr/0208-the-desk-counts-decisions.md). A single result to
// read, a finished task to close out, a source to compare or an expired preparation to clear is not one.
export function isDecision(need: { kind: string; detail: string }) {
  switch (need.kind) {
    case "completion":
      return false;
    case "review":
      return /^\d+ drafts/.test(need.detail);
    case "business-freshness":
      return /paused/i.test(need.detail);
    case "authorization":
      return !/expired/i.test(need.detail);
    default:
      return true;
  }
}

// The desk's queue: the first decision leads, the other decisions follow, and everything else is to read or close
// out. Nothing is dropped: every item is in exactly one of the three, in the order it arrived.
export function splitNeeds<T extends { kind: string; detail: string }>(needs: T[]) {
  const decisions = needs.filter(isDecision);
  return {
    lead: decisions[0] as T | undefined,
    after: decisions.slice(1),
    reading: needs.filter((need) => !isDecision(need)),
  };
}
