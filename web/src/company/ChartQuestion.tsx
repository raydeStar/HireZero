import { useState } from "react";
import { ArrowUp, BarChart3, X } from "lucide-react";
import type { Chart, Employee, Reading } from "./api";
import { Modal } from "./Modal";
import { StatChart, chartKindNames, valueOf } from "./StatCharts";
import type { ConversationAttachment } from "./conversationAttachments";

// Asking about one Stats chart (docs/adr/0203): the question goes to the employee's chat with the chart's numbers
// attached, and the chat sends it as if the owner had pressed Send there.
export type ChartAsk = { employee: Employee; body: string; chart: ConversationAttachment };

const starters = [
  "Why did this change?",
  "What should we do about this?",
  "Is this still the right number to watch?",
  "Can you show this a better way?",
];

const weekOf = (week: string) =>
  new Date(`${week}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

// The chart as plain text: what the employee reads in place of the picture. Core caps attachments at 6,000 bytes;
// 26 weeks of eight numbers stay well inside it.
export function chartText({
  chart,
  employee,
  range,
  weeks,
  unit,
  source,
}: {
  chart: Chart;
  employee: Employee;
  range: Reading[];
  weeks: number;
  unit?: string;
  source: string;
}) {
  const lines = [
    `Chart “${chart.title}” on ${employee.name}’s Stats page (${chartKindNames[chart.kind].toLowerCase()}, last ${weeks} weeks).`,
    `Numbers: ${chart.measures.join(", ")}${unit ? ` (${unit})` : ""}.`,
    `Source: ${source}.`,
  ];
  if (!range.length) lines.push("No week has been recorded yet.");
  for (const reading of range) {
    const values = chart.measures.map((name) => {
      const value = valueOf(reading, name);
      const shown = value === undefined ? "not recorded" : value.toLocaleString();
      return chart.measures.length > 1 ? `${name} ${shown}` : shown;
    });
    lines.push(`Week of ${weekOf(reading.week)}: ${values.join(", ")}`);
  }
  return lines.join("\n");
}

// A chart's name becomes the attachment's name, which Core keeps free of folder separators.
const attachmentName = (title: string) => title.replace(/[/\\:]/g, "-").slice(0, 160) || "Chart";

export function ChartQuestion({
  chart,
  employee,
  readings,
  weeks,
  unit,
  text,
  onSend,
  onClose,
}: {
  chart: Chart;
  employee: Employee;
  readings: Reading[];
  weeks: number;
  unit?: string;
  text: string;
  onSend: (ask: ChartAsk) => void;
  onClose: () => void;
}) {
  const [body, setBody] = useState("");
  const send = () => {
    if (!body.trim()) return;
    onSend({ employee, body: body.trim(), chart: { name: attachmentName(chart.title), text, kind: "stats-chart" } });
  };
  return (
    <Modal label={`Ask ${employee.name} about ${chart.title}`} className="co-dialog-layer" onClose={onClose}>
      <section className="co-dialog co-chart-question">
        <header>
          <h2>
            <BarChart3 size={16} aria-hidden="true" /> Ask {employee.name} about “{chart.title}”
          </h2>
          <button className="fe-icon-button" aria-label="Close" onClick={onClose}>
            <X size={16} />
          </button>
        </header>
        <div className="co-chart-question-chart">
          <StatChart chart={chart} readings={readings} weeks={weeks} unit={unit} height={96} />
        </div>
        <details className="co-chart-question-numbers">
          <summary>What {employee.name} sees with your message</summary>
          <p>{text}</p>
        </details>
        <div className="co-chart-question-starters" role="group" aria-label="Start with">
          {starters.map((starter) => (
            <button key={starter} type="button" onClick={() => setBody(starter)}>
              {starter}
            </button>
          ))}
        </div>
        <label>
          <span className="co-hidden-label">Your question</span>
          <textarea
            data-autofocus
            rows={3}
            value={body}
            placeholder={`Ask ${employee.name} about this chart…`}
            onChange={(event) => setBody(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                send();
              }
            }}
          />
        </label>
        <p className="co-muted">Sends in your chat with {employee.name}, the same as Send there.</p>
        <div className="co-chart-question-actions">
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="co-primary" disabled={!body.trim()} onClick={send}>
            <ArrowUp size={15} aria-hidden="true" /> Send in chat
          </button>
        </div>
      </section>
    </Modal>
  );
}
