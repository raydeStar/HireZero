// The stream desk's wording (docs/adr/0199-the-stream-desk-and-item-reader.md): what a waiting item says in the
// employee's own words, how an employee is labelled, and the desk's headline. Pure functions; no host or browser.
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "../web/node_modules/typescript/lib/typescript.js";

const exports = {};
const source = fs.readFileSync(
  new URL("../web/src/company/voice.ts", import.meta.url),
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
const { needVoice, employeeLabel, deskHeadline } = exports;
const same = (actual, expected, message) =>
  assert.deepEqual(JSON.parse(JSON.stringify(actual)), expected, message);

// A paused schedule is a question from the employee, not a record's title.
const paused = needVoice({
  kind: "schedule",
  title: "Recurring work: Morning round with connected site checks",
  detail:
    "The approved scope or permission changed. Review a new schedule before its remaining runs.",
  employeeId: "e1",
});
assert.equal(
  paused.say,
  "My recurring work stopped: morning round with connected site checks. Want me to start again?",
);
assert.equal(paused.open, "Review and restart");
assert.doesNotMatch(paused.say + paused.more, /scope|authority|occurrence/i);

assert.equal(
  needVoice({
    kind: "review",
    title: "Ada: Morning round",
    detail: "A result waits for your review.",
    employeeId: "e1",
  }).say,
  "My morning round is ready for you to read.",
);
assert.equal(
  needVoice({
    kind: "review",
    title: "Ada: Welcome email",
    detail: "3 drafts wait for your choice.",
    employeeId: "e1",
  }).say,
  "I have 3 drafts of welcome email. Pick the one you want to use.",
);
assert.equal(
  needVoice({
    kind: "knowledge",
    title: "Company: review proposed changes to company facts",
    detail: "A separate draft waits for review.",
  }).say,
  "I drafted changes to company facts. They need your read before anyone works from them.",
);

// A company-level item has no speaker, so it is not put in the first person.
assert.equal(
  needVoice({
    kind: "connection",
    title: "Connect Example Analytics",
    detail: "",
  }).say,
  "Example Analytics is waiting to be connected.",
);
assert.equal(
  needVoice({
    kind: "connection",
    title: "Connect Example Analytics · asked by Ada",
    detail: "",
    employeeId: "e1",
  }).say,
  "I need access to Example Analytics to keep going.",
);

// An outcome nobody can confirm is said plainly, and never promises a rerun.
const unknown = needVoice({
  kind: "unknown",
  title: "Ada: Publish the post",
  detail: "The outcome is unknown.",
  employeeId: "e1",
});
assert.match(unknown.say, /will not be run again/);
assert.equal(unknown.open, "Check what happened");

// The button only ever promises to open: approving stays in the item itself.
for (const kind of [
  "schedule",
  "knowledge",
  "completion",
  "review",
  "authorization",
  "handoff",
  "revision",
  "execution",
  "publication",
  "unknown",
  "connection",
  "onboarding",
  "plan",
  "memory",
  "business-freshness",
  "meeting",
]) {
  const voice = needVoice({
    kind,
    title: "Ada: Fixture",
    detail: "",
    employeeId: "e1",
  });
  assert.ok(voice.say, kind);
  assert.doesNotMatch(
    voice.open,
    /^(Approve|Authorize|Publish|Send|Run|Yes)\b/,
    kind,
  );
}

// A kind this file does not know keeps the saved words.
same(needVoice({ kind: "new-kind", title: "Saved title", detail: "Saved detail" }), {
  say: "Saved title",
  more: "Saved detail",
  open: "Open",
});

// The role leads. A name follows only when the owner gave one that differs from the role.
same(employeeLabel("Ada", "Growth marketer"), {
  lead: "Growth marketer",
  also: "Ada",
});
same(employeeLabel("Growth marketer", "Growth marketer"), {
  lead: "Growth marketer",
});
same(employeeLabel(" growth MARKETER ", "Growth marketer"), {
  lead: "Growth marketer",
});
same(employeeLabel("Ada", ""), { lead: "Ada" });

assert.equal(deskHeadline(0), "Nothing is waiting on you.");
assert.equal(deskHeadline(1, "Marketing"), "Marketing has 1 thing for you.");
assert.equal(deskHeadline(4), "Your team has 4 things for you.");

console.log("desk voice checks passed");
