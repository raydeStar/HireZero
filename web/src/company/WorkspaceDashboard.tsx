import { useState } from "react";
import { ChevronDown, ChevronUp, SlidersHorizontal } from "lucide-react";
import type { Employee, Reading, Snapshot, Work } from "./api";
import { workTitle } from "./Cockpit";
import { useWorkspacePreference } from "./workspacePreferences";

const displays = ["Number", "Weekly trend"] as const;
type Display = (typeof displays)[number];
type Layout = { order: string[]; hidden: string[]; displays: Record<string, Display>; weeks: number };
const defaults: Layout = { order: [], hidden: [], displays: {}, weeks: 4 };
const date = (value: string) =>
  new Date(value.length === 10 ? `${value}T12:00:00` : value).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

function metrics(snapshot: Snapshot, employee?: Employee) {
  return (employee ? [employee] : snapshot.data.employees.filter((person) => person.state !== "retired")).flatMap(
    (person) => {
      const readings = (snapshot.data.readings ?? [])
        .filter((reading) => reading.employeeId === person.id)
        .sort((a, b) => a.week.localeCompare(b.week));
      const definitions = snapshot.data.roles.find((role) => role.id === person.roleId)?.kpis ?? [];
      const names = [...new Set(readings.flatMap((reading) => reading.values.map((item) => item.name)))];
      return [
        ...names,
        ...definitions
          .map((definition) => definition.name)
          .filter((name) => !names.some((existing) => existing.toLowerCase() === name.toLowerCase())),
      ].map((name) => {
        const definition = definitions.find((entry) => entry.name.toLowerCase() === name.toLowerCase());
        return { id: `${person.id}:${name}`, person, name, definition, readings };
      });
    },
  );
}

export function WorkspaceDashboard({
  snapshot,
  employee,
  onBusiness,
  onOpenWork,
}: {
  snapshot: Snapshot;
  employee?: Employee;
  onBusiness: () => void;
  onOpenWork: (task: Work) => void;
}) {
  const [layout, setLayout] = useWorkspacePreference<Layout>(`dashboard:${employee?.id ?? "company"}`, defaults);
  const [editing, setEditing] = useState(false);
  const available = metrics(snapshot, employee);
  const ordered = [
    ...layout.order.map((id) => available.find((item) => item.id === id)).filter((item) => item !== undefined),
    ...available.filter((item) => !layout.order.includes(item.id)),
  ];
  const visible = ordered.filter((item) => !layout.hidden.includes(item.id));
  const move = (index: number, by: number) => {
    const order = ordered.map((item) => item.id);
    order.splice(index + by, 0, ...order.splice(index, 1));
    setLayout({ ...layout, order });
  };
  return (
    <section className="co-metrics" aria-label={employee ? `${employee.name}’s dashboard` : "Company dashboard"}>
      <div className="co-metrics-head">
        <div>
          <h2>{employee?.name ?? "Company"} dashboard</h2>
          <p className="co-muted">
            {employee
              ? employee.successMeasure || employee.responsibility
              : snapshot.data.business?.goal || "Company outcome hasn’t been recorded."}
          </p>
          {!employee && (
            <button className="co-link" onClick={onBusiness}>
              Open business brief
            </button>
          )}
        </div>
        <div className="co-actions">
          <label>
            Weekly history{" "}
            <select
              value={layout.weeks}
              onChange={(event) => setLayout({ ...layout, weeks: Number(event.target.value) })}
            >
              <option value={4}>4 weeks</option>
              <option value={8}>8 weeks</option>
            </select>
          </label>
          <button aria-expanded={editing} onClick={() => setEditing(!editing)}>
            <SlidersHorizontal size={15} /> Customize
          </button>
        </div>
      </div>
      {editing && (
        <div className="co-card co-metrics-layout">
          <h3>Customize dashboard</h3>
          <ul>
            {ordered.map(({ id, name, person }, index) => (
              <li key={id}>
                <label>
                  <input
                    type="checkbox"
                    checked={!layout.hidden.includes(id)}
                    onChange={(event) =>
                      setLayout({
                        ...layout,
                        hidden: event.target.checked
                          ? layout.hidden.filter((item) => item !== id)
                          : [...layout.hidden, id],
                      })
                    }
                  />{" "}
                  {name}
                  {!employee && ` · ${person.name}`}
                </label>
                <select
                  aria-label={`Display ${name} for ${person.name}`}
                  value={layout.displays[id] ?? "Number"}
                  onChange={(event) =>
                    setLayout({ ...layout, displays: { ...layout.displays, [id]: event.target.value as Display } })
                  }
                >
                  {displays.map((display) => (
                    <option key={display}>{display}</option>
                  ))}
                </select>
                <button
                  aria-label={`Move ${name} for ${person.name} up`}
                  disabled={index === 0}
                  onClick={() => move(index, -1)}
                >
                  <ChevronUp size={15} />
                </button>
                <button
                  aria-label={`Move ${name} for ${person.name} down`}
                  disabled={index === ordered.length - 1}
                  onClick={() => move(index, 1)}
                >
                  <ChevronDown size={15} />
                </button>
              </li>
            ))}
          </ul>
          <button onClick={() => setLayout(defaults)}>Restore defaults</button>
        </div>
      )}
      {visible.length ? (
        <div className="co-metrics-grid">
          {visible.map(({ id, name, person, definition, readings }) => {
            const latest = readings.at(-1);
            const value = (reading?: Reading) =>
              reading?.values.find((item) => item.name.toLowerCase() === name.toLowerCase())?.value;
            const firstWeek = latest && new Date(`${latest.week}T00:00:00Z`);
            firstWeek?.setUTCDate(firstWeek.getUTCDate() - (layout.weeks - 1) * 7);
            const range = readings.filter(
              (reading) => !firstWeek || reading.week >= firstWeek.toISOString().slice(0, 10),
            );
            const priorWeek = latest && new Date(`${latest.week}T00:00:00Z`);
            priorWeek?.setUTCDate(priorWeek.getUTCDate() - 7);
            const current = value(latest),
              previous = value(readings.find((reading) => reading.week === priorWeek?.toISOString().slice(0, 10)));
            const related = snapshot.data.tasks
              .filter(
                (task) => task.employeeId === person.id && task.kind !== "conversation" && task.state === "completed",
              )
              .slice(-3)
              .reverse();
            const series = (
              <table>
                <caption className="co-hidden-label">Weekly values for {name}</caption>
                <thead>
                  <tr>
                    <th scope="col">Week of</th>
                    <th scope="col">{definition?.unit || "Value"}</th>
                  </tr>
                </thead>
                <tbody>
                  {range.map((reading) => (
                    <tr key={reading.id}>
                      <td>{date(reading.week)}</td>
                      <td>{value(reading)?.toLocaleString() ?? "Unknown"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            );
            return (
              <article className="co-card co-metric" key={id}>
                <h3>{name}</h3>
                {!employee && <small>{person.name}</small>}
                <strong>
                  {current?.toLocaleString() ?? "Unknown"}{" "}
                  {current !== undefined && definition?.unit && <small>{definition.unit}</small>}
                </strong>
                {latest && (
                  <p>
                    Week of {date(latest.week)}
                    {previous !== undefined && ` · ${previous.toLocaleString()} previous week`}
                  </p>
                )}
                {layout.displays[id] === "Weekly trend" && range.length > 0 && series}
                {/* Behind the number (docs/adr/0197): what it is for, what it was, where it comes from, how fresh. */}
                <details className="co-behind-number">
                  <summary>Behind the number</summary>
                  <dl className="co-task-facts">
                    <div>
                      <dt>Goal</dt>
                      <dd>{person.successMeasure || snapshot.data.business?.goal || "No goal recorded yet."}</dd>
                    </div>
                    {definition?.description && definition.description !== person.successMeasure && (
                      <div>
                        <dt>Measures</dt>
                        <dd>{definition.description}</dd>
                      </div>
                    )}
                    <div>
                      <dt>Previous week</dt>
                      <dd>
                        {previous === undefined
                          ? "Not recorded"
                          : previous.toLocaleString() +
                            (current !== undefined && current !== previous
                              ? ` (${current > previous ? "+" : "−"}${Math.abs(current - previous).toLocaleString()} since)`
                              : "")}
                      </dd>
                    </div>
                    <div>
                      <dt>Data source</dt>
                      <dd>{latest ? "Weekly scorecard, saved in HireZero" : "No weekly reading saved yet"}</dd>
                    </div>
                    {latest && (
                      <div>
                        <dt>Last updated</dt>
                        <dd>{new Date(latest.recordedAt).toLocaleString()}</dd>
                      </div>
                    )}
                  </dl>
                  {layout.displays[id] !== "Weekly trend" && range.length > 0 && series}
                  {related.length > 0 && (
                    <ul>
                      {related.map((task) => (
                        <li key={task.id}>
                          <button className="co-link" onClick={() => onOpenWork(task)}>
                            {workTitle(snapshot, task)}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </details>
              </article>
            );
          })}
        </div>
      ) : (
        <p className="co-muted">
          {ordered.length
            ? "All metrics are hidden. Choose which ones to show in Customize."
            : "There are no saved metrics for this workspace yet."}
        </p>
      )}
    </section>
  );
}
