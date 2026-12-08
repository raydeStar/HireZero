// Asks with steps (docs/adr/0205-asks-with-steps.md), in an installed headless Chrome against a disposable
// company-local host: a reply offers work, the desk leads with its question and steps, the owner drops a step, puts
// it back, rewords one and drops another, and one yes puts the kept steps on the work queue.
// No user browser profile or live provider; the compiled fake answers. All text is fictional.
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
// Optional: a folder for screenshots of each stage, for a person to look at.
const shots = process.env.HIREZERO_TEST_SHOTS;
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
      HIREZERO_BROWSER_SYNTHETIC_MODE: "company-conversation-browser",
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
  await until(async () => (await fetch(url + "/health")).ok, "host health");
  assert.match(hostLog, /BROWSER FIXTURE: fake provider only/);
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
    height: 1500,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: fetchTracker });
  const click = clicker(evaluate, until),
    idle = pageIdle(evaluate, until);
  const shot = async (name) => {
    if (!shots) return;
    await fs.mkdir(shots, { recursive: true });
    const image = await send("Page.captureScreenshot", { format: "png" });
    await fs.writeFile(
      path.join(shots, name + ".png"),
      Buffer.from(image.data, "base64"),
    );
  };
  const dashboard = () => fetch(url + "/api/company").then((r) => r.json());
  const ownerPost = async (action, fields) => {
    const r = await fetch(url + "/api/company/commands", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: url,
        "X-Dev-Request": "1",
      },
      body: JSON.stringify({
        requestId: crypto.randomUUID(),
        action,
        ...fields,
      }),
    });
    assert.equal(r.status, 200, action + ": " + (await r.clone().text()));
    return r.json();
  };
  const asks = async () => (await dashboard()).data.asks ?? [];
  // Waiting on the work queue: queued, or held there until a provider can run it.
  const queued = async (employee) =>
    (await dashboard()).data.tasks.filter(
      (t) =>
        t.employeeId === employee && ["queued", "blocked"].includes(t.state),
    );

  // The employee answers a private message and offers work in the same reply.
  const state = await dashboard(),
    marketing = state.data.employees.find((e) => e.roleId === "marketing"),
    thread = state.data.threads.find(
      (t) =>
        t.employeeId === marketing.id && (t.scope ?? "employee") === "employee",
    );
  // A company with work in hand opens on the desk; a brand-new one opens on its first-run page instead.
  await ownerPost("task.create", {
    employeeId: marketing.id,
    threadId: thread.id,
    skill: "marketing-goal-draft",
    body: "Fictional earlier work",
  });
  const before = (await queued(marketing.id)).length;
  const prepared = await ownerPost("conversation.prepare", {
    employeeId: marketing.id,
    threadId: thread.id,
    scope: "employee",
    body: "What would you do next? ASK_FIXTURE",
    creditAllowance: 1,
  });
  await ownerPost("measured.run", {
    id: prepared.attempt.id,
    expectedVersion: prepared.attempt.version,
    digest: prepared.attempt.measured.digest,
    decision: "accept-soft-limits",
  });
  const offered = await until(async () => {
    const open = (await asks()).filter((a) => a.state === "open");
    return open.length === 1 && open[0];
  }, "the reply raised one ask");
  assert.equal(
    offered.question,
    "May I make the fictional site easier to find in search?",
  );
  assert.equal(offered.steps.length, 3);
  assert.equal((await queued(marketing.id)).length, before, "nothing queued");

  // The desk leads with the question; the steps are on the card, each with Change and a small x.
  await send("Page.navigate", { url: url + "/" });
  const lead = `document.querySelector('.hz-desk .hz-lead')`;
  const stepTexts = `[...${lead}.querySelectorAll('.hz-ask-steps .hz-ask-text')].map(s=>s.firstChild.textContent)`;
  await until(
    () => evaluate(`!!${lead}?.querySelector('.hz-ask')`),
    "the ask is the desk's one thing",
  );
  await idle();
  assert.equal(
    await evaluate(`${lead}.querySelector('.hz-lead-say').textContent`),
    offered.question,
  );
  assert.deepEqual(await evaluate(stepTexts), [
    "Rewrite the home page title",
    "Add a plain page for each kit",
    "Write alt text for the product photos",
  ]);
  assert.match(
    await evaluate(`document.querySelector('.hz-desk h2').textContent`),
    /^Good (morning|afternoon|evening)\./,
  );
  await shot("1-offered");

  // Drop the second step: it moves to "Left out" and the button counts two. Put it back: three again.
  await evaluate(
    `${lead}.querySelector('[aria-label^="Leave out step 2"]').click()`,
  );
  await until(
    () =>
      evaluate(
        `${lead}.querySelectorAll('.hz-ask-dropped li').length===1&&!!${lead}.textContent.includes('Add 2 steps to the work queue')`,
      ),
    "step 2 left out",
  );
  assert.match(
    await evaluate(`${lead}.querySelector('.hz-ask-dropped').textContent`),
    /Left out: Add a plain page for each kit/,
  );
  await shot("2-left-out");
  await click("Put back");
  await until(
    () =>
      evaluate(
        `${lead}.querySelectorAll('.hz-ask-dropped li').length===0&&${lead}.textContent.includes('Add 3 steps to the work queue')`,
      ),
    "step 2 put back",
  );
  assert.equal(
    (await evaluate(stepTexts)).length,
    3,
    "the step keeps its place",
  );
  assert.equal((await evaluate(stepTexts))[1], "Add a plain page for each kit");

  // Reword the first step. While it is being edited the yes button waits.
  await evaluate(`${lead}.querySelector('.hz-ask-tools .hz-link').click()`);
  await until(
    () => evaluate(`!!${lead}.querySelector('.hz-ask-edit input')`),
    "step 1 is editable",
  );
  assert.equal(
    await evaluate(
      `[...${lead}.querySelectorAll('button')].find(b=>b.textContent.includes('to the work queue')).disabled`,
    ),
    true,
  );
  await evaluate(
    `(()=>{const input=${lead}.querySelector('.hz-ask-edit input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'Rewrite the home page title and description');input.dispatchEvent(new Event('input',{bubbles:true}));})()`,
  );
  await click("Save");
  await until(
    async () =>
      (await evaluate(stepTexts))[0] ===
      "Rewrite the home page title and description",
    "step 1 reworded",
  );
  assert.match(
    await evaluate(`${lead}.querySelector('.hz-ask-steps li').textContent`),
    /changed by you/,
  );

  // Drop the third, then say yes: two cards land on the work queue, named by the kept steps.
  await evaluate(
    `${lead}.querySelector('[aria-label^="Leave out step 3"]').click()`,
  );
  await until(
    () =>
      evaluate(`${lead}.textContent.includes('Add 2 steps to the work queue')`),
    "step 3 left out",
  );
  await shot("3-edited");
  assert.equal(
    (await queued(marketing.id)).length,
    before,
    "still nothing queued",
  );
  await click("Add 2 steps to the work queue");
  const answered = await until(async () => {
    const ask = (await asks()).find((a) => a.id === offered.id);
    return ask.state === "queued" && ask;
  }, "the ask is queued");
  assert.equal(answered.tasks.length, 2);
  const added = (await queued(marketing.id)).filter((t) =>
    answered.tasks.includes(t.id),
  );
  assert.deepEqual(
    added.map((t) => t.input.split("\n")[0]),
    [
      "Rewrite the home page title and description",
      "Add a plain page for each kit",
    ],
  );
  await until(
    () => evaluate(`!document.querySelector('.hz-desk .hz-ask')`),
    "the ask left the desk",
  );
  await until(
    () =>
      evaluate(
        `(()=>{const next=document.querySelector('.hz-desk [aria-label="Up next"]')?.textContent??'';return next.includes('Rewrite the home page title and description')&&next.includes('Add a plain page for each kit');})()`,
      ),
    "both steps are Up next on the work queue",
  );
  await shot("4-queued");

  // The conversation keeps the reply without its ask lines, and says what happened to the ask.
  await click("Give Marketing a task");
  await until(
    () => evaluate(`!!document.querySelector('.hz-ask-closed')`),
    "the closed ask in the conversation",
  );
  assert.match(
    await evaluate(`document.querySelector('.hz-ask-closed').textContent`),
    /May I make the fictional site easier to find in search\? 2 steps added to my work queue; 1 left out\./,
  );
  assert.equal(
    await evaluate(
      `document.body.innerText.includes('[ask:')||document.body.innerText.includes('[step:')`,
    ),
    false,
    "the ask lines never reach the page",
  );
  await shot("5-conversation");
  assert.deepEqual(errors, []);
  console.log(
    "PASS asks with steps: a reply offers work, the desk leads with its question, a step is left out and put back, another reworded, and one yes puts the kept steps on the work queue by name.",
  );
  await send("Browser.close").catch(() => {});
} catch (e) {
  await fs.mkdir(path.join(repo, "test-results"), { recursive: true });
  await fs.writeFile(
    path.join(repo, "test-results/ask-browser-host.log"),
    hostLog,
  );
  throw e;
} finally {
  ws?.close();
  browser?.kill();
  host.kill();
  await delay(400);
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
