import type { CSSProperties } from "react";
import type { DeskBusiness, DeskNumber } from "./deskBusiness";
import { weekLabel } from "./StatCharts";

const dayLabel = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
const days = (count: number) => (count === 1 ? "1 day" : `${count} days`);

// How long ago the newest weekly numbers were saved, for the panel's badge.
export function recordedLabel(business: DeskBusiness) {
  if (!business.recordedAt) return "Nothing recorded yet";
  const on = `Last recorded ${dayLabel(business.recordedAt)}`;
  return business.quietDays ? `${on} · ${days(business.quietDays)} ago` : on;
}

// The desk's first panel (docs/adr/0204-the-business-first-desk.md): the company's two headline numbers by week, the
// goal ladder's latest week and the goal itself. A week nobody recorded is drawn as a dash and said in words; it is
// never drawn as a zero.
export function DeskBusinessPanel({
  business,
  who,
  hue,
  goal,
  onNumbers,
  onGoal,
}: {
  business: DeskBusiness;
  // Whose Stats page the numbers come from, as the desk labels them.
  who: string;
  hue?: number;
  goal?: string;
  onNumbers: () => void;
  onGoal: () => void;
}) {
  const style = hue === undefined ? undefined : ({ "--hz-hue": String(hue) } as CSSProperties);
  const steps = business.steps;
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
          <button className="hz-button" onClick={onNumbers}>
            {business.quiet ? "Update the numbers" : "All numbers"}
          </button>
        </div>
      </header>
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
      {goal && (
        <footer className="hz-panel-foot">
          <div>
            <p className="hz-eyebrow">Goal</p>
            <p>{goal}</p>
          </div>
          <button className="hz-button" onClick={onGoal}>
            Open the goal
          </button>
        </footer>
      )}
    </section>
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
        ) : latest && business.quiet && business.recordedAt ? (
          `Nothing recorded since ${dayLabel(business.recordedAt)}.`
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
