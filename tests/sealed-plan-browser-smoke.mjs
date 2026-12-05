// One approval runs a sealed plan (docs/adr/0194, docs/adr/0197 step 7), in real Chrome against a disposable host with
// a fictional step runner: the plan card in the desk's hero and the conversation, the end-state choice, one yes that
// runs every step with milestones, an uncertain step that is never retried, Stop mid-run, Decline with a reason, and
// desktop and phone screenshots. No user browser profile, live provider, repository or network call.
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import {
  clicker,
  delay,
  fetchTracker,
  freeLocalUrl,
  pageDiagnosis,
  pageIdle,
  waiter,
  queueClose,
  queueOpen,
} from "./browser-smoke-wait.mjs";
const repo = path.resolve(import.meta.dirname, "..");
const temporary = await fs.mkdtemp(
  path.join(os.tmpdir(), "hirezero-manual-ui-"),
);
const chrome =
  process.env.HIREZERO_TEST_CHROME ||
  path.join(
    process.env.ProgramFiles || "C:/Program Files",
    "Google/Chrome/Application/chrome.exe",
  );
const hostDir = path.join(repo, "src/HireZero.Host");
const url = process.env.HIREZERO_TEST_URL || (await freeLocalUrl());
const webRoot =
  process.env.HIREZERO_TEST_WEB_ROOT || path.join(hostDir, "wwwroot");
const host = spawn(
  "dotnet",
  [
    path.join(
      repo,
      "tests/HireZero.Company.Tests/bin/Debug/net10.0/HireZero.Company.Tests.dll",
    ),
    "--measured-browser-fixture",
    temporary,
    url,
    webRoot,
  ],
  {
    cwd: hostDir,
    windowsHide: true,
    env: {
      ...process.env,
      HIREZERO_LOCAL_OWNER: "1",
      HIREZERO_OWNER_LOGIN: "owner@example.invalid",
      HIREZERO_DATA_ROOT: path.join(temporary, "data"),
      HIREZERO_EXECUTION_HOLD: "0",
      HIREZERO_BROWSER_SEALED: "1",
    },
    stdio: ["ignore", "pipe", "pipe"],
  },
);
let hostLog = "";
host.stdout.on("data", (b) => (hostLog += b));
host.stderr.on("data", (b) => (hostLog += b));
let browser, ws;
const until = waiter();
try {
  await until(
    () => hostLog.includes("Now listening on: " + url),
    "this test host owns the listener",
  );
  await until(async () => {
    const r = await fetch(url + "/health");
    return r.ok;
  }, "fresh host health");
  const health = await fetch(url + "/health").then((r) => r.json());
  assert.equal(health.modelExecution, false);
  browser = spawn(
    chrome,
    [
      "--headless=new",
      "--disable-gpu",
      "--disable-background-networking",
      "--disable-sync",
      "--disable-default-apps",
      "--no-first-run",
      "--no-default-browser-check",
      "--no-proxy-server",
      "--remote-debugging-port=0",
      "--remote-debugging-address=127.0.0.1",
      "--user-data-dir=" + path.join(temporary, "browser"),
      "about:blank",
    ],
    { windowsHide: true, stdio: "ignore" },
  );
  const port = await until(async () => {
    const text = await fs.readFile(
      path.join(temporary, "browser", "DevToolsActivePort"),
      "utf8",
    );
    return Number(text.split("\n")[0]);
  }, "isolated browser debugger");
  const targets = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) =>
    r.json(),
  );
  const target = targets.find((t) => t.type === "page");
  assert.ok(target);
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve, { once: true });
    ws.addEventListener("error", reject, { once: true });
  });
  let sequence = 0;
  const pending = new Map();
  const errors = [];
  ws.addEventListener("message", (e) => {
    const m = JSON.parse(e.data);
    if (m.id) {
      const p = pending.get(m.id);
      if (!p) return;
      clearTimeout(p.timer);
      pending.delete(m.id);
      if (m.error) p.reject(new Error(m.error.message));
      else p.resolve(m.result);
    }
    if (m.method === "Runtime.exceptionThrown")
      errors.push(m.params.exceptionDetails.text);
  });
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++sequence;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error("Debugger command timed out: " + method));
      }, 10000);
      pending.set(id, { resolve, reject, timer });
      ws.send(JSON.stringify({ id, method, params }));
    });
  const evaluate = async (expression) => {
    const r = await send("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (r.exceptionDetails)
      throw new Error(
        r.exceptionDetails.exception?.description || r.exceptionDetails.text,
      );
    return r.result.value;
  };
  until.diagnose = pageDiagnosis(evaluate);
  await send("Runtime.enable");
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", {
    width: 1440,
    height: 1100,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: fetchTracker });
  await send("Page.navigate", { url: url + "/" });
  await until(
    () => evaluate("document.body.innerText.includes('Company conversation')"),
    "company UI",
  );
  const click = clicker(evaluate, until),
    idle = pageIdle(evaluate, until);
  const field = async (label, value) => {
    await evaluate(
      `(()=>{const label=[...document.querySelectorAll('.co-main label')].find(l=>l.childNodes[0]?.textContent.trim()===${JSON.stringify(label)});if(!label)throw Error('Field missing: '+${JSON.stringify(label)});const el=label.querySelector('input,textarea,select');const proto=el.tagName==='SELECT'?HTMLSelectElement.prototype:el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event(el.tagName==='SELECT'?'change':'input',{bubbles:true}));})()`,
    );
    await delay(70);
  };
  assert.match(hostLog, /BROWSER FIXTURE: fake provider only/);
  const dashboard = () => fetch(url + "/api/company").then((r) => r.json());
  const plans = async () => (await dashboard()).data.sealedPlans ?? [];
  const today = () => fetch(url + "/api/company/today").then((r) => r.json());
  const calls = () => fetch(url + "/__fixture/sealed").then((r) => r.json());
  // Fixture controls go through the page, which sends the app's own origin and dev header.
  const fixture = (route, body = {}) =>
    evaluate(
      `fetch(${JSON.stringify(route)},{method:'POST',headers:{'X-Dev-Request':'1','Content-Type':'application/json'},body:${JSON.stringify(JSON.stringify(body))}}).then(r=>{if(!r.ok)throw Error('fixture '+r.status);return r.json()})`,
    );
  const card = (id) => `document.querySelector('[data-plan-id="${id}"]')`;
  const steps = (id) =>
    evaluate(
      `[...${card(id)}.querySelectorAll('.co-plan-step')].map(s=>s.className.replace('co-plan-step co-plan-step-',''))`,
    );
  const press = (id, text) =>
    evaluate(
      `(()=>{const b=[...${card(id)}.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(text)});if(!b)throw Error('No button '+${JSON.stringify(text)});b.click()})()`,
    );
  const approve = (id) =>
    evaluate(`${card(id)}.querySelector('.co-primary').click()`);
  const screenshot = async (name) => {
    await fs.mkdir(path.join(repo, "test-results"), { recursive: true });
    await fs.writeFile(
      path.join(repo, "test-results", name),
      Buffer.from(
        (await send("Page.captureScreenshot", { format: "png" })).data,
        "base64",
      ),
    );
  };

  // 1. A plan waits for its one yes: in the hero, in Needs you, and with the end state that leaves merge out.
  await fixture("/__fixture/sealed-mode", { mode: "ok", delayMs: 300 });
  const first = await fixture("/__fixture/sealed-propose");
  assert.equal(first.state, "proposed");
  await send("Page.navigate", { url: url + "/" });
  await until(
    () =>
      evaluate(
        `!!document.querySelector('.co-plan-hero[data-plan-id="${first.id}"]')`,
      ),
    "the plan is the desk's hero card",
  );
  assert.equal(
    await evaluate(
      `${card(first.id)}.querySelector('.co-primary').textContent`,
    ),
    "Yes, open the pull request",
    "the role words the yes button for the chosen end state",
  );
  assert.ok(
    (await today()).needsYou.some(
      (n) => n.kind === "sealed-plan" && n.targetId === first.id,
    ),
    "the plan waits in Needs you",
  );
  assert.equal(
    (await steps(first.id)).at(-1),
    "skipped",
    "merge is left out by default",
  );
  await evaluate(
    `${card(first.id)}.querySelectorAll('.co-plan-end input')[1].click()`,
  );
  await until(
    async () => (await steps(first.id)).at(-1) === "pending",
    "choosing merge includes it",
  );
  assert.equal(
    await evaluate(
      `${card(first.id)}.querySelector('.co-primary').textContent`,
    ),
    "Yes, fix and merge",
  );
  await evaluate(
    `${card(first.id)}.querySelectorAll('.co-plan-end input')[0].click()`,
  );
  await until(
    async () => (await steps(first.id)).at(-1) === "skipped",
    "back to a pull request",
  );
  await screenshot("sealed-plan-hero-desktop.png");

  // 2. One yes runs every step to the pull request, with milestones in the Developer's conversation.
  await approve(first.id);
  await until(
    async () =>
      (await plans()).find((p) => p.id === first.id)?.state === "completed",
    "one approval runs the plan to its end",
  );
  const done = (await plans()).find((p) => p.id === first.id);
  // The desk lists the finished plan under Done since yesterday, and the inbox has heard about it.
  await until(
    () =>
      evaluate(
        `document.querySelector('[aria-label="Done since yesterday"]')?.innerText.includes('Plan done')`,
      ),
    "the finished plan is in Done since yesterday",
  );
  const inbox = await fetch(url + "/api/company/notifications").then((r) =>
    r.json(),
  );
  assert.ok(
    inbox.items.some(
      (i) =>
        i.notice.title === "A plan finished" && i.notice.targetId === first.id,
    ),
    "the inbox says the plan finished",
  );
  // A finished plan leaves the hero; its card stays in the Developer's conversation, where the rest is checked.
  await send("Page.navigate", {
    url: `${url}/?view=employee&employee=${done.employeeId}&thread=${done.threadId}`,
  });
  await until(
    () => evaluate(`!!${card(first.id)}`),
    "the card in the Developer's conversation",
  );
  assert.equal(done.receipts.length, 6);
  assert.equal(done.endState, "pull-request");
  assert.equal(
    (await calls()).calls,
    6,
    "the merge step was never handed to the runner",
  );
  await until(
    async () =>
      (await steps(first.id)).join() ===
      "done,done,done,done,done,done,skipped",
    "the card shows every receipt",
  );
  const thread = await fetch(
    `${url}/api/company/employees/${done.employeeId}/threads/${done.threadId}`,
  ).then((r) => r.json());
  const said = thread.messages
    .filter((m) => m.author === done.employeeId)
    .map((m) => m.body);
  assert.ok(said.some((m) => m.startsWith("Starting “")));
  assert.ok(said.some((m) => m.startsWith("Run the repository's tests:")));
  assert.ok(
    said.some(
      (m) =>
        m.startsWith("Done: “") &&
        m.includes("example.invalid/crane-shop/pull/7"),
    ),
  );

  // 3. An uncertain step ends the plan, says what is known, is never retried and asks the owner to check.
  await fixture("/__fixture/sealed-mode", {
    mode: "uncertain-at:4",
    delayMs: 150,
  });
  const second = await fixture("/__fixture/sealed-propose");
  await until(
    () => evaluate(`!!${card(second.id)}`),
    "the second plan appears",
  );
  await approve(second.id);
  await until(
    async () =>
      (await plans()).find((p) => p.id === second.id)?.state === "unknown",
    "the uncertain step ends the plan",
  );
  const before = (await calls()).calls;
  await delay(1500);
  assert.equal(
    (await calls()).calls,
    before,
    "an uncertain step is never retried",
  );
  await until(
    () =>
      evaluate(`${card(second.id)}.innerText.includes('It was not retried')`),
    "the card says what is known",
  );
  assert.ok(
    (await today()).needsYou.some(
      (n) =>
        n.targetId === second.id && n.title.startsWith("Check what happened"),
    ),
  );

  await evaluate(
    `(()=>{const el=${card(second.id)}.querySelector('.co-plan-decline input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'The fictional branch exists.');el.dispatchEvent(new Event('input',{bubbles:true}));})()`,
  );
  await press(second.id, "Mark as checked");
  await until(
    async () =>
      (await plans()).find((p) => p.id === second.id)?.state === "checked",
    "the owner marks the uncertain step as checked",
  );
  assert.ok(!(await today()).needsYou.some((n) => n.targetId === second.id));
  assert.equal((await calls()).calls, before, "checking resumes nothing");

  // 4. Stop mid-run: the step in flight reports, nothing after it starts.
  await fixture("/__fixture/sealed-mode", { mode: "ok", delayMs: 1200 });
  const third = await fixture("/__fixture/sealed-propose");
  await until(() => evaluate(`!!${card(third.id)}`), "the third plan appears");
  await approve(third.id);
  await until(
    async () =>
      ((await plans()).find((p) => p.id === third.id)?.receipts.length ?? 0) >=
      1,
    "the first step finishes",
  );
  await until(
    () =>
      evaluate(
        `[...${card(third.id)}.querySelectorAll('button')].some(b=>b.textContent==='Stop')`,
      ),
    "Stop is offered",
  );
  await until(
    () =>
      evaluate(
        queueOpen +
          `,!!document.querySelector('[aria-label="Running plans"] [data-plan-id="${third.id}"]')`,
      ),
    "a running plan is under Working on",
  );
  await evaluate(queueClose);
  await press(third.id, "Stop");
  await until(
    async () =>
      (await plans()).find((p) => p.id === third.id)?.state === "stopped",
    "Stop applies even though receipts changed the plan",
  );
  await delay(2500);
  const stopped = (await plans()).find((p) => p.id === third.id);
  assert.ok(stopped.receipts.length < 7);
  assert.ok(
    stopped.receipts.filter((r) => r.outcome === "done").length <= stopped.next,
    "no step started after Stop",
  );
  assert.equal(
    await evaluate(`document.querySelector('.co-error')?.textContent ?? ''`),
    "",
  );

  // 5. Decline keeps the owner's reason; nothing runs.
  const fourth = await fixture("/__fixture/sealed-propose");
  await until(
    () => evaluate(`!!${card(fourth.id)}`),
    "the fourth plan appears",
  );
  const callsBeforeDecline = (await calls()).calls;
  await press(fourth.id, "Decline");
  await evaluate(
    `(()=>{const el=${card(fourth.id)}.querySelector('.co-plan-decline input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'Not this week.');el.dispatchEvent(new Event('input',{bubbles:true}));})()`,
  );
  await press(fourth.id, "Decline plan");
  await until(
    async () =>
      (await plans()).find((p) => p.id === fourth.id)?.state === "declined",
    "the plan is declined",
  );
  assert.equal(
    (await plans()).find((p) => p.id === fourth.id).reason,
    "Not this week.",
  );
  assert.equal((await calls()).calls, callsBeforeDecline);

  // 6. Two plans wait: approving the first with Merge must not carry that choice to the next one in the hero.
  const fifth = await fixture("/__fixture/sealed-propose");
  const sixth = await fixture("/__fixture/sealed-propose");
  await send("Page.navigate", { url: url + "/" });
  await until(
    () =>
      evaluate(
        `!!document.querySelector('.co-plan-hero[data-plan-id="${fifth.id}"]')`,
      ),
    "the first waiting plan leads",
  );
  await evaluate(
    `${card(fifth.id)}.querySelectorAll('.co-plan-end input')[1].click()`,
  );
  await until(
    () =>
      evaluate(
        `${card(fifth.id)}.querySelector('.co-primary').textContent==='Yes, fix and merge'`,
      ),
    "merge chosen on the first plan",
  );
  await approve(fifth.id);
  await until(
    () =>
      evaluate(
        `!!document.querySelector('.co-plan-hero[data-plan-id="${sixth.id}"]')`,
      ),
    "the next plan takes the hero",
  );
  assert.deepEqual(
    await evaluate(
      `[...${card(sixth.id)}.querySelectorAll('.co-plan-end input')].map(i=>i.checked)`,
    ),
    [true, false],
    "the next plan starts from its own default end state",
  );
  assert.equal(
    await evaluate(
      `${card(sixth.id)}.querySelector('.co-primary').textContent`,
    ),
    "Yes, open the pull request",
  );
  assert.equal(
    (await plans()).find((p) => p.id === fifth.id).endState,
    "merge",
  );

  // 7. Phone: a waiting plan is the hero, and approving works from it.
  await send("Emulation.setDeviceMetricsOverride", {
    width: 375,
    height: 812,
    deviceScaleFactor: 1,
    mobile: true,
  });
  await send("Page.navigate", { url: url + "/" });
  await until(
    () =>
      evaluate(
        `!!document.querySelector('.co-plan-hero[data-plan-id="${sixth.id}"]')`,
      ),
    "the phone desk leads with the plan",
  );
  await screenshot("sealed-plan-hero-phone.png");
  await approve(sixth.id);
  await until(
    async () =>
      (await plans()).find((p) => p.id === sixth.id)?.state !== "proposed",
    "approving works from the phone hero",
  );
  assert.deepEqual(errors, []);
  console.log(
    "PASS sealed plans: the plan card in the hero and conversation, one yes to a pull request with milestones, an uncertain step never retried and marked as checked, Stop mid-run, Decline with a reason, no end-state carry-over between plans, plans in Working on, Done since yesterday and the inbox, and approval from the phone.",
  );
} catch (e) {
  await fs.mkdir(path.join(repo, "test-results"), { recursive: true });
  await fs.writeFile(
    path.join(repo, "test-results/sealed-plan-browser-host.log"),
    hostLog,
  );
  throw e;
} finally {
  ws?.close();
  const exit = async (p) => {
    if (!p || p.exitCode !== null || p.signalCode !== null) return;
    const done = new Promise((r) => p.once("exit", r));
    p.kill();
    await Promise.race([done, delay(5000)]);
    if (p.exitCode === null && p.signalCode === null)
      throw Error(
        "Owned browser fixture process has not exited; temporary files retained.",
      );
  };
  await exit(browser);
  await exit(host);
  // Delete only this script's verified mkdtemp root after its own processes have exited.
  if (
    path.dirname(temporary) === path.resolve(os.tmpdir()) &&
    path.basename(temporary).startsWith("hirezero-manual-ui-")
  )
    await fs.rm(temporary, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 200,
    });
}
