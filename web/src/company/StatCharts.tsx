import type { Chart, Reading } from "./api";

// The four chart kinds a Stats page draws (docs/adr/0200). The app draws them; whoever picks a chart (the owner now,
// the employee later) only chooses the kind and the numbers. One series per chart, in the role's colour, so identity
// never rests on colour: the title names the number.

export const chartKindNames: Record<Chart["kind"], string> = {
  number: "Number",
  trend: "Trend",
  bars: "Bars",
  steps: "Steps",
};

const W = 320,
  TALL = 128,
  PAD = { top: 12, right: 8, bottom: 22, left: 36 };

export const weekLabel = (week: string) =>
  new Date(`${week}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" });

const short = (value: number) =>
  Math.abs(value) >= 1000
    ? Intl.NumberFormat(undefined, { notation: "compact" }).format(value)
    : value.toLocaleString();

export function valueOf(reading: Reading | undefined, name: string): number | undefined {
  return reading?.values.find((item) => item.name.toLowerCase() === name.toLowerCase())?.value;
}

// The Mondays to show, oldest first, ending at the latest recorded week (or this week when nothing is recorded).
export function weekWindow(readings: Reading[], weeks: number): string[] {
  const latest = readings.at(-1)?.week;
  const end = latest ? new Date(`${latest}T00:00:00Z`) : monday(new Date());
  return Array.from({ length: weeks }, (_, i) => {
    const day = new Date(end);
    day.setUTCDate(day.getUTCDate() - (weeks - 1 - i) * 7);
    return day.toISOString().slice(0, 10);
  });
}

function monday(date: Date) {
  const day = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  return day;
}

function change(current?: number, previous?: number) {
  if (current === undefined || previous === undefined || current === previous) return undefined;
  const up = current > previous;
  const by = Math.abs(current - previous);
  const share = previous ? ` (${Math.round((by / previous) * 100)}%)` : "";
  return { up, text: `${up ? "▲" : "▼"} ${by.toLocaleString()}${share} from the week before` };
}

export function StatChart({
  chart,
  readings,
  weeks,
  unit,
  height = TALL,
}: {
  chart: Chart;
  readings: Reading[];
  weeks: number;
  unit?: string;
  // A shorter plot, the same width, where the chart is a reminder rather than the page (the Ask dialog).
  height?: number;
}) {
  const H = height;
  const span = weekWindow(readings, weeks);
  const byWeek = new Map(readings.map((reading) => [reading.week, reading]));
  const latest = readings.at(-1);
  const name = chart.measures[0];
  if (chart.kind === "steps" || (chart.kind === "bars" && chart.measures.length > 1))
    return <Steps chart={chart} latest={latest} share={chart.kind === "steps"} />;
  const series = span.map((week) => ({ week, value: valueOf(byWeek.get(week), name) }));
  const known = series.filter((point) => point.value !== undefined);
  const current = valueOf(latest, name);
  const previous = latest ? series.at(-2)?.value : undefined;
  const moved = change(current, previous);
  const headline = (
    <div className="co-stat-headline">
      <strong>
        {current === undefined ? "—" : current.toLocaleString()}
        {current !== undefined && unit && <small> {unit}</small>}
      </strong>
      {moved ? (
        <span className={moved.up ? "co-stat-up" : "co-stat-down"}>{moved.text}</span>
      ) : (
        <span>
          {current === undefined
            ? known.length
              ? "Not recorded for the latest week"
              : "Not recorded yet"
            : `Week of ${weekLabel(latest!.week)}`}
        </span>
      )}
    </div>
  );
  if (chart.kind === "number" || known.length === 0) return headline;
  // Counts get a top line on an even number, so the middle line is a whole number too (11 tops out at 12, not 5.5).
  const highest = Math.max(...known.map((point) => point.value!));
  const max = known.every((point) => Number.isInteger(point.value)) ? Math.ceil(highest / 2) * 2 || 2 : highest || 1;
  const x = (i: number) => PAD.left + (span.length === 1 ? 0 : (i * (W - PAD.left - PAD.right)) / (span.length - 1));
  const slot = (W - PAD.left - PAD.right) / span.length;
  const y = (value: number) => PAD.top + (1 - value / max) * (H - PAD.top - PAD.bottom);
  const base = H - PAD.bottom;
  // A missing week is a gap in the line, never a zero.
  const runs: { x: number; y: number }[][] = [];
  series.forEach((point, i) => {
    if (point.value === undefined) return void runs.push([]);
    if (!runs.length) runs.push([]);
    runs[runs.length - 1].push({ x: x(i), y: y(point.value) });
  });
  return (
    <>
      {headline}
      <svg
        className="co-stat-plot"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`${chart.title}, ${known.length} of ${span.length} weeks recorded`}
      >
        {[0, 0.5, 1].map((share) => (
          <g key={share} className="co-stat-grid">
            <line x1={PAD.left} x2={W - PAD.right} y1={y(max * share)} y2={y(max * share)} />
            <text x={PAD.left - 6} y={y(max * share) + 4} textAnchor="end">
              {short(max * share)}
            </text>
          </g>
        ))}
        <text className="co-stat-axis" x={PAD.left} y={H - 6}>
          {weekLabel(span[0])}
        </text>
        <text className="co-stat-axis" x={W - PAD.right} y={H - 6} textAnchor="end">
          {weekLabel(span.at(-1)!)}
        </text>
        {chart.kind === "bars"
          ? series.map((point, i) =>
              point.value === undefined ? null : (
                <g key={point.week} className="co-stat-mark">
                  <path d={bar(PAD.left + i * slot + 1, slot - 2, y(point.value), base)} />
                  <title>{`Week of ${weekLabel(point.week)}: ${point.value.toLocaleString()}`}</title>
                </g>
              ),
            )
          : runs
              .filter((run) => run.length > 1)
              .map((run, i) => (
                <polyline
                  key={i}
                  className="co-stat-line"
                  points={run.map((point) => `${point.x},${point.y}`).join(" ")}
                />
              ))}
        {chart.kind === "trend" &&
          series.map((point, i) =>
            point.value === undefined ? null : (
              <g key={point.week} className="co-stat-point">
                <circle className="co-stat-hit" cx={x(i)} cy={y(point.value)} r={10} />
                <circle cx={x(i)} cy={y(point.value)} r={4} />
                <title>{`Week of ${weekLabel(point.week)}: ${point.value.toLocaleString()}`}</title>
              </g>
            ),
          )}
      </svg>
    </>
  );
}

// A bar with 4px rounded ends at its data end, square at the baseline.
function bar(left: number, width: number, top: number, base: number) {
  const w = Math.max(width, 2),
    r = Math.min(4, w / 2, Math.max(0, base - top));
  return `M${left},${base}V${top + r}Q${left},${top} ${left + r},${top}H${left + w - r}Q${left + w},${top} ${left + w},${top + r}V${base}Z`;
}

// Steps (and bars over several numbers): the latest week, one row per number in order. Steps add each step's share of
// the one before it, so the biggest drop is easy to find.
function Steps({ chart, latest, share }: { chart: Chart; latest?: Reading; share: boolean }) {
  const values = chart.measures.map((name) => ({ name, value: valueOf(latest, name) }));
  const max = Math.max(0, ...values.map((step) => step.value ?? 0)) || 1;
  if (!latest) return <p className="co-stat-empty">No numbers yet</p>;
  return (
    <>
      <p className="co-stat-week">Week of {weekLabel(latest.week)}</p>
      <ol className="co-stat-steps">
        {values.map((step, i) => {
          const before = values[i - 1]?.value;
          return (
            <li key={step.name}>
              <span className="co-stat-step-name">{step.name}</span>
              <span className="co-stat-step-track">
                {step.value !== undefined && (
                  <span className="co-stat-step-bar" style={{ width: `${Math.max(1.5, (step.value / max) * 100)}%` }} />
                )}
              </span>
              <span className="co-stat-step-value">
                {step.value === undefined ? "—" : step.value.toLocaleString()}
                {share && i > 0 && step.value !== undefined && before ? (
                  <small> {Math.round((step.value / before) * 100)}% of the step before</small>
                ) : null}
              </span>
            </li>
          );
        })}
      </ol>
    </>
  );
}
