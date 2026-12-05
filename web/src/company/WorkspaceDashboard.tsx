import { useState, type CSSProperties } from "react";
import { ChevronDown, ChevronUp, MessageSquareText, SlidersHorizontal } from "lucide-react";
import { command, type Chart, type ChartKind, type Employee, type Snapshot, type Work } from "./api";
import { workGroups, workState, workTitle } from "./Cockpit";
import { useMemberAccess } from "./MemberAccess";
import { StatChart, chartKindNames, valueOf, weekWindow } from "./StatCharts";
import { StatsCard } from "./StatsCard";
import { ChartQuestion, chartText, type ChartAsk } from "./ChartQuestion";
import { TrackedList, WeekNumbers, sourceText, trackedOf } from "./TrackedNumbers";
import { useWorkspacePreference } from "./workspacePreferences";
import { roleIdentity } from "../roles/company";

// The layout a browser kept before Stats layouts were saved in the company (docs/adr/0200). It is read once, as the
// starting layout, until the first change is saved.
type BrowserLayout = { order: string[]; hidden: string[]; displays: Record<string, string>; weeks: number };
const browserDefaults: BrowserLayout = { order: [], hidden: [], displays: {}, weeks: 4 };
type Layout = { charts: Chart[]; weeks: number };
const weekChoices = [4, 8, 12, 26];
const date = (value: string) =>
  new Date(value.length === 10 ? `${value}T12:00:00` : value).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

function people(snapshot: Snapshot, employee?: Employee) {
  return employee ? [employee] : snapshot.data.employees.filter((person) => person.state !== "retired");
}

function readingsOf(snapshot: Snapshot, employeeId: string) {
  return (snapshot.data.readings ?? [])
    .filter((reading) => reading.employeeId === employeeId)
    .sort((a, b) => a.week.localeCompare(b.week));
}

// What a page shows when nobody has chosen, as Core computes it: the role's own charts first, then one per weekly
// number and declared KPI (docs/adr/0200, 0201).
function defaultCharts(snapshot: Snapshot, employee?: Employee): Chart[] {
  return people(snapshot, employee).flatMap((person) => snapshot.data.chartDefaults?.[person.id] ?? []);
}

// Saved charts first, in their saved order and form (while each is a default or one someone added); then any default
// the layout does not list yet. Core's EffectiveLayout does the same.
function merge(saved: Chart[], defaults: Chart[]): Chart[] {
  const ids = new Set(defaults.map((chart) => chart.id));
  return [
    ...saved.filter((chart) => ids.has(chart.id) || chart.id.includes(":custom:")),
    ...defaults.filter((chart) => !saved.some((s) => s.id === chart.id)),
  ];
}

function fromBrowser(layout: BrowserLayout, defaults: Chart[]): Layout {
  const ordered = [
    ...layout.order.map((id) => defaults.find((chart) => chart.id === id)).filter((chart) => chart !== undefined),
    ...defaults.filter((chart) => !layout.order.includes(chart.id)),
  ];
  return {
    weeks: layout.weeks,
    charts: ordered.map((chart) => ({
      ...chart,
      hidden: layout.hidden.includes(chart.id) || undefined,
      kind:
        layout.displays[chart.id] === "Weekly trend"
          ? "trend"
          : layout.displays[chart.id] === "Number"
            ? "number"
            : chart.kind,
    })),
  };
}

// An employee's work at a glance, above their numbers: what runs now, what waits on the owner, what got done.
function AtAGlance({ snapshot, employee }: { snapshot: Snapshot; employee: Employee }) {
  const d = snapshot.data;
  const tasks = d.tasks.filter((task) => task.employeeId === employee.id && task.kind !== "conversation");
  const inGroup = (group: keyof typeof workGroups) =>
    tasks.filter((task) => (workGroups[group] as readonly string[]).includes(workState(snapshot, task))).length;
  const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const doneThisWeek = tasks.filter(
    (task) => task.state === "completed" && Date.parse(d.taskTimes?.[task.id]?.updated ?? "") >= weekAgo,
  ).length;
  const approved = d.artifacts.filter((a) => a.employeeId === employee.id && a.state === "approved").length;
  const tiles: [string, number][] = [
    ["Working on now", inGroup("progress")],
    ["Waiting on you", inGroup("review")],
    ["Queued", inGroup("next")],
    ["Done this week", doneThisWeek],
    ["Approved results", approved],
  ];
  return (
    <div className="co-glance" role="list" aria-label="At a glance">
      {tiles.map(([label, value]) => (
        <div className="co-glance-tile" role="listitem" key={label}>
          <strong>{value.toLocaleString()}</strong>
          <span>{label}</span>
        </div>
      ))}
    </div>
  );
}

export function WorkspaceDashboard({
  snapshot,
  employee,
  onBusiness,
  onOpenWork,
  onAsk,
  refresh,
}: {
  snapshot: Snapshot;
  employee?: Employee;
  onBusiness: () => void;
  onOpenWork: (task: Work) => void;
  // Ask the chart's employee about it in their chat (docs/adr/0203).
  onAsk?: (ask: ChartAsk) => void;
  refresh: () => Promise<void>;
}) {
  const { canWork } = useMemberAccess();
  const [browser] = useWorkspacePreference<BrowserLayout>(`dashboard:${employee?.id ?? "company"}`, browserDefaults);
  const [editing, setEditing] = useState(false);
  const [asking, setAsking] = useState<string>();
  const [pending, setPending] = useState<Layout>();
  const [error, setError] = useState("");
  const stored = snapshot.data.dashboards?.find((d) => d.id === (employee?.id ?? "company"));
  const defaults = defaultCharts(snapshot, employee);
  const base: Layout = stored
    ? { charts: merge(stored.charts, defaults), weeks: stored.weeks }
    : fromBrowser(browser, defaults);
  const layout = pending ?? base;
  const visible = layout.charts.filter((chart) => !chart.hidden);
  const save = async (next: Layout) => {
    setPending(next);
    setError("");
    try {
      await command("dashboard.save", {
        employeeId: employee?.id,
        expectedVersion: stored?.version ?? 0,
        body: JSON.stringify(next),
      });
      await refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setPending(undefined);
    }
  };
  const update = (id: string, change: Partial<Chart>) =>
    void save({ ...layout, charts: layout.charts.map((chart) => (chart.id === id ? { ...chart, ...change } : chart)) });
  const move = (index: number, by: number) => {
    const charts = [...layout.charts];
    charts.splice(index + by, 0, ...charts.splice(index, 1));
    void save({ ...layout, charts });
  };
  const person = (id: string) => snapshot.data.employees.find((e) => e.id === id);
  // Changes the employee suggested in chat or in a round, waiting here as well as in the conversation (docs/adr/0202).
  const suggestions = employee
    ? (snapshot.data.statsProposals ?? []).filter((p) => p.employeeId === employee.id && p.state === "open")
    : [];
  const [deciding, setDeciding] = useState(false);
  const decide = async (action: string, fields: Record<string, unknown>) => {
    setDeciding(true);
    try {
      await command(action, fields);
      await refresh();
    } finally {
      setDeciding(false);
    }
  };
  // The numbers of the charts on the page: a hidden chart's number is not asked for (saving keeps its weeks anyway).
  const numbers = [
    ...new Map(visible.flatMap((chart) => chart.measures).map((name) => [name.toLowerCase(), name])).values(),
  ];
  return (
    <section className="co-metrics" aria-label={employee ? `${employee.name}’s dashboard` : "Company dashboard"}>
      <div className="co-metrics-head">
        <div>
          <h2>{employee ? "Stats" : "Company dashboard"}</h2>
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
              disabled={!canWork || !!pending}
              onChange={(event) => void save({ ...layout, weeks: Number(event.target.value) })}
            >
              {weekChoices.map((weeks) => (
                <option key={weeks} value={weeks}>
                  {weeks} weeks
                </option>
              ))}
            </select>
          </label>
          {canWork && (
            <button aria-expanded={editing} onClick={() => setEditing(!editing)}>
              <SlidersHorizontal size={15} /> Customize
            </button>
          )}
        </div>
      </div>
      {error && (
        <p className="co-error" role="alert">
          {error}
        </p>
      )}
      {employee && <AtAGlance snapshot={snapshot} employee={employee} />}
      {suggestions.map((proposal) => (
        <StatsCard key={proposal.id} proposal={proposal} canWork={canWork} busy={deciding} run={decide} />
      ))}
      {editing && (
        <div className="co-card co-metrics-layout">
          <h3>Customize dashboard</h3>
          <p className="co-muted">Saved for everyone in the company.</p>
          <ul>
            {layout.charts.map((chart, index) => {
              const name = person(chart.employeeId)?.name ?? "";
              const kinds: ChartKind[] = chart.measures.length > 1 ? ["steps", "bars"] : ["number", "trend", "bars"];
              return (
                <li key={chart.id}>
                  <label>
                    <input
                      type="checkbox"
                      checked={!chart.hidden}
                      disabled={!!pending}
                      onChange={(event) => update(chart.id, { hidden: event.target.checked ? undefined : true })}
                    />{" "}
                    {chart.title}
                    {!employee && ` · ${name}`}
                  </label>
                  <select
                    aria-label={`Display ${chart.title} for ${name}`}
                    value={chart.kind}
                    disabled={!!pending}
                    onChange={(event) => update(chart.id, { kind: event.target.value as ChartKind })}
                  >
                    {kinds.map((kind) => (
                      <option key={kind} value={kind}>
                        {chartKindNames[kind]}
                      </option>
                    ))}
                  </select>
                  <button
                    aria-label={`Move ${chart.title} for ${name} up`}
                    disabled={index === 0 || !!pending}
                    onClick={() => move(index, -1)}
                  >
                    <ChevronUp size={15} />
                  </button>
                  <button
                    aria-label={`Move ${chart.title} for ${name} down`}
                    disabled={index === layout.charts.length - 1 || !!pending}
                    onClick={() => move(index, 1)}
                  >
                    <ChevronDown size={15} />
                  </button>
                </li>
              );
            })}
          </ul>
          <button disabled={!!pending} onClick={() => void save({ charts: [], weeks: 4 })}>
            Restore defaults
          </button>
          {employee && <TrackedList snapshot={snapshot} employee={employee} refresh={refresh} />}
        </div>
      )}
      {employee && canWork && (
        <WeekNumbers
          snapshot={snapshot}
          employee={employee}
          names={numbers}
          readings={readingsOf(snapshot, employee.id)}
          refresh={refresh}
        />
      )}
      {visible.length ? (
        <div className="co-metrics-grid">
          {visible.map((chart) => {
            const owner = person(chart.employeeId);
            if (!owner) return null;
            const readings = readingsOf(snapshot, owner.id);
            const definitions = snapshot.data.roles.find((role) => role.id === owner.roleId)?.kpis ?? [];
            const definition =
              chart.measures.length === 1
                ? definitions.find((entry) => entry.name.toLowerCase() === chart.measures[0].toLowerCase())
                : undefined;
            const latest = readings.at(-1);
            const tracked = chart.measures.length === 1 ? trackedOf(snapshot, owner.id, chart.measures[0]) : undefined;
            const range = weekWindow(readings, layout.weeks)
              .map((week) => readings.find((reading) => reading.week === week))
              .filter((reading) => reading !== undefined);
            const source = tracked
              ? sourceText(tracked.source)
              : latest
                ? "Weekly scorecard, saved in HireZero"
                : "No weekly reading saved yet";
            const canAsk = !!onAsk && canWork && owner.state === "active";
            const related = snapshot.data.tasks
              .filter(
                (task) => task.employeeId === owner.id && task.kind !== "conversation" && task.state === "completed",
              )
              .slice(-3)
              .reverse();
            return (
              <article
                className={`co-card co-metric co-metric-${chart.kind}`}
                key={chart.id}
                style={{ "--hz-hue": roleIdentity(owner.roleId)?.hue ?? 220 } as CSSProperties}
              >
                <header className="co-metric-head">
                  <div>
                    <h3>{chart.title}</h3>
                    {!employee && <small>{owner.name}</small>}
                  </div>
                  {canAsk && (
                    <button
                      type="button"
                      className="fe-icon-button co-metric-ask"
                      aria-label={`Ask ${owner.name} about ${chart.title}`}
                      title={`Ask ${owner.name} about this chart`}
                      onClick={() => setAsking(chart.id)}
                    >
                      <MessageSquareText size={16} aria-hidden="true" />
                    </button>
                  )}
                </header>
                {canAsk && asking === chart.id && (
                  <ChartQuestion
                    chart={chart}
                    employee={owner}
                    readings={readings}
                    weeks={layout.weeks}
                    unit={definition?.unit}
                    text={chartText({
                      chart,
                      employee: owner,
                      range,
                      weeks: layout.weeks,
                      unit: definition?.unit,
                      source,
                    })}
                    onClose={() => setAsking(undefined)}
                    onSend={(ask) => {
                      setAsking(undefined);
                      onAsk?.(ask);
                    }}
                  />
                )}
                <StatChart chart={chart} readings={readings} weeks={layout.weeks} unit={definition?.unit} />
                {/* Behind the number (docs/adr/0197): what it is for, where it comes from, how fresh, every week. */}
                <details className="co-behind-number">
                  <summary>Behind the number</summary>
                  <dl className="co-task-facts">
                    <div>
                      <dt>Goal</dt>
                      <dd>{owner.successMeasure || snapshot.data.business?.goal || "No goal recorded yet."}</dd>
                    </div>
                    {definition?.description && definition.description !== owner.successMeasure && (
                      <div>
                        <dt>Measures</dt>
                        <dd>{definition.description}</dd>
                      </div>
                    )}
                    {tracked?.note && (
                      <div>
                        <dt>Measures</dt>
                        <dd>{tracked.note}</dd>
                      </div>
                    )}
                    <div>
                      <dt>Data source</dt>
                      <dd>{source}</dd>
                    </div>
                    {latest && (
                      <div>
                        <dt>Last updated</dt>
                        <dd>{new Date(latest.recordedAt).toLocaleString()}</dd>
                      </div>
                    )}
                  </dl>
                  {range.length > 0 && (
                    <table>
                      <caption className="co-hidden-label">Weekly values for {chart.title}</caption>
                      <thead>
                        <tr>
                          <th scope="col">Week of</th>
                          {chart.measures.map((name) => (
                            <th scope="col" key={name}>
                              {chart.measures.length > 1 ? name : definition?.unit || "Value"}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {range.map((reading) => (
                          <tr key={reading.id}>
                            <td>{date(reading.week)}</td>
                            {chart.measures.map((name) => (
                              <td key={name}>{valueOf(reading, name)?.toLocaleString() ?? "Not recorded"}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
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
          {layout.charts.length
            ? "All charts are hidden. Choose which ones to show in Customize."
            : "There are no saved metrics for this workspace yet."}
        </p>
      )}
    </section>
  );
}
