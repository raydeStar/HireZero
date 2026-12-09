// The owner's ranked goals as the desk lists them (docs/adr/0207-ranked-goals.md). Pure functions; no browser.
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "../web/node_modules/typescript/lib/typescript.js";

const exports = {};
const source = fs.readFileSync(
  new URL("../web/src/company/goalList.ts", import.meta.url),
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
const { rankedGoals, goalPlaces, goalLimit, suggestedGoal } = exports;
const same = (actual, expected) =>
  assert.deepEqual(JSON.parse(JSON.stringify(actual)), expected);

const goal = (id, rank, state = "active", closedAt = null) => ({
  id,
  text: id,
  rank,
  state,
  closedAt,
  version: 1,
});
const { active, closed } = rankedGoals([
  goal("b", 2),
  goal("old", 0, "done", "2026-11-01T00:00:00Z"),
  goal("a", 1),
  goal("newer", 0, "dropped", "2026-12-01T00:00:00Z"),
]);
same(
  active.map((g) => g.id),
  ["a", "b"],
);
same(
  closed.map((g) => g.id),
  ["newer", "old"],
);
same(rankedGoals(undefined), { active: [], closed: [] });

same(goalPlaces(0), [{ value: "1", label: "Top priority" }]);
same(
  goalPlaces(2).map((p) => p.label),
  ["Top priority", "Second", "Third (last)"],
);
same(
  suggestedGoal(
    "Grow the number of new people each week who use it for a real task.  More real use will show whether it works.",
  ),
  {
    title: "Grow the number of new people each week who use it for a real task",
    why: "More real use will show whether it works.",
  },
);
same(suggestedGoal("Ten sign-ups a week"), { title: "Ten sign-ups a week" });
assert.equal(goalLimit, 5);

console.log("goal list checks passed");
