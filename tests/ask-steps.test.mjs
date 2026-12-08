// What an ask's card says (docs/adr/0205-asks-with-steps.md): the yes button counts the steps that would land on the
// work queue, a closed ask says what happened, and a step's edit is saved as one trimmed line.
// Pure functions; no host or browser. All text is fictional.
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "../web/node_modules/typescript/lib/typescript.js";

const exports = {};
const source = fs.readFileSync(
  new URL("../web/src/company/askSteps.ts", import.meta.url),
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
const { keptSteps, droppedSteps, queueLabel, closedLine, stepEdit } = exports;

const ask = {
  state: "open",
  steps: [
    { id: "s1", text: "Rewrite the home page title" },
    { id: "s2", text: "Add a page for each kit", removed: true },
    { id: "s3", text: "Write alt text for the photos" },
  ],
};
assert.deepEqual(
  keptSteps(ask).map((s) => s.id),
  ["s1", "s3"],
);
assert.deepEqual(
  droppedSteps(ask).map((s) => s.id),
  ["s2"],
);

// The button says how many cards it adds, and says so when nothing is left.
assert.equal(queueLabel(ask), "Add 2 steps to the work queue");
assert.equal(
  queueLabel({ steps: [ask.steps[0]] }),
  "Add 1 step to the work queue",
);
assert.equal(queueLabel({ steps: [ask.steps[1]] }), "No steps left to add");

// An open ask has no closing line; a queued one counts its tasks and what was left out.
assert.equal(closedLine(ask), undefined);
assert.equal(
  closedLine({ ...ask, state: "queued", tasks: ["t1", "t2"] }),
  "2 steps added to my work queue; 1 left out.",
);
assert.equal(
  closedLine({ state: "queued", steps: [ask.steps[0]], tasks: ["t1"] }),
  "1 step added to my work queue.",
);
assert.equal(
  closedLine({ ...ask, state: "declined" }),
  "You said no to this. Nothing was added to my work queue.",
);
assert.equal(closedLine({ ...ask, state: "replaced" }), undefined);

// An edit is one trimmed line; empty or unchanged words save nothing.
assert.equal(
  stepEdit(ask.steps[0], "  Rewrite the title\n and the description "),
  "Rewrite the title and the description",
);
assert.equal(stepEdit(ask.steps[0], "   "), undefined);
assert.equal(
  stepEdit(ask.steps[0], " Rewrite the home page title "),
  undefined,
);
assert.equal(stepEdit(ask.steps[0], "x".repeat(300)).length, 200);

console.log("PASS ask steps");
