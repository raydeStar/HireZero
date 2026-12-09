// The business-first desk's facts (docs/adr/0204-the-business-first-desk.md): which weekly numbers lead, how a week
// nobody recorded is kept as a gap, when the numbers count as quiet, and which waiting items fold away as older.
// Pure functions; no host or browser. All names and numbers are fictional.
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "../web/node_modules/typescript/lib/typescript.js";

const exports = {};
const source = fs.readFileSync(
  new URL("../web/src/company/deskBusiness.ts", import.meta.url),
  "utf8",
);
vm.runInNewContext(
  ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText,
  { exports },
);
const {
  deskBusiness,
  splitNeeds,
  waitingDays,
  mondayOf,
  addWeeks,
  statsCharts,
} = exports;
const same = (actual, expected, message) =>
  assert.deepEqual(JSON.parse(JSON.stringify(actual)), expected, message);

// Monday 7 December 2026, mid-morning, in the machine's own time zone.
const now = new Date(2026, 11, 7, 10, 0, 0).getTime();
assert.equal(mondayOf(now), "2026-12-07");
assert.equal(
  mondayOf(new Date(2026, 11, 13, 23, 0, 0).getTime()),
  "2026-12-07",
  "Sunday belongs to the week that began on Monday",
);
assert.equal(addWeeks("2026-12-07", -1), "2026-11-30");

// A saved time that many days before now, whatever the machine's time zone.
const daysAgo = (days) => new Date(now - days * 86_400_000).toISOString();

const ladder = {
  id: "m1:ladder",
  kind: "steps",
  title: "Goal ladder",
  measures: ["See the shop", "Visit the site", "Start signup", "Try a task"],
  employeeId: "m1",
};
const visits = {
  id: "m1:visits",
  kind: "number",
  title: "Visit the site",
  measures: ["Visit the site"],
  employeeId: "m1",
};
const drafts = {
  id: "m1:drafts",
  kind: "number",
  title: "Drafts approved",
  measures: ["Drafts approved"],
  employeeId: "m1",
};
const reading = (week, values, recordedAt, employeeId = "m1") => ({
  id: employeeId + ":" + week,
  employeeId,
  week,
  values: Object.entries(values).map(([name, value]) => ({ name, value })),
  recordedBy: "owner",
  recordedAt,
  version: 1,
});
const company = (readings, extra = {}) => ({
  data: {
    employees: [
      { id: "d1", state: "active" },
      { id: "m1", state: "active" },
      { id: "old", state: "retired" },
    ],
    chartDefaults: {
      m1: [ladder, visits, drafts],
      d1: [
        {
          id: "d1:merged",
          kind: "number",
          title: "Changes merged",
          measures: ["Changes merged"],
          employeeId: "d1",
        },
      ],
    },
    readings,
    ...extra,
  },
});

// One week recorded long ago: the numbers come from whoever recorded them, not from whoever was asked for first.
// The ladder's first recorded step leads, the step after it follows, and every other week is a gap.
const stale = deskBusiness(
  company([reading("2026-10-19", { "Visit the site": 12 }, daysAgo(36.5))]),
  now,
  "d1",
);
assert.equal(stale.employeeId, "m1");
same(
  stale.numbers.map((n) => n.name),
  ["Visit the site", "Start signup"],
);
same(
  stale.numbers[0].points.map((p) => p.week),
  [
    "2026-10-12",
    "2026-10-19",
    "2026-10-26",
    "2026-11-02",
    "2026-11-09",
    "2026-11-16",
    "2026-11-23",
    "2026-11-30",
  ],
  "eight weeks, ending with the last full week",
);
same(
  stale.numbers[0].points.map((p) => p.value ?? null),
  [null, 12, null, null, null, null, null, null],
  "a week nobody recorded is a gap, never a zero",
);
same(stale.numbers[0].latest, { week: "2026-10-19", value: 12 });
assert.equal(stale.numbers[0].previous, undefined);
assert.equal(stale.numbers[1].latest, undefined, "never recorded");
assert.equal(stale.quiet, true);
assert.equal(stale.quietDays, 36);
same(
  stale.steps.values.map((s) => [s.name, s.value ?? null]),
  [
    ["See the shop", null],
    ["Visit the site", 12],
    ["Start signup", null],
    ["Try a task", null],
  ],
);

// Numbers flowing: last week against the week before, each step's share of the one before it, and not quiet.
const flowing = deskBusiness(
  company([
    reading(
      "2026-11-23",
      { "See the shop": 380, "Visit the site": 29, "Start signup": 3 },
      "2026-11-30T15:00:00Z",
    ),
    reading(
      "2026-11-30",
      { "See the shop": 410, "Visit the site": 38, "Start signup": 4 },
      "2026-12-07T15:00:00Z",
    ),
  ]),
  now,
);
same(
  flowing.numbers.map((n) => [n.name, n.latest.value, n.previous]),
  [
    ["See the shop", 410, 380],
    ["Visit the site", 38, 29],
  ],
);
assert.equal(flowing.quiet, false);
same(
  flowing.steps.values.map((s) => s.share ?? null),
  [null, 9, 11, null],
);
assert.equal(flowing.steps.week, "2026-11-30");

// Last week not entered yet on a Monday morning is not "quiet": one missed week is.
assert.equal(
  deskBusiness(
    company([
      reading("2026-11-23", { "Visit the site": 29 }, "2026-11-30T15:00:00Z"),
    ]),
    now,
  ).quiet,
  false,
);
assert.equal(
  deskBusiness(
    company([
      reading("2026-11-16", { "Visit the site": 29 }, "2026-11-23T15:00:00Z"),
    ]),
    now,
  ).quiet,
  true,
);

// Nothing recorded at all: the page with a goal ladder leads, even when another employee was asked for first, and
// there is no date to quote. Without any ladder the preferred employee's page leads.
const empty = deskBusiness(company([]), now, "d1");
assert.equal(empty.employeeId, "m1");
same(
  empty.numbers.map((n) => n.name),
  ["See the shop", "Visit the site"],
);
assert.equal(empty.quiet, true);
assert.equal(empty.recordedAt, undefined);
assert.equal(empty.quietDays, undefined);
const noLadder = company([]);
noLadder.data.chartDefaults.m1 = [visits, drafts];
const plain = deskBusiness(noLadder, now, "d1");
assert.equal(plain.employeeId, "d1");
same(
  plain.numbers.map((n) => n.name),
  ["Changes merged"],
);
assert.equal(plain.steps, undefined);
assert.equal(
  deskBusiness({ data: { employees: [{ id: "x", state: "active" }] } }, now),
  undefined,
  "no charts, no panel",
);

// A saved Stats layout decides the order, and a hidden chart is not shown on the desk either.
const saved = company([], {
  dashboards: [
    {
      id: "m1",
      charts: [drafts, { ...ladder, hidden: true }],
      weeks: 8,
    },
  ],
});
same(
  statsCharts(saved, "m1").map((c) => c.id),
  ["m1:drafts", "m1:visits"],
);
same(
  deskBusiness(saved, now, "m1").numbers.map((n) => n.name),
  ["Drafts approved", "Visit the site"],
);

// The queue: decisions lead, in arrival order; reads, close-outs and chores are kept apart, and nothing is dropped.
const at = daysAgo;
const needs = [
  { key: "a", kind: "review", detail: "A result waits for your review." },
  { key: "b", kind: "knowledge", detail: "" },
  { key: "c", kind: "completion", detail: "An approved result is ready." },
  {
    key: "d",
    kind: "review",
    detail: "3 drafts wait for review. Approve the copy you want to use.",
  },
  { key: "e", kind: "schedule", detail: "" },
  {
    key: "f",
    kind: "authorization",
    detail: "This preparation expired without running.",
  },
  {
    key: "g",
    kind: "business-freshness",
    detail: "A source changed or could not be checked.",
  },
  {
    key: "h",
    kind: "business-freshness",
    detail: "Work using the business brief is paused.",
  },
];
const queue = splitNeeds(needs);
assert.equal(queue.lead.key, "b");
same(
  queue.after.map((n) => n.key),
  ["d", "e", "h"],
);
same(
  queue.reading.map((n) => n.key),
  ["a", "c", "f", "g"],
);
const onlyReads = splitNeeds(needs.slice(0, 1));
assert.equal(
  onlyReads.lead,
  undefined,
  "a result to read never leads as a decision",
);
same(
  onlyReads.reading.map((n) => n.key),
  ["a"],
);
assert.equal(splitNeeds([]).lead, undefined);

assert.equal(waitingDays(at(3), now), 3);
assert.equal(waitingDays(undefined, now), undefined);
assert.equal(waitingDays("not a date", now), undefined);

console.log("PASS desk business");
