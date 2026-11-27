// Task states the happy path does not show (docs/adr/0197, step 6): working, waiting, stopped, cancelled and an
// uncertain outcome each say why and what to do next, and an uncertain outcome is never offered a retry. The note's
// logic only; its imports are stubbed. No host or browser.
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "../web/node_modules/typescript/lib/typescript.js";

const groups = {
  review: ["awaiting_review", "awaiting_authorization", "unknown"],
  progress: ["running", "gathering"],
  next: ["queued", "blocked"],
  done: ["completed", "failed", "cancelled", "canceled", "withheld"],
};
let waiting = [];
const stubs = {
  "./Cockpit": {
    workGroups: groups,
    workState: (_snapshot, task) => task.state,
    waitingDependencies: () => waiting,
  },
  "./ConversationJob": {
    reasonLabels: {
      "provider-unavailable":
        "Live model execution is unavailable. Your task is saved.",
      "usage-unknown":
        "Provider usage is uncertain; the reservation remains held.",
    },
  },
  "./time": { ago: () => "", useNow: () => 0 },
  "react/jsx-runtime": {
    jsx: () => null,
    jsxs: () => null,
    Fragment: "fragment",
  },
};
const exports = {};
const source = fs.readFileSync(
  new URL("../web/src/company/TaskStateNote.tsx", import.meta.url),
  "utf8",
);
vm.runInNewContext(
  ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  }).outputText,
  { exports, require: (name) => stubs[name] },
);
const { taskStateNote } = exports;

const snapshot = (measured = [], capabilities = {}) => ({
  capabilities,
  data: {
    employees: [{ id: "e1", roleId: "fictional-role" }],
    roles: [{ id: "fictional-role", measuredSkills: ["draft"] }],
    measured,
    artifacts: [],
  },
});
const task = (state, extra = {}) => ({
  id: "t1",
  employeeId: "e1",
  skill: "draft",
  state,
  reason: null,
  ...extra,
});
const events = [
  { id: "t1", text: "Read the fictional brief", at: "2026-11-27T09:00:00Z" },
];

const working = taskStateNote(snapshot(), task("running"), events);
assert.equal(working.tone, "progress");
assert.match(working.detail, /Read the fictional brief/);

const uncertain = taskStateNote(
  snapshot([{ taskId: "t1", error: "no reply from the fictional provider" }]),
  task("unknown"),
);
assert.equal(uncertain.tone, "uncertain");
assert.match(uncertain.detail, /no reply from the fictional provider/);
assert.match(uncertain.detail, /not retried automatically/);
assert.doesNotMatch(
  uncertain.next,
  /fresh attempt/i,
  "An uncertain outcome is never offered a retry",
);

const usageUnknown = taskStateNote(
  snapshot(),
  task("completed", { reason: "usage-unknown" }),
);
assert.equal(usageUnknown.tone, "uncertain");
assert.equal(usageUnknown.title, "Cost uncertain");

const stopped = taskStateNote(
  snapshot(),
  task("failed", { reason: "provider-unavailable" }),
);
assert.equal(stopped.tone, "stopped");
assert.match(stopped.detail, /Live model execution is unavailable/);
assert.match(stopped.next, /fresh attempt/);

assert.equal(taskStateNote(snapshot(), task("cancelled")).title, "Cancelled");

const authorization = taskStateNote(
  snapshot([], { measuredOneJob: true }),
  task("blocked", { reason: "provider-unavailable" }),
);
assert.equal(authorization.detail, "Waiting for your one-job authorization.");
assert.match(authorization.next, /authorize/);

waiting = ["Fictional welcome email"];
assert.match(
  taskStateNote(snapshot(), task("blocked")).detail,
  /Waiting on Fictional welcome email/,
);
waiting = [];

for (const state of ["queued", "awaiting_review", "completed"])
  assert.equal(taskStateNote(snapshot(), task(state)), undefined, state);

console.log(
  "PASS task state notes: working, waiting, stopped, cancelled and uncertain, never retried.",
);
