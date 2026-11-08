import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "../web/node_modules/typescript/lib/typescript.js";

const exports = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync(new URL("../web/src/roles/host/heard.ts", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, { exports });
const { heard } = exports;
const plain = (value) => JSON.parse(JSON.stringify(value));

// The usual order: name, website, goal.
assert.deepEqual(plain(heard(["Sunrise Bakery", "sunrise-bakery.example", "More weekend orders"])), {
  facts: { name: "Sunrise Bakery", website: "sunrise-bakery.example", about: "", goal: "More weekend orders" },
  ready: true,
});
// No website: what they do stands in for it.
assert.deepEqual(plain(heard(["Sunrise Bakery", "We bake sourdough in Denver.", "More weekend orders"])).facts, {
  name: "Sunrise Bakery",
  website: "",
  about: "We bake sourdough in Denver.",
  goal: "More weekend orders",
});
assert.equal(heard(["Sunrise Bakery", "sunrise-bakery.example"]).ready, false, "The goal is still to come");

// HireZero asked for the name again: the repeat is not the website, and the website message is not the goal.
const asked = ["Sunrise Bakery", "It's called Sunrise Bakery.", "We're at sunrise-bakery.example. We bake sourdough in Denver."];
assert.equal(heard(asked).ready, false, "The details card waits for the goal");
assert.deepEqual(plain(heard([...asked, "More weekend orders"])), {
  facts: { name: "Sunrise Bakery", website: "sunrise-bakery.example", about: "", goal: "More weekend orders" },
  ready: true,
});
for (const repeat of ["Sunrise Bakery", "sorry, it’s sunrise bakery again", "Its called Sunrise Bakery!"])
  assert.equal(heard(["Sunrise Bakery", repeat, "We bake sourdough.", "More orders"]).facts.goal, "More orders", repeat);

// A description that mentions the name is the description, not a repeat.
assert.deepEqual(plain(heard(["Sunrise Bakery", "Sunrise Bakery bakes bread daily.", "More orders"])), {
  facts: { name: "Sunrise Bakery", website: "", about: "Sunrise Bakery bakes bread daily.", goal: "More orders" },
  ready: true,
});
// A name that is also the guide's own name is still the name.
assert.equal(heard(["HireZero", "hirezero.example", "More sign-ups"]).facts.name, "HireZero");
assert.equal(heard(["HireZero", "It's called HireZero.", "hirezero.example", "More sign-ups"]).facts.goal, "More sign-ups");
console.log("PASS onboarding heard: a repeated name is skipped, so the details card waits for the goal instead of using the website.");
