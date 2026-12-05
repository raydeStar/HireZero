import { useEffect, useState, type FormEvent } from "react";
import { api } from "../lib/api";
import { command, type Employee, type Reading, type Snapshot, type TrackedNumber, type TrackedSource } from "./api";

// Numbers a Stats page tracks beyond the role's own (docs/adr/0202-tracked-numbers.md), and the weekly form that
// records every number on the page. Core keeps one reading per week; saving here keeps the week's other numbers.

export const trackedSources: { value: TrackedSource; label: string; count?: keyof SiteWeek }[] = [
  { value: "owner", label: "I’ll count it each week" },
  { value: "site:visitors", label: "Site analytics: visitors", count: "visitors" },
  { value: "site:page-views", label: "Site analytics: page views", count: "pageViews" },
  { value: "site:sign-ups", label: "Site analytics: sign-ups", count: "signUps" },
  { value: "site:new-accounts", label: "Site analytics: new accounts", count: "accounts" },
];

export function sourceText(source: TrackedSource) {
  return source === "owner"
    ? "Counted by you each week, saved in HireZero"
    : `${trackedSources.find((s) => s.value === source)?.label ?? "Site analytics"}, filled in for you to check and save`;
}

export function trackedOf(snapshot: Snapshot, employeeId: string, name: string) {
  return (snapshot.data.trackedNumbers ?? []).find(
    (t) => t.employeeId === employeeId && t.name.toLowerCase() === name.toLowerCase(),
  );
}

type SiteDay = {
  day: string;
  visitors: number | null;
  pageViews: number | null;
  signUps: number | null;
  accounts: number | null;
};
type SiteWeek = { visitors?: number; pageViews?: number; signUps?: number; accounts?: number };

// A week's totals from the connected site's daily counts (docs/adr/0173): a count is left out unless kept every day.
function siteWeek(days: SiteDay[]): SiteWeek {
  const total = (key: keyof SiteWeek) =>
    days.length && days.every((d) => typeof d[key] === "number")
      ? days.reduce((sum, d) => sum + (d[key] as number), 0)
      : undefined;
  return {
    visitors: total("visitors"),
    pageViews: total("pageViews"),
    signUps: total("signUps"),
    accounts: total("accounts"),
  };
}

const iso = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const addDays = (day: string, days: number) => {
  const [y, m, d] = day.split("-").map(Number);
  return iso(new Date(y, m - 1, d + days));
};
const mondayOf = (date: Date) => {
  const local = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  local.setDate(local.getDate() - ((local.getDay() + 6) % 7));
  return iso(local);
};
const label = (week: string) =>
  new Date(week + "T12:00:00").toLocaleDateString(undefined, { month: "short", day: "numeric" });

// One week's numbers for every number on the page. A tracked site count fills its box for a finished week when the
// box is blank; nothing is saved until the owner saves.
export function WeekNumbers({
  snapshot,
  employee,
  names,
  readings,
  refresh,
}: {
  snapshot: Snapshot;
  employee: Employee;
  names: string[];
  readings: Reading[];
  refresh: () => Promise<void>;
}) {
  const thisWeek = mondayOf(new Date()),
    lastWeek = addDays(thisWeek, -7);
  const [week, setWeek] = useState(readings.some((r) => r.week === lastWeek) ? thisWeek : lastWeek);
  const existing = readings.find((r) => r.week === week);
  const [values, setValues] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  // The form is closed until the owner opens it; a site count is only looked up for an open form.
  const [open, setOpen] = useState(false);
  const valueOf = (name: string) =>
    existing?.values.find((v) => v.name.toLowerCase() === name.toLowerCase())?.value?.toString() ?? "";
  const key = names.join("\n");
  useEffect(() => {
    setValues(Object.fromEntries(names.map((name) => [name, valueOf(name)])));
  }, [week, existing?.version, key]);
  useEffect(() => setMessage(""), [week]);
  const siteNames = names
    .map((name) => ({
      name,
      count: trackedSources.find((s) => s.value === trackedOf(snapshot, employee.id, name)?.source)?.count,
    }))
    .filter((entry) => entry.count !== undefined);
  useEffect(() => {
    const last = addDays(week, 6);
    if (!open || !siteNames.length || last >= iso(new Date())) return;
    let active = true;
    void api<{ rows: SiteDay[] }>(
      `/company/employees/${encodeURIComponent(employee.id)}/analytics/daily?` +
        new URLSearchParams({ start: week, end: last }),
    )
      .then((report) => {
        if (!active) return;
        const totals = siteWeek(report.rows);
        setValues((v) => {
          const next = { ...v };
          for (const { name, count } of siteNames)
            if (!next[name]?.trim() && totals[count!] !== undefined) next[name] = String(totals[count!]);
          return next;
        });
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [open, week, existing?.version, key]);

  async function save(e: FormEvent) {
    e.preventDefault();
    const entries = names
      .map((name) => ({ name, text: (values[name] ?? "").replace(/[,\s]/g, "") }))
      .filter((v) => v.text);
    if (entries.some((v) => !/^\d+(\.\d{1,2})?$/.test(v.text))) return setMessage("Use numbers such as 1200 or 4.5.");
    // The week's numbers this form does not show are kept as they were.
    const kept = (existing?.values ?? []).filter((v) => !names.some((n) => n.toLowerCase() === v.name.toLowerCase()));
    const body = [...kept, ...entries.map((v) => ({ name: v.name, value: Number(v.text) }))];
    if (!body.length) return setMessage("Enter at least one number.");
    setBusy(true);
    setMessage("");
    try {
      await command("reading.record", {
        employeeId: employee.id,
        name: week,
        expectedVersion: existing?.version ?? 0,
        body: JSON.stringify(body),
      });
      setMessage("Saved.");
      await refresh();
    } catch (err) {
      setMessage((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!names.length) return null;
  return (
    <details className="co-week-numbers" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Enter numbers for a week</summary>
      <form onSubmit={(e) => void save(e)}>
        <label>
          Week
          <select value={week} onChange={(e) => setWeek(e.target.value)}>
            <option value={thisWeek}>This week (from {label(thisWeek)})</option>
            <option value={lastWeek}>Last week (from {label(lastWeek)})</option>
          </select>
        </label>
        <div className="co-week-inputs">
          {names.map((name) => (
            <label key={name}>
              {name}
              <input
                inputMode="decimal"
                value={values[name] ?? ""}
                placeholder="–"
                onChange={(e) => setValues((v) => ({ ...v, [name]: e.target.value }))}
              />
            </label>
          ))}
        </div>
        <div className="co-stats-actions">
          <button className="co-primary" disabled={busy}>
            Save numbers
          </button>
          {message && <span role="status">{message}</span>}
        </div>
      </form>
    </details>
  );
}

// The tracked numbers in Customize: what each is and where it comes from, Stop tracking, and a form to track one more.
export function TrackedList({
  snapshot,
  employee,
  refresh,
}: {
  snapshot: Snapshot;
  employee: Employee;
  refresh: () => Promise<void>;
}) {
  const tracked = (snapshot.data.trackedNumbers ?? []).filter((t) => t.employeeId === employee.id);
  const [name, setName] = useState("");
  const [source, setSource] = useState<TrackedSource>("owner");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (action: string, fields: Record<string, unknown>) => {
    setBusy(true);
    setError("");
    try {
      await command(action, fields);
      await refresh();
      return true;
    } catch (err) {
      setError((err as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError("Name the number to track.");
    const body = JSON.stringify({ source, note: note.trim() || undefined });
    if (await run("tracked.add", { employeeId: employee.id, name: name.trim(), body })) {
      setName("");
      setNote("");
      setSource("owner");
    }
  };
  const stop = (number: TrackedNumber) => void run("tracked.stop", { id: number.id, expectedVersion: number.version });
  return (
    <section className="co-tracked" aria-label="Tracked numbers">
      <h4>Tracked numbers</h4>
      <p className="co-muted">
        Numbers {employee.name} watches besides the role’s own. Ask in chat, or add one here; it shows on Stats right
        away, before its first week is saved.
      </p>
      {tracked.length > 0 && (
        <ul>
          {tracked.map((number) => (
            <li key={number.id}>
              <span>
                <strong>{number.name}</strong> · {sourceText(number.source)}
                {number.note && <small> · {number.note}</small>}
              </span>
              <button disabled={busy} onClick={() => stop(number)}>
                Stop tracking
              </button>
            </li>
          ))}
        </ul>
      )}
      <form className="co-tracked-add" onSubmit={(e) => void add(e)}>
        <label>
          Number
          <input
            value={name}
            maxLength={60}
            placeholder="Replies to the Facebook post"
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label>
          Comes from
          <select value={source} onChange={(e) => setSource(e.target.value as TrackedSource)}>
            {trackedSources.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>
            How it’s counted <small>(optional)</small>
          </span>
          <input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
        </label>
        <button className="co-primary" disabled={busy}>
          Track it
        </button>
      </form>
      {error && (
        <p className="co-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
