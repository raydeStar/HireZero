import { useState, type CSSProperties, type FormEvent } from "react";
import type { Reading } from "./api";
import { addWeeks, mondayOf, type DeskBusiness, type DeskNumber } from "./deskBusiness";
import { weekLabel } from "./StatCharts";

// Which week the numbers run to, for the panel's badge. One date, the week's: when it was typed in does not matter.
export function recordedLabel(business: DeskBusiness) {
  if (!business.latestWeek) return "Nothing counted yet";
  const week = `week of ${weekLabel(business.latestWeek)}`;
  return business.quiet ? `Nothing since the ${week}` : `Up to the ${week}`;
}

// The weeks the form offers, newest first: this week, last week and the six before, so a missed week can be filled.
export function recordWeeks(now: number, count = 8) {
  const thisWeek = mondayOf(now);
  return Array.from({ length: count }, (_, i) => {
    const week = addWeeks(thisWeek, -i);
    const name = `Week of ${weekLabel(week)}`;
    return { week, label: i === 0 ? `${name} (this week)` : i === 1 ? `${name} (last week)` : name };
  });
}

// The desk's numbers panel (docs/adr/0204-the-business-first-desk.md): the company's two headline numbers by week and
// the goal ladder's latest week. The goals themselves have their own panel (docs/adr/0207-ranked-goals.md). A week
// nobody recorded is drawn as a dash and said in words; it is never drawn as a zero. When the numbers stop, the panel
// says so next to the form that fills them in (docs/adr/0206-today-in-one-line.md).
export function DeskBusinessPanel({
  business,
  readings,
  who,
  hue,
  now,
  canWork,
  busy,
  run,
  onCharts,
}: {
  business: DeskBusiness;
  // The weeks already saved for this employee, to fill the form with what is there.
  readings: Reading[];
  // Whose Stats page the numbers come from, as the desk labels them.
  who: string;
  hue?: number;
  now: number;
  canWork: boolean;
  busy: boolean;
  run: (action: string, fields: Record<string, unknown>) => Promise<unknown>;
  onCharts: () => void;
}) {
  const style = hue === undefined ? undefined : ({ "--hz-hue": String(hue) } as CSSProperties);
  const steps = business.steps;
  const [adding, setAdding] = useState(false);
  const [saved, setSaved] = useState("");
  return (
    <section className="hz-panel hz-business" aria-label="Your numbers" style={style}>
      <header className="hz-panel-head">
        <div>
          <h3>Your numbers</h3>
          <p className="hz-meta">{who}’s weekly numbers, as saved in Stats</p>
        </div>
        <div className="hz-panel-tools">
          <span className={"hz-badge " + (business.quiet ? "hz-badge-warn" : "hz-badge-quiet")}>
            {recordedLabel(business)}
          </span>
          <button className="hz-link" onClick={onCharts} title={`Opens ${who}’s Stats page with every chart`}>
            See all charts
          </button>
        </div>
      </header>
      {business.quiet && !adding && (
        <div className="hz-business-gap">
          <p>
            {business.latestWeek
              ? `Nobody has counted a week since the week of ${weekLabel(business.latestWeek)}, so the charts stop there.`
              : "No week has been counted yet, so the charts are empty."}{" "}
            Type in last week’s numbers to bring them up to date.
          </p>
          {canWork && (
            <button className="hz-button hz-button-strong" onClick={() => (setSaved(""), setAdding(true))}>
              Add last week’s numbers
            </button>
          )}
        </div>
      )}
      {adding && (
        <NumbersForm
          business={business}
          readings={readings}
          now={now}
          busy={busy}
          run={run}
          onDone={(week) => {
            setAdding(false);
            if (week) setSaved(`Saved the numbers for the week of ${weekLabel(week)}.`);
          }}
        />
      )}
      {saved && !adding && (
        <p className="hz-panel-note" role="status">
          {saved}
        </p>
      )}
      {business.numbers.length > 0 && (
        <div className="hz-kpis">
          {business.numbers.map((number) => (
            <Kpi key={number.name} number={number} business={business} />
          ))}
        </div>
      )}
      {steps && (
        <div className="hz-ladder">
          <p className="hz-eyebrow">
            {steps.title}
            {steps.week ? ` · week of ${weekLabel(steps.week)}` : ""}
          </p>
          <ol>
            {steps.values.map((step, i) => (
              <li key={step.name}>
                <span className="hz-meta">
                  {i + 1} · {step.name}
                </span>
                {step.value === undefined ? (
                  <span className="hz-ladder-none">Not recorded</span>
                ) : (
                  <strong>{step.value.toLocaleString()}</strong>
                )}
                {step.share !== undefined && (
                  <small>
                    {step.share}% of step {i}
                  </small>
                )}
              </li>
            ))}
          </ol>
        </div>
      )}
      {canWork && !business.quiet && !adding && (
        <p className="hz-panel-note">
          <button className="hz-link" onClick={() => (setSaved(""), setAdding(true))}>
            Add or correct a week’s numbers
          </button>
        </p>
      )}
    </section>
  );
}

const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const amount = /^\d+(\.\d{1,2})?$/;

// One week's numbers, typed in by the owner: the goal ladder's steps when there is one, else the headline numbers.
// Saved as that week's reading (reading.record); any other number already saved for the week is kept.
function NumbersForm({
  business,
  readings,
  now,
  busy,
  run,
  onDone,
}: {
  business: DeskBusiness;
  readings: Reading[];
  now: number;
  busy: boolean;
  run: (action: string, fields: Record<string, unknown>) => Promise<unknown>;
  onDone: (savedWeek?: string) => void;
}) {
  const names = business.steps?.values.map((step) => step.name) ?? business.numbers.map((number) => number.name);
  const weeks = recordWeeks(now);
  const valuesFor = (week: string) => {
    const reading = readings.find((r) => r.week === week);
    return Object.fromEntries(
      names.map((name) => [name, String(reading?.values.find((v) => sameName(v.name, name))?.value ?? "")]),
    );
  };
  const [week, setWeek] = useState(weeks[1]!.week);
  const [values, setValues] = useState<Record<string, string>>(() => valuesFor(weeks[1]!.week));
  const [problem, setProblem] = useState("");

  async function save(event: FormEvent) {
    event.preventDefault();
    const entries = names.filter((name) => values[name]?.trim()).map((name) => [name, values[name]!.trim()] as const);
    if (!entries.length) return setProblem("Type at least one number, or cancel.");
    const bad = entries.find(([, value]) => !amount.test(value));
    if (bad) return setProblem(`${bad[0]}: use a whole number or one with up to two decimals, like 12 or 3.5.`);
    setProblem("");
    const existing = readings.find((r) => r.week === week);
    const kept = (existing?.values ?? []).filter((v) => !names.some((name) => sameName(name, v.name)));
    const result = await run("reading.record", {
      employeeId: business.employeeId,
      name: week,
      expectedVersion: existing?.version ?? 0,
      body: JSON.stringify([...kept, ...entries.map(([name, value]) => ({ name, value: Number(value) }))]),
    });
    if (result) onDone(week);
  }

  return (
    <form className="hz-numbers-form" onSubmit={(event) => void save(event)}>
      <label className="hz-numbers-week">
        <span className="hz-eyebrow">Which week</span>
        <select
          value={week}
          onChange={(event) => {
            setWeek(event.target.value);
            setValues(valuesFor(event.target.value));
          }}
        >
          {weeks.map((option) => (
            <option key={option.week} value={option.week}>
              {option.label}
              {readings.some((r) => r.week === option.week) ? " · saved" : ""}
            </option>
          ))}
        </select>
      </label>
      <div className="hz-numbers-fields">
        {names.map((name) => (
          <label key={name}>
            <span>{name}</span>
            <input
              inputMode="decimal"
              value={values[name] ?? ""}
              placeholder="–"
              onChange={(event) => setValues({ ...values, [name]: event.target.value })}
            />
          </label>
        ))}
      </div>
      <p className="hz-meta">Leave a number blank if you don’t know it yet. You can come back and fill it in.</p>
      {problem && (
        <p className="hz-meta" role="alert">
          {problem}
        </p>
      )}
      <div className="hz-actions">
        <button className="hz-button hz-button-strong" type="submit" disabled={busy}>
          Save the week
        </button>
        <button className="hz-button" type="button" onClick={() => onDone()}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function Kpi({ number, business }: { number: DeskNumber; business: DeskBusiness }) {
  const latest = number.latest;
  const moved =
    latest && number.previous !== undefined && number.previous !== latest.value
      ? `${latest.value > number.previous ? "▲" : "▼"} ${Math.abs(latest.value - number.previous).toLocaleString()}`
      : undefined;
  return (
    <div className="hz-kpi">
      <p className="hz-eyebrow">{number.name}</p>
      <p className="hz-kpi-value">
        <strong className={latest ? undefined : "hz-kpi-none"}>{latest ? latest.value.toLocaleString() : "–"}</strong>
        <span>{latest ? `week of ${weekLabel(latest.week)}` : "never recorded"}</span>
      </p>
      <p className="hz-kpi-note">
        {moved ? (
          <>
            <b>{moved}</b> on the week before ({number.previous!.toLocaleString()})
          </>
        ) : latest && business.quiet ? (
          "No week after this one has a number."
        ) : latest ? (
          "The week before was not recorded."
        ) : (
          "No week has a number yet."
        )}
      </p>
      <Bars number={number} />
    </div>
  );
}

// Thin bars with 4px rounded tops. One series, so the panel's label names it and there is no legend.
function Bars({ number }: { number: DeskNumber }) {
  const left = 30,
    right = 478,
    base = 104,
    top = 18,
    width = 18;
  const points = number.points;
  const known = points.filter((point) => point.value !== undefined);
  const highest = Math.max(0, ...known.map((point) => point.value!));
  const max = known.every((point) => Number.isInteger(point.value)) ? Math.ceil(highest / 2) * 2 || 2 : highest || 1;
  const slot = (right - left) / points.length;
  const y = (value: number) => base - (value / max) * (base - top);
  const short = (value: number) =>
    Math.abs(value) >= 1000 ? Intl.NumberFormat(undefined, { notation: "compact" }).format(value) : String(value);
  const last = known.at(-1);
  return (
    <svg
      className="hz-bars"
      viewBox="0 0 480 126"
      role="img"
      aria-label={
        `${number.name}, ${known.length} of ${points.length} weeks recorded` +
        (last ? `, most recently ${last.value!.toLocaleString()} in the week of ${weekLabel(last.week)}` : "")
      }
    >
      {[0, max / 2, max].map((tick) => (
        <g key={tick} className={tick ? "hz-bars-grid" : "hz-bars-base"}>
          <line x1={left} x2={right} y1={y(tick)} y2={y(tick)} />
          <text x={left - 6} y={y(tick) + 4} textAnchor="end">
            {short(tick)}
          </text>
        </g>
      ))}
      {points.map((point, i) => {
        const centre = left + slot * i + slot / 2;
        if (point.value === undefined)
          return (
            <line key={point.week} className="hz-bars-gap" x1={centre - 9} x2={centre + 9} y1={base - 5} y2={base - 5}>
              <title>{`Week of ${weekLabel(point.week)}: not recorded`}</title>
            </line>
          );
        const head = Math.min(y(point.value), base - 2),
          r = Math.min(4, (base - head) / 2),
          x = centre - width / 2;
        return (
          <g key={point.week} className="hz-bars-mark">
            <path
              d={`M${x} ${base}V${head + r}Q${x} ${head} ${x + r} ${head}H${x + width - r}Q${x + width} ${head} ${x + width} ${head + r}V${base}Z`}
            />
            <title>{`Week of ${weekLabel(point.week)}: ${point.value.toLocaleString()}`}</title>
            {point === last && (
              <text className="hz-bars-value" x={centre} y={head - 5} textAnchor="middle">
                {point.value.toLocaleString()}
              </text>
            )}
          </g>
        );
      })}
      <text className="hz-bars-axis" x={left + slot / 2} y={base + 16} textAnchor="middle">
        {weekLabel(points[0]!.week)}
      </text>
      <text className="hz-bars-axis" x={right - slot / 2} y={base + 16} textAnchor="middle">
        {weekLabel(points.at(-1)!.week)}
      </text>
    </svg>
  );
}
