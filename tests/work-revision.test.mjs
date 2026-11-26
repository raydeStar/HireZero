// Chat corrections (docs/adr/0189-revise-from-chat.md): which words read as a revision, which proposal they go to,
// and what the owner sees changed. Pure functions; no host or browser.
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "../web/node_modules/typescript/lib/typescript.js";

const exports = {};
const source = fs.readFileSync(
  new URL("../web/src/company/workRevision.ts", import.meta.url),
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
const { looksLikeRevision, revisionTarget, lineDiff } = exports;

for (const text of [
  "Make it ten existing customers and call it an intro call.",
  "Please shorten the opening.",
  "Can you change the subject line?",
  "Use a warmer tone instead of the formal one",
  "I'd rather it went to existing customers.",
  "It should be shorter.",
  "Less formal, please.",
  "Not a demo, an intro call.",
  "For job 2, “Write one welcome email”: make it an intro call.",
])
  assert.equal(looksLikeRevision(text), true, text);
for (const text of [
  "How did last week go?",
  "Thanks!",
  "What should we post on Friday?",
  "Should it be shorter?",
  "It went well yesterday.",
  "",
])
  assert.equal(looksLikeRevision(text), false, text);

const one = { task: { id: "a" }, artifact: { id: "x" } },
  two = { task: { id: "b" }, artifact: { id: "y" } };
assert.equal(revisionTarget([], undefined), undefined);
assert.equal(revisionTarget([one], undefined).clear, one, "Only one proposal");
assert.equal(
  revisionTarget([one, two], "b").clear,
  two,
  "The proposal open beside the chat",
);
const choices = revisionTarget([one, two], undefined).choices;
assert.ok(
  choices.length === 2 && choices[0] === one && choices[1] === two,
  "Two proposals: the owner chooses",
);

// Values from the sandbox carry its own prototypes; compare them as plain data.
const plain = (value) => JSON.parse(JSON.stringify(value));
assert.deepEqual(
  plain(
    lineDiff(
      "## Jobs\n### 2. Write one welcome email\nWhy: buyers return",
      "## Jobs\n### 2. Invite ten existing customers to an intro call\nWhy: buyers return",
    ),
  ),
  [
    { kind: "same", text: "## Jobs" },
    { kind: "removed", text: "### 2. Write one welcome email" },
    {
      kind: "added",
      text: "### 2. Invite ten existing customers to an intro call",
    },
    { kind: "same", text: "Why: buyers return" },
  ],
);
assert.equal(
  lineDiff("same\r\ntext", "same\ntext").every((line) => line.kind === "same"),
  true,
);
console.log("PASS work revision: chat intent, target and line diff");
