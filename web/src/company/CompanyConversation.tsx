import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { EmployeeAvatar } from "./EmployeeAvatar";
import { AboutYou } from "./AboutYou";
import { EmployeeSays, Working } from "./EmployeeSays";
import { useNow } from "./time";
import {
  ArrowUp,
  Info,
  MessageSquareText,
  MoreHorizontal,
  Paperclip,
  Plus,
  SlidersHorizontal,
  X,
  Zap,
} from "lucide-react";
import {
  attachmentAccept,
  attachmentBytes,
  attachmentKind,
  readConversationAttachment,
  type ConversationAttachment,
} from "./conversationAttachments";
import { api } from "../lib/api";
import { roleIdentity, skillInput } from "../roles/company";
import { EmployeeActions } from "./EmployeeActions";
import type { Ask, Employee, Event, SealedPlan, Snapshot, StatsProposal, ThreadDetail, Work } from "./api";
import { AskCard } from "./AskCard";
import { PlanCard } from "./PlanCard";
import { RoleArt } from "./RoleArt";
import { ConversationJob } from "./ConversationJob";
import { MeasuredJob } from "./MeasuredJob";
import { ConnectCard } from "./ConnectCard";
import { StatsCard } from "./StatsCard";
import { DraftMarkdown } from "./DraftMarkdown";
import { employeeState, humanize, shortId, taskState, workName } from "./labels";
import { useMemberAccess } from "./MemberAccess";
import { ModelChoice } from "./ModelChoice";
import { readableReply, replyFields, stoppedReply } from "./replyText";
import { defaultAllowance, spendText, SpendLimit } from "./allowance";
import { customerView } from "./audience";
import { Fold, isLong } from "./Fold";
import { Personality } from "./Personality";
import { prepareRevisionRun } from "./ArtifactRevision";
import { workTitle } from "./Cockpit";
import { workContext } from "./WorkContext";
import {
  canRequestRevision,
  looksLikeRevision,
  revisionWords,
  pendingDraft,
  revisionTarget,
  type RevisionCandidate,
} from "./workRevision";

export type ConversationDraft = {
  body: string;
  skill: string;
  brief: Record<string, string>;
  evidence: string[];
  recipient: string;
  delivery?: string;
  allowance?: string;
  modelRoute?: string;
  attachments?: ConversationAttachment[];
  // The owner chose to send words that read like a revision as an ordinary message.
  asMessage?: boolean;
  // A correction started from a proposal ("Change this" on a round's job) goes to that proposal's task.
  reviseTaskId?: string;
  // The owner chose that proposal in the Task context picker (docs/adr/0197): the message revises it whatever its
  // wording. Without a choice, wording detection stays the fallback (docs/adr/0189).
  pinned?: boolean;
  // A question asked from a Stats chart (docs/adr/0203): the conversation sends it once it opens, as if the owner had
  // pressed Send. The owner's unsent words wait in `aside` and come back after it is sent.
  sendOnOpen?: string;
  aside?: { body: string; attachments?: ConversationAttachment[] };
};
const emptyDraft = (): ConversationDraft => ({
  body: "",
  skill: "chat",
  brief: {},
  evidence: [],
  recipient: "",
  delivery: "send",
});
type Props = {
  memberRole?: string;
  snapshot: Snapshot;
  events: Event[];
  employee?: Employee;
  company: boolean;
  thread: string;
  detail: ThreadDetail | null;
  busy: boolean;
  drafts: Map<string, ConversationDraft>;
  updateDraft: (scope: string, update: (current: ConversationDraft | undefined) => ConversationDraft) => void;
  run: (action: string, fields: Record<string, unknown>) => Promise<unknown>;
  refresh: () => Promise<void>;
  open: (employeeId: string, threadId: string) => void;
  createThread: () => Promise<void>;
  // Conversation replies open their review here, rather than a work window with no reply controls.
  focusReply?: string;
  onShowWork?: (task: Work) => void;
  onOpenPlans?: () => void;
  onRememberResult?: (artifactId: string) => void;
  onRepeatWork?: (taskId: string) => void;
  // Opens Company settings → Integrations, for a Connect card whose integration is set up there.
  onOpenSetup?: () => void;
  // Opens the employee's Stats view, from a suggested Stats change (docs/adr/0201).
  onOpenStats?: () => void;
  // Home's desk: controls for the conversation's toolbar, and items at the end of the conversation (the employee's
  // note, a shift's latest round, work running elsewhere), just above your newest messages until they are answered.
  toolbar?: ReactNode;
  // More items for the conversation's ⋯ menu, such as Collapse all.
  menu?: ReactNode;
  // The employee's top bar holds the conversation picker, the role's action and ⋯; this leaves them out.
  headerTools?: boolean;
  trailing?: ReactNode;
  // Before the messages, in place of the empty-conversation hello: such as a guide greeting a new owner.
  leading?: ReactNode;
};

export function CompanyConversation({
  memberRole,
  snapshot,
  events,
  employee,
  company,
  thread,
  detail,
  busy,
  drafts,
  updateDraft,
  run,
  refresh,
  open,
  createThread,
  focusReply,
  onShowWork,
  onOpenPlans,
  onRememberResult,
  onRepeatWork,
  onOpenSetup,
  onOpenStats,
  toolbar,
  menu,
  headerTools = false,
  trailing,
  leading,
}: Props) {
  const { canWork } = useMemberAccess();
  const scope = company ? "company" : (employee?.id || "missing") + ":" + thread,
    draft = drafts.get(scope) ?? emptyDraft(),
    d = snapshot.data;
  const [notice, setNotice] = useState(""),
    [readingFile, setReadingFile] = useState(false),
    [localError, setLocalError] = useState(""),
    [companyDetail, setCompanyDetail] = useState<ThreadDetail | null>(null);
  const sending = useRef(false),
    scroll = useRef<HTMLDivElement>(null),
    stick = useRef(true),
    input = useRef<HTMLTextAreaElement>(null),
    mounted = useRef(true),
    companyRequest = useRef(0);
  const filePicker = useRef<HTMLInputElement>(null),
    fileRequest = useRef(0),
    reading = useRef(false),
    section = useRef<HTMLElement>(null),
    options = useRef<HTMLDetailsElement>(null);
  // The + menu closes on a click outside it or on Escape, like any menu.
  useEffect(() => {
    const close = (event: PointerEvent | KeyboardEvent) => {
      const menu = options.current;
      if (!menu?.open) return;
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !menu.contains(event.target as Node))
        menu.open = false;
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, []);
  const closeOptions = () => {
    if (options.current) options.current.open = false;
  };
  const openOptions = () => {
    if (options.current) options.current.open = true;
  };
  // Tools keep their own panel above the message box (its recovery state lives there); the + menu opens it.
  const openTools = () => {
    closeOptions();
    const strip = section.current?.querySelector<HTMLDetailsElement>(".co-action-strip");
    if (!strip) return;
    strip.open = true;
    strip.querySelector("summary")?.focus();
  };
  useEffect(() => {
    fileRequest.current++;
    reading.current = false;
    setReadingFile(false);
    return () => {
      fileRequest.current++;
    };
  }, [scope]);
  const attached = draft.attachments ?? [];
  async function attach(file?: File) {
    if (!file || reading.current || busy || company || draft.skill !== "chat") return;
    if (attached.length >= 3) {
      setLocalError("Attach up to three files per message.");
      return;
    }
    reading.current = true;
    const request = ++fileRequest.current;
    setReadingFile(true);
    setLocalError("");
    try {
      const result = await readConversationAttachment(file);
      if (request !== fileRequest.current) return;
      updateDraft(scope, (previous) => ({
        ...(previous ?? emptyDraft()),
        attachments: [...(previous?.attachments ?? []), result],
      }));
    } catch (error) {
      if (request === fileRequest.current) setLocalError((error as Error).message);
    } finally {
      if (request === fileRequest.current) {
        reading.current = false;
        setReadingFile(false);
      }
    }
  }
  const target = company ? d.employees.find((e) => e.id === draft.recipient) : employee,
    role = d.roles.find((r) => r.id === employee?.roleId),
    structured = company ? undefined : skillInput(role, draft.skill),
    hasTools = canWork && !company && !!employee && !!role?.actions?.length;
  const companyThread = company
    ? d.threads.find((t) => t.employeeId === target?.id && t.scope === "company")
    : undefined;
  const privateReady =
    !!employee &&
    detail?.thread.id === thread &&
    detail.thread.employeeId === employee.id &&
    (detail.thread.scope ?? "employee") === "employee";
  const companyReady =
    companyDetail?.thread.id === companyThread?.id &&
    companyDetail?.thread.employeeId === target?.id &&
    companyDetail?.thread.scope === "company";
  const shown = company ? (companyReady ? companyDetail : null) : privateReady ? detail : null,
    shownThread = company ? companyThread?.id : thread;
  const tasks = d.tasks.filter((t) => t.employeeId === target?.id && t.threadId === shownThread),
    artifacts = d.artifacts.filter((a) => tasks.some((t) => t.id === a.taskId));
  const taskDrafts =
    !company && employee && onShowWork && privateReady
      ? d.tasks
          .filter((task) => task.employeeId === employee.id && canRequestRevision(task, role))
          .map((task) => ({ task, artifact: pendingDraft(task, d.artifacts) }))
          .filter(
            (record): record is RevisionCandidate =>
              record.artifact?.state === "needs_review" && !d.staleDraftIds?.includes(record.artifact.id),
          )
      : [];
  // "Make it ten existing customers": a correction goes to the proposal it is about (docs/adr/0189).
  const aimed = taskDrafts.find(({ task }) => task.id === draft.reviseTaskId);
  const revision =
    draft.asMessage || structured || attached.length
      ? undefined
      : aimed && (draft.pinned || revisionWords(draft.body))
        ? { clear: aimed }
        : looksLikeRevision(draft.body)
          ? revisionTarget(taskDrafts)
          : undefined;
  const messages =
    shown?.messages.filter((m) => m.author === "owner" || !artifacts.some((a) => a.body === m.body)) ?? [];
  // Work sits after the latest shown message at its watermark, so a revision whose watermark is a hidden result
  // message does not drop below later conversation (dogfood, 2026-10-30).
  // A finished reply's details sit under the reply it wrote, not between the question and its answer (UX round 11).
  const replyAfter = (t: Work) => {
    if (t.kind !== "conversation" || t.state !== "completed") return undefined;
    const next = messages.find((m) => m.sequence > t.watermark);
    return next && next.author !== "owner" ? next.sequence : undefined;
  };
  const anchorOf = (t: Work) =>
    replyAfter(t) ?? messages.reduce((found, m) => (m.sequence <= t.watermark ? m.sequence : found), Number.NaN);
  // Work from before the first message on screen opens the conversation; it never trails your latest message
  // (owner, 2026-12-04: a shift thread's rounds sat below a question asked after them).
  const orphaned = tasks.filter((t) => Number.isNaN(anchorOf(t)));
  // A card follows the last message on screen at or before the point it was raised, even when that message is hidden.
  const placedAt = (sequence: number) =>
    messages.reduce((found, m) => (m.sequence <= sequence ? m.sequence : found), Number.NaN);
  // Sealed plans this employee proposed here, after the message that was latest when they were proposed.
  const plans = company ? [] : (d.sealedPlans ?? []).filter((p) => p.threadId === shownThread);
  const planCard = (plan: SealedPlan) => (
    <PlanCard key={plan.id} snapshot={snapshot} plan={plan} busy={busy} run={run} />
  );
  // Stats changes this employee suggested here, after the reply that suggested them (docs/adr/0201).
  const suggestions = company ? [] : (d.statsProposals ?? []).filter((p) => p.threadId === shownThread);
  const statsCard = (proposal: StatsProposal) => (
    <StatsCard
      key={proposal.id}
      proposal={proposal}
      canWork={canWork}
      busy={busy}
      run={run}
      onOpenStats={onOpenStats}
    />
  );
  // Work this employee offered here, after the reply that offered it (docs/adr/0205).
  const asks = company ? [] : (d.asks ?? []).filter((a) => a.threadId === shownThread);
  const askCard = (ask: Ask) => <AskCard key={ask.id} ask={ask} canWork={canWork} busy={busy} run={run} />;
  const latestReply = messages.filter((m) => m.author !== "owner").at(-1)?.id;
  // Your newest messages end the conversation until they are answered: cards that always come last (Connect cards, a
  // shift's latest round) sit just above them, so what you just sent is at the bottom (owner, 2026-12-04).
  // A message is answered by a reply, or by work, a plan or a Stats card under it; a reply's own card is not one.
  const answered = messages.reduce(
    (last, m, i) =>
      m.author !== "owner" ||
      tasks.some((t) => t.kind !== "conversation" && anchorOf(t) === m.sequence) ||
      plans.some((p) => placedAt(p.afterSequence) === m.sequence) ||
      suggestions.some((p) => placedAt(p.afterSequence) === m.sequence) ||
      asks.some((a) => placedAt(a.afterSequence) === m.sequence)
        ? i
        : last,
    -1,
  );
  const ownTail = messages[answered + 1]?.id;
  const closing = (
    <>
      {/* Connect cards this conversation raised (docs/adr/0046-connect-cards.md). */}
      {!company &&
        (d.connections ?? [])
          .filter((c) => c.threadId === thread && c.state !== "dismissed")
          .map((c) => (
            <ConnectCard
              key={c.id}
              memberRole={memberRole}
              request={c}
              snapshot={snapshot}
              run={run}
              refresh={refresh}
              onOpenSetup={() => onOpenSetup?.()}
            />
          ))}
      {trailing}
    </>
  );
  // An API model enforces the reply allowance as a cap in US cents; included usage has no per-job limit, so its
  // planning default is sent unasked (docs/adr/0177-plain-spend-limits.md).
  const cents =
    (snapshot.capabilities.modelChoices?.find((option) => option.route === draft.modelRoute)?.allowanceUnit ??
      snapshot.capabilities.allowanceUnit) === "usd-cents";
  const allowanceValue = cents ? (draft.allowance ?? defaultAllowance(true)) : defaultAllowance(false);
  // "Message prepared… Send" stops being true once the prepared reply is sent, cancelled or expires.
  const replyWaiting = tasks.some((t) => d.measured?.some((m) => m.taskId === t.id && m.job.state === "proposed"));
  const waitingBefore = useRef(false);
  useEffect(() => {
    if (waitingBefore.current && !replyWaiting)
      setNotice((current) => (current.startsWith("Reply ready") ? "" : current));
    waitingBefore.current = replyWaiting;
  }, [replyWaiting]);
  const eligible =
      !!snapshot.capabilities.conversationalReplies &&
      target?.state === "active" &&
      !!d.roles.find((r) => r.id === target.roleId)?.skills.includes("chat") &&
      (company || draft.skill === "chat"),
    reply = eligible && draft.delivery !== "save",
    // One sign-off (owner decision, 2026-11-06, docs/adr/0183-one-sign-off-per-reply.md): Send prepares the reply,
    // checks the server's sealed context and authorizes it, within the spend limit shown on the button.
    sendNow = reply && (draft.delivery ?? "send") === "send";
  const held = d.measured?.some((a) =>
    ["provider-accounting-unconfirmed", "provider-termination-unconfirmed"].includes(a.error || ""),
  );
  const pending = d.tasks.some(
    (t) =>
      t.kind === "conversation" &&
      t.employeeId === target?.id &&
      d.measured?.some((a) => a.taskId === t.id && ["proposed", "dispatched"].includes(a.job.state)),
  );
  function update(value: Partial<ConversationDraft>) {
    updateDraft(scope, (previous) => ({ ...(previous ?? emptyDraft()), ...value }));
  }
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  // A question asked from a Stats chart is sent once, when this conversation is ready (docs/adr/0203). If it cannot
  // be sent (a reply still waiting, say), it stays in the message box with the reason.
  const askedOnOpen = useRef("");
  useEffect(() => {
    const ask = draft.sendOnOpen;
    if (!ask || askedOnOpen.current === ask || !privateReady || busy) return;
    askedOnOpen.current = ask;
    void send().finally(() =>
      updateDraft(scope, (current) =>
        current?.sendOnOpen === ask ? { ...current, sendOnOpen: undefined } : (current ?? emptyDraft()),
      ),
    );
  }, [draft.sendOnOpen, privateReady, busy]);
  useEffect(() => {
    const request = ++companyRequest.current;
    setCompanyDetail(null);
    if (company && companyThread)
      void api<ThreadDetail>("/company/employees/" + companyThread.employeeId + "/threads/" + companyThread.id)
        .then((next) => {
          if (mounted.current && request === companyRequest.current) setCompanyDetail(next);
        })
        .catch((e) => {
          if (mounted.current && request === companyRequest.current) setLocalError(e.message);
        });
  }, [company, companyThread?.id, d.cursor]);
  useEffect(() => {
    if (scroll.current && stick.current) scroll.current.scrollTop = scroll.current.scrollHeight;
  }, [messages.length, tasks.length, artifacts.length, events.length, !!shown]);
  // A conversation opens at its latest message, wherever the last one was left scrolled (owner, 2026-12-04), and
  // stays there while cards below finish laying out, until the owner scrolls up.
  useEffect(() => {
    stick.current = true;
  }, [thread, employee?.id, company]);
  useEffect(() => {
    const box = scroll.current,
      content = box?.firstElementChild;
    if (!box || !content || typeof ResizeObserver === "undefined") return;
    const follow = new ResizeObserver(() => {
      if (stick.current) box.scrollTop = box.scrollHeight;
    });
    follow.observe(content);
    return () => follow.disconnect();
  }, [!!shown]);
  const focusedReply = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!focusReply) {
      focusedReply.current = undefined;
      return;
    }
    if (focusedReply.current === focusReply || !shown) return;
    const card = Array.from(scroll.current?.querySelectorAll<HTMLElement>("[data-reply-task]") ?? []).find(
      (element) => element.dataset.replyTask === focusReply,
    );
    if (!card) return;
    focusedReply.current = focusReply;
    const details = card.querySelector<HTMLDetailsElement>(":scope > details");
    if (details) details.open = true;
    card.scrollIntoView({ block: "center" });
    card.focus({ preventScroll: true });
  }, [focusReply, shown, tasks.length]);
  async function revise(candidate: RevisionCandidate) {
    if (sending.current || busy || !draft.body.trim()) return;
    const sent = draft;
    sending.current = true;
    setLocalError("");
    setNotice("");
    try {
      const result = (await run("artifact.revise", {
        id: candidate.artifact.id,
        expectedVersion: candidate.artifact.version,
        digest: candidate.artifact.digest,
        decision: "changes",
        body: sent.body.trim(),
      })) as Work | undefined;
      if (!result?.id) return;
      await prepareRevisionRun(run, result, snapshot.capabilities);
      updateDraft(scope, (current) =>
        JSON.stringify(current ?? sent) === JSON.stringify(sent)
          ? { ...sent, body: "", asMessage: undefined, reviseTaskId: undefined, pinned: undefined }
          : (current ?? sent),
      );
      if (mounted.current) {
        setNotice(
          `Revision of “${workTitle(snapshot, candidate.task)}” saved and ready for your go-ahead. The original draft is kept.`,
        );
        onShowWork?.(result);
      }
    } finally {
      sending.current = false;
    }
  }
  async function send(): Promise<boolean> {
    if (sending.current || reading.current || busy || (!company && (!privateReady || employee?.state !== "active")))
      return false;
    if (aimed && !draft.asMessage && !revisionWords(draft.body)) return false;
    if (revision && "clear" in revision) {
      await revise(revision.clear);
      return false;
    }
    if (revision) {
      setLocalError("Choose the proposal to revise, or send this as a message.");
      return false;
    }
    const sent = draft,
      sentInput = company ? undefined : skillInput(role, sent.skill),
      body = sentInput ? JSON.stringify(sent.brief) : sent.body;
    if (!body.trim()) return false;
    if (attached.some((file) => !file.text.trim()) || attachmentBytes(attached) > 6000) {
      setLocalError("Keep the relevant text in each attachment, within 6,000 bytes total. Nothing has been sent.");
      return false;
    }
    if (attached.length && (company || sent.skill !== "chat")) {
      setLocalError("Use Conversation for these attachments, or remove them before changing work type.");
      return false;
    }
    if (sentInput && sentInput.fields.some((field) => !sent.brief[field]?.trim())) {
      setLocalError("Complete every " + sentInput.label.toLowerCase() + " field.");
      return false;
    }
    if (reply && (held || pending)) {
      setLocalError(
        held
          ? "Replies are paused for accounting or runtime reconciliation. No automatic retry is available."
          : "Finish or cancel this employee’s prepared reply before preparing another.",
      );
      return false;
    }
    const sentAllowance = cents ? (sent.allowance ?? defaultAllowance(true)) : defaultAllowance(false);
    if (reply && !(Number(sentAllowance) > 0 && Number(sentAllowance) <= 1000)) {
      setLocalError("Enter a spend limit between $0.01 and $10.00.");
      openOptions();
      return false;
    }
    sending.current = true;
    setLocalError("");
    setNotice("");
    try {
      let result: unknown;
      if (reply)
        result = await run("conversation.prepare", {
          employeeId: target!.id,
          threadId: company ? companyThread?.id : thread,
          scope: company ? "company" : "employee",
          body,
          creditAllowance: Number(sentAllowance),
          modelRoute: sent.modelRoute || null,
          evidence: company ? [] : sent.evidence,
          attachments: sent.attachments,
        });
      else if (company) result = await run("company.message", { body });
      else
        result = await run("message.send", {
          employeeId: employee!.id,
          threadId: thread,
          body,
          skill: sent.skill === "chat" ? undefined : sent.skill,
          evidence: sent.evidence,
          attachments: sent.attachments,
        });
      if (!result) return false;
      let started = false;
      if (sendNow) started = await authorizePrepared(result as { task?: Work });
      updateDraft(scope, (current) =>
        JSON.stringify(current ?? sent) === JSON.stringify(sent)
          ? {
              ...sent,
              body: sent.aside?.body ?? "",
              brief: {},
              attachments: sent.aside?.attachments ?? [],
              asMessage: undefined,
              reviseTaskId: undefined,
              pinned: undefined,
              sendOnOpen: undefined,
              aside: undefined,
            }
          : (current ?? sent),
      );
      if (mounted.current) {
        setNotice(
          sendNow
            ? started
              ? ""
              : "Your message is saved, but the reply couldn’t start on its own. Check it below and send it."
            : reply
              ? "The reply is ready for you to check below. Nothing has been sent yet."
              : company || sent.skill === "chat"
                ? company
                  ? "Saved for the company. Nobody replies until you ask someone."
                  : `Saved. ${employee?.name ?? "They"} will see it next time you ask for a reply.`
                : `Saved. ${employee?.name ?? "They"} will start once you approve it below.`,
        );
        input.current?.focus();
      }
      return true;
    } finally {
      sending.current = false;
    }
  }
  // The second half of one sign-off: the sealed context the server will send must be the one just prepared.
  async function authorizePrepared(prepared: { task?: Work }) {
    try {
      const latest = await api<Snapshot>("/company");
      const entry = latest.data.measured?.find((m) => m.taskId === prepared.task?.id && m.job.state === "proposed");
      if (!entry) return false;
      const packet = await api<{ attempt: { id: string; measured: { digest: string } } }>(
        "/company/measured/" + entry.id,
      );
      if (packet.attempt.id !== entry.id || packet.attempt.measured.digest !== entry.job.digest) return false;
      return !!(await run("measured.run", {
        id: entry.id,
        expectedVersion: entry.version,
        digest: entry.job.digest,
        decision: "accept-soft-limits",
      }));
    } catch {
      return false;
    }
  }
  const job = (task: Work) =>
    task.kind === "conversation" ? (
      <ReplyTurn key={task.id} task={task} snapshot={snapshot} busy={busy} run={run} refresh={refresh} />
    ) : (
      <ConversationJob
        key={task.id}
        collapseEmptyDraft={!company}
        task={task}
        snapshot={snapshot}
        busy={busy}
        run={run}
        refresh={refresh}
        open={open}
        onOpenResult={onShowWork}
        onOpenPlans={onOpenPlans}
        onRememberResult={onRememberResult}
        onRepeatWork={onRepeatWork}
      />
    );
  return (
    <section
      ref={section}
      className="fe-chat co-conversation"
      aria-label={company ? "Company conversation" : "Private employee conversation"}
    >
      <div className="co-conversation-context">
        <div className="co-context-line">
          {/* An employee's responsibility is in its header's tooltip and its settings; the toolbar keeps one row. */}
          {(company || !employee) && (
            <p className="co-context-summary">
              {company
                ? "Notes for the whole company. To get an answer, choose who replies below the message box."
                : "Choose an employee conversation from the sidebar."}
            </p>
          )}
          {employee && !headerTools && (
            <>
              <label className="co-thread-picker">
                <span className="co-hidden-label">Conversation</span>
                <select
                  aria-label="Employee conversation"
                  value={thread}
                  onChange={(e) => open(employee.id, e.target.value)}
                >
                  {d.threads
                    .filter((t) => t.employeeId === employee.id && (t.scope ?? "employee") === "employee")
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {threadLabel(t.title)}
                      </option>
                    ))}
                </select>
              </label>
            </>
          )}
          {!headerTools && toolbar}
          {/* One row: the conversation, the role's own action, and ⋯ for the rest (owner, 2026-12-04). The two
              panels below open from the menu and keep their own close control. */}
          {!headerTools && (
            <ConversationMenu>
              {employee && canWork && (
                <button
                  className="co-ghost"
                  disabled={busy || employee.state === "retired"}
                  onClick={() => void createThread()}
                >
                  <Plus size={14} aria-hidden="true" />
                  <span className="co-toolbar-text">New conversation</span>
                </button>
              )}
              {employee && privateReady && (
                <button className="co-ghost" onClick={() => openPanel(section.current, ".co-private-context")}>
                  <SlidersHorizontal size={14} aria-hidden="true" />
                  <span className="co-toolbar-text">Context and settings</span>
                </button>
              )}
              <button className="co-ghost" onClick={() => openPanel(section.current, ".co-about")}>
                <Info size={14} aria-hidden="true" />
                <span className="co-toolbar-text">How replies work</span>
              </button>
              {menu}
            </ConversationMenu>
          )}
          {employee && privateReady && (
            <PrivateContext
              employee={employee}
              soul={role?.soul}
              detail={detail!}
              busy={busy}
              run={run}
              snapshot={snapshot}
            />
          )}
          {/* How a reply is authorized, one click away rather than in every header (UX audit, 2026-10-20). */}
          <details className="co-about">
            <summary aria-label="How replies work" title="How replies work">
              <Info size={15} aria-hidden="true" />
            </summary>
            <p>
              {snapshot.capabilities.conversationalReplies
                ? "One text-only reply can be prepared, reviewed and explicitly authorized. Each turn needs its own approval; no tools, coding or autonomous follow-up."
                : "Live replies unavailable. Messages remain saved locally; eligible draft jobs retain separate approval."}
            </p>
            <p>
              {customerView()
                ? "Preparing sends no model request. The final Send authorizes one reply, included in your plan."
                : cents
                  ? "Preparing sends no model request. The final Send authorizes one reply, refused before sending if the most it could cost is over your spend limit."
                  : "Preparing sends no model request. The final Send authorizes one reply from your plan’s included usage, which has no per-job limit. Nothing is bought, and no API key is used instead."}
            </p>
            <p>Replies are informational. Work and decisions still need your approval.</p>
            {company && <p>Private employee notes, department facts and private conversations are excluded.</p>}
          </details>
        </div>
      </div>
      <div
        className="fe-chat-scroll"
        ref={scroll}
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 100;
        }}
      >
        <div className="fe-thread">
          {company && (
            <>
              {events
                .filter((e) => e.type === "owner.note")
                .map((event) => (
                  <article key={event.sequence} className="fe-msg user">
                    <div className="fe-msg-body">
                      <div className="fe-msg-meta">
                        <strong>You · saved company note</strong>
                      </div>
                      <div className="fe-msg-content">
                        <p>{event.text}</p>
                      </div>
                    </div>
                  </article>
                ))}
              <details className="co-company-updates">
                <summary>Company updates ({events.filter((e) => e.type !== "owner.note").length})</summary>
                {events
                  .filter((e) => e.type !== "owner.note")
                  .map((event) => (
                    <article key={event.sequence}>
                      <small>{new Date(event.at).toLocaleString()}</small>
                      <p>{event.text}</p>
                    </article>
                  ))}
              </details>
              {target && (
                <p className="co-muted">
                  Company conversation with {target.name}. Only this company thread enters its reviewed reply.
                </p>
              )}
            </>
          )}
          {!company && !privateReady ? (
            <p role="status">
              {employee && thread
                ? "Opening this conversation."
                : "Choose a conversation or create one for this employee."}
            </p>
          ) : (
            <>
              {leading}
              {!leading && !messages.length && !tasks.length && (
                <div className="fe-hello">
                  {!company && roleIdentity(employee?.roleId)?.Art ? (
                    <RoleArt roleId={employee?.roleId} className="co-hello-art" />
                  ) : (
                    <MessageSquareText size={24} />
                  )}
                  <h2>
                    {company
                      ? canWork
                        ? "What should we work on?"
                        : "Company conversation"
                      : "Conversation with " + employee!.name}
                  </h2>
                  <p>
                    {!canWork
                      ? "No messages have been saved here yet. An approver or owner can begin this conversation."
                      : snapshot.capabilities.conversationalReplies
                        ? company
                          ? "Save a company note, or select an employee to ask a question. Review the context before authorizing one reply."
                          : `Say hello or ask ${employee?.name ?? "them"} anything. They answer here, and nothing happens outside this chat without your go-ahead.`
                        : company
                          ? "Save a company note below. AI replies are unavailable."
                          : "Save a note or brief below to prepare for later. AI replies are unavailable; saving sends no model request."}
                  </p>
                </div>
              )}
              {/* What came before the first message comes first: a plan and its milestones, earlier work, a card. */}
              {plans.filter((p) => Number.isNaN(placedAt(p.afterSequence))).map(planCard)}
              {orphaned.map(job)}
              {suggestions.filter((p) => Number.isNaN(placedAt(p.afterSequence))).map(statsCard)}
              {asks.filter((a) => Number.isNaN(placedAt(a.afterSequence))).map(askCard)}
              {messages.map((message) => {
                const fields = message.author === "owner" ? undefined : replyFields(message.body);
                return (
                  <Fragment key={message.id}>
                    {message.id === ownTail && closing}
                    <article
                      className={"fe-msg " + (message.author === "owner" ? "user" : "assistant")}
                      data-message-id={message.id}
                    >
                      {message.author !== "owner" && target && (
                        <EmployeeAvatar name={target.name} roleId={target.roleId} className="co-msg-avatar" />
                      )}
                      <div className="fe-msg-body">
                        {/* Your messages are the right-hand bubbles; a reply names its employee and that it is AI. */}
                        <div className={"fe-msg-meta" + (message.author === "owner" ? " co-hidden-label" : "")}>
                          <strong>{message.author === "owner" ? "You" : target?.name}</strong>
                          {message.author !== "owner" && <span className="co-ai-tag">AI reply</span>}
                        </div>
                        {/* A question asked from a Stats chart names the chart above the words (docs/adr/0203). */}
                        {message.attachments
                          ?.filter((file) => file.kind === "stats-chart")
                          .map((file, index) => (
                            <details className="co-chart-reference" key={"chart" + index}>
                              <summary>About the chart “{file.name}”</summary>
                              <p style={{ whiteSpace: "pre-wrap" }}>{file.text}</p>
                              {onOpenStats && (
                                <button type="button" className="co-link" onClick={onOpenStats}>
                                  Open Stats
                                </button>
                              )}
                            </details>
                          ))}
                        <div className="fe-msg-content">
                          {/* A long request the app wrote from a goal opens with its first lines; the exact text stays
                            one click away (dogfood, 2026-10-30). */}
                          {message.author === "owner" && message.body.length > 400 ? (
                            <>
                              <p className="co-request-preview">
                                {message.body.split(/\r?\n/).slice(0, 2).join(" ").slice(0, 300)}…
                              </p>
                              <details className="co-request-full">
                                <summary>Show the full request</summary>
                                <p style={{ whiteSpace: "pre-wrap" }}>{message.body}</p>
                              </details>
                            </>
                          ) : message.author === "owner" ? (
                            <p>{message.body}</p>
                          ) : fields ? (
                            <dl className="co-reply-fields">
                              {fields.map(([name, value]) => (
                                <div key={name}>
                                  <dt>{humanize(name)}</dt>
                                  <dd>{value}</dd>
                                </div>
                              ))}
                            </dl>
                          ) : (
                            // Replies are written in Markdown; show the formatting, not its asterisks (dogfood).
                            <Fold long={isLong(message.body)} initiallyOpen={message.id === latestReply}>
                              <DraftMarkdown>{readableReply(message.body)}</DraftMarkdown>
                            </Fold>
                          )}
                        </div>
                        {message.attachments
                          ?.filter((file) => file.kind !== "stats-chart")
                          .map((file, index) => (
                            <details className="co-message-attachment" key={index}>
                              <summary>
                                <Paperclip size={13} aria-hidden="true" /> {file.name} · {attachmentKind(file.kind)}
                              </summary>
                              <p style={{ whiteSpace: "pre-wrap" }}>{file.text}</p>
                            </details>
                          ))}
                      </div>
                    </article>
                    {tasks.filter((t) => anchorOf(t) === message.sequence).map(job)}
                    {plans.filter((p) => placedAt(p.afterSequence) === message.sequence).map(planCard)}
                    {suggestions.filter((p) => placedAt(p.afterSequence) === message.sequence).map(statsCard)}
                    {asks.filter((a) => placedAt(a.afterSequence) === message.sequence).map(askCard)}
                  </Fragment>
                );
              })}
              {!ownTail && closing}
            </>
          )}
        </div>
      </div>
      {canWork && !company && employee && (
        <EmployeeActions
          key={employee.id + ":" + thread}
          role={role}
          employeeName={employee.name}
          employeeId={employee.id}
          threadId={thread}
          disabled={busy || employee.state !== "active"}
          refresh={refresh}
        />
      )}
      {canWork ? (
        <div className="fe-composer-wrap co-conversation-composer">
          {localError && <p role="alert">{localError}</p>}
          {notice && (
            <p role="status" className="co-send-status">
              {notice}
            </p>
          )}
          {revision && "clear" in revision && (
            <div className="co-revision-target" role="status" aria-label="Revision target">
              <p>
                Send asks for a revision of <b>{workTitle(snapshot, revision.clear.task)}</b>
                {workContext(snapshot, revision.clear.task.id) && (
                  <> ({workContext(snapshot, revision.clear.task.id)})</>
                )}
                , draft {revision.clear.artifact.version}. The original stays in your history.{" "}
                <button
                  className="co-link"
                  type="button"
                  onClick={() => update({ asMessage: true, reviseTaskId: undefined, pinned: undefined })}
                >
                  Send as a message instead
                </button>
              </p>
            </div>
          )}
          {revision && "choices" in revision && (
            <div className="co-revision-target" role="group" aria-label="Choose a proposal to revise">
              <p>More than one proposal could take this change. Which one should I revise?</p>
              <div className="co-revision-choices">
                {revision.choices.map((choice) => (
                  <button key={choice.task.id} type="button" disabled={busy} onClick={() => void revise(choice)}>
                    <span>{workTitle(snapshot, choice.task)}</span>
                    <small>
                      {workContext(snapshot, choice.task.id) || "Saved request"} · draft {choice.artifact.version}
                    </small>
                  </button>
                ))}
              </div>
              <button
                className="co-link"
                type="button"
                onClick={() => update({ asMessage: true, reviseTaskId: undefined, pinned: undefined })}
              >
                Send as a message instead
              </button>
            </div>
          )}
          {draft.asMessage && taskDrafts.length > 0 && looksLikeRevision(draft.body) && (
            <p className="co-revision-target">
              Sending as a message.{" "}
              <button className="co-link" type="button" onClick={() => update({ asMessage: undefined })}>
                Revise a proposal instead
              </button>
            </p>
          )}
          {
            <form
              className="co-composer-form"
              onInvalidCapture={(event) => {
                const options = (event.target as HTMLElement).closest(
                  ".co-composer-options",
                ) as HTMLDetailsElement | null;
                if (options) options.open = true;
              }}
              onSubmit={(e) => {
                e.preventDefault();
                void send();
              }}
            >
              {structured ? (
                <details open className="co-brief-composer">
                  <summary>{structured.label}</summary>
                  <structured.Editor value={draft.brief} onChange={(brief) => update({ brief })} />
                </details>
              ) : null}
              {attached.length > 0 && (
                <div className="co-attachments" aria-label="Attached text">
                  <small>Only this text goes with your message. Check recognition and remove anything private.</small>
                  {attached.map((file, index) => (
                    <details key={index} open className="co-attachment">
                      <summary>
                        {file.name} ·{" "}
                        {file.kind === "image-ocr"
                          ? "screenshot text"
                          : file.kind === "stats-chart"
                            ? "chart numbers"
                            : "document text"}
                      </summary>
                      <label>
                        {file.kind === "image-ocr"
                          ? "Recognized text (editable)"
                          : file.kind === "stats-chart"
                            ? "Chart numbers (editable)"
                            : "Extracted text (editable)"}
                        <textarea
                          rows={4}
                          value={file.text}
                          onChange={(e) =>
                            update({
                              attachments: attached.map((item, i) =>
                                i === index ? { ...item, text: e.target.value } : item,
                              ),
                            })
                          }
                        />
                      </label>
                      <button
                        type="button"
                        aria-label={"Remove " + file.name}
                        onClick={() => update({ attachments: attached.filter((_, i) => i !== index) })}
                      >
                        <X size={14} /> Remove
                      </button>
                    </details>
                  ))}
                  <small>
                    {attachmentBytes(attached).toLocaleString()} / 6,000 bytes · Images and formatting are not sent;
                    only the text you see here.
                  </small>
                </div>
              )}
              {!company && draft.skill === "chat" && (
                <input
                  ref={filePicker}
                  type="file"
                  hidden
                  aria-label="Choose attachment"
                  accept={attachmentAccept}
                  onChange={(e) => {
                    void attach(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
              )}
              {/* One box, as in other chat apps: the message, then a + that holds attaching, tools and reply options,
                and the send button (owner feedback, 2026-10-31). */}
              <div className="fe-composer">
                {!structured && (
                  <textarea
                    ref={input}
                    aria-label={company ? "Company message" : "Message to " + (employee?.name || "employee")}
                    rows={2}
                    maxLength={4000}
                    required
                    value={draft.body}
                    disabled={busy || (!company && (!privateReady || employee?.state !== "active"))}
                    onChange={(e) => update({ body: e.target.value })}
                    onPaste={(e) => {
                      const file = Array.from(e.clipboardData.files).find((file) => file.type.startsWith("image/"));
                      if (file && !company && draft.skill === "chat") {
                        e.preventDefault();
                        void attach(file);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        void send();
                      }
                    }}
                    placeholder={
                      company
                        ? "Message your company…"
                        : "Message " +
                          (employee?.name || "this employee") +
                          (!reply && !snapshot.capabilities.measuredOneJob && draft.skill === "chat"
                            ? " · replies are off, so this is saved for later"
                            : "…")
                    }
                  />
                )}
                <div className="co-composer-bar">
                  <details className="co-composer-options" ref={options}>
                    <summary aria-label="Attach, tools and options" title="Attach, tools and options">
                      <Plus size={18} aria-hidden="true" />
                    </summary>
                    <div className="co-composer-menu">
                      {!company && draft.skill === "chat" && (
                        <button
                          type="button"
                          className="co-composer-item"
                          disabled={busy || readingFile || !privateReady || attached.length >= 3}
                          onClick={() => {
                            closeOptions();
                            filePicker.current?.click();
                          }}
                        >
                          <Paperclip size={16} aria-hidden="true" />
                          <span>
                            Attach a file
                            <small>
                              A screenshot, PDF, Word, text or Markdown file. You can also paste a screenshot.
                            </small>
                          </span>
                        </button>
                      )}
                      {hasTools && (
                        <button type="button" className="co-composer-item" onClick={openTools}>
                          <Zap size={16} aria-hidden="true" />
                          <span>
                            Tools
                            <small>
                              Read-only lookups {employee?.name} can run, with results back for your review.
                            </small>
                          </span>
                        </button>
                      )}
                      <div className="co-composer-tools">
                        {company ? (
                          <label>
                            Reply as
                            <select value={draft.recipient} onChange={(e) => update({ recipient: e.target.value })}>
                              <option value="">Save owner note only</option>
                              {d.employees
                                .filter((e) => e.state === "active")
                                .map((e) => (
                                  <option key={e.id} value={e.id}>
                                    {e.name} · company context
                                  </option>
                                ))}
                            </select>
                          </label>
                        ) : (
                          <label>
                            Work type
                            <select
                              value={draft.skill}
                              disabled={!privateReady || busy}
                              onChange={(e) => update({ skill: e.target.value })}
                            >
                              {role?.skills
                                .filter((s) => s !== "meeting-turn" && s !== "meeting-chair")
                                .map((s) => (
                                  <option key={s} value={s}>
                                    {workName(role, s)}
                                  </option>
                                ))}
                            </select>
                          </label>
                        )}
                        {eligible && (
                          <label>
                            Message action
                            <select
                              value={draft.delivery ?? "send"}
                              onChange={(e) => update({ delivery: e.target.value })}
                            >
                              <option value="send">Send and get a reply</option>
                              <option value="reply">Prepare one reply for review first</option>
                              <option value="save">Save message only</option>
                            </select>
                          </label>
                        )}
                        {reply && (
                          <ModelChoice
                            options={snapshot.capabilities.modelChoices}
                            value={draft.modelRoute ?? ""}
                            onChange={(modelRoute) => update({ modelRoute, allowance: undefined })}
                          />
                        )}
                        {reply && (
                          <SpendLimit
                            cents={cents}
                            value={allowanceValue}
                            onChange={(allowance) => update({ allowance })}
                          />
                        )}
                        {!company && (
                          <details className="co-evidence">
                            <summary>Evidence ({draft.evidence.length})</summary>
                            {!d.artifacts.some((a) => a.state === "approved") && (
                              <p className="co-muted">
                                No approved results yet. Approve a result to include it as evidence here.
                              </p>
                            )}
                            {d.artifacts
                              .filter((a) => a.state === "approved")
                              .map((a) => (
                                <label className="co-check" key={a.id}>
                                  <input
                                    type="checkbox"
                                    checked={draft.evidence.includes(a.id)}
                                    onChange={(e) =>
                                      update({
                                        evidence: e.target.checked
                                          ? [...draft.evidence, a.id]
                                          : draft.evidence.filter((id) => id !== a.id),
                                      })
                                    }
                                  />
                                  {d.employees.find((e) => e.id === a.employeeId)?.name}: {a.body.slice(0, 80)}
                                </label>
                              ))}
                          </details>
                        )}
                      </div>
                      <p className="co-composer-disclosure">
                        {sendNow
                          ? "Send is your one sign-off: it authorizes one text reply within the spend limit. Nothing is posted, sent elsewhere or bought."
                          : reply
                            ? "Prepare reply makes no model call. You review the reply before anything is sent or spent."
                            : "Saves your message without an AI reply."}
                      </p>
                    </div>
                  </details>
                  {taskDrafts.length > 0 && !structured && (
                    <label
                      className="co-composer-target co-task-context"
                      title={
                        attached.length
                          ? "A message with attachments is sent as a message, not a revision."
                          : "Which task this message is about"
                      }
                    >
                      <span className="co-hidden-label">Task context</span>
                      {/* It shows a task only when the message will revise it: a pinned choice, never a guess.
                          Attachments always send as a message, so the choice is off while there are any. */}
                      <select
                        disabled={attached.length > 0}
                        value={
                          attached.length
                            ? "message"
                            : draft.pinned && aimed
                              ? aimed.task.id
                              : draft.asMessage
                                ? "message"
                                : ""
                        }
                        onChange={(event) => {
                          const value = event.target.value;
                          update(
                            value === ""
                              ? { asMessage: undefined, reviseTaskId: undefined, pinned: undefined }
                              : value === "message"
                                ? { asMessage: true, reviseTaskId: undefined, pinned: undefined }
                                : { asMessage: undefined, reviseTaskId: value, pinned: true },
                          );
                        }}
                      >
                        <option value="">Context: automatic</option>
                        <option value="message">Context: a new message</option>
                        {taskDrafts.map(({ task, artifact }) => (
                          <option key={task.id} value={task.id}>
                            {"Revise: " + (shortId(task) ? shortId(task) + " · " : "") + workTitle(snapshot, task)} ·
                            draft {artifact.version}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {/* What the message will do is never hidden: a setting changed from the plain default shows here. */}
                  {readingFile && <span className="co-composer-chip">Reading the file…</span>}
                  {(draft.skill !== "chat" || draft.delivery === "save" || draft.delivery === "reply") && (
                    <button type="button" className="co-composer-chip" onClick={openOptions}>
                      {draft.skill !== "chat"
                        ? workName(role, draft.skill)
                        : draft.delivery === "save"
                          ? "Save only"
                          : "Review first"}
                    </button>
                  )}
                  {sendNow && !customerView() && (
                    <span className="co-composer-chip co-composer-limit" title="The most this reply can cost">
                      {spendText(cents, Number(allowanceValue))}
                    </span>
                  )}
                  <span className="co-composer-spacer" />
                  <button
                    className="fe-send"
                    type="submit"
                    aria-label={
                      revision
                        ? "Ask for a revision"
                        : sendNow
                          ? "Send and authorize one reply"
                          : reply
                            ? "Prepare reply for review"
                            : company
                              ? "Save company note"
                              : draft.skill === "chat"
                                ? "Save message"
                                : "Assign work"
                    }
                    title={
                      revision
                        ? "Send: saves a revision request. Nothing runs until you start it."
                        : sendNow
                          ? "Send: authorizes one reply within the spend limit"
                          : reply
                            ? "Prepare reply for review without a model call"
                            : company
                              ? "Save company note"
                              : draft.skill === "chat"
                                ? "Save message only"
                                : "Assign work"
                    }
                    disabled={
                      busy ||
                      readingFile ||
                      (!company && (!privateReady || employee?.state !== "active")) ||
                      (!structured && !draft.body.trim()) ||
                      (!!revision && "choices" in revision) ||
                      (!!aimed && !draft.asMessage && !revisionWords(draft.body))
                    }
                  >
                    <ArrowUp size={17} aria-hidden="true" />
                    <span>
                      {revision || sendNow
                        ? "Send"
                        : reply
                          ? "Prepare reply"
                          : company
                            ? "Save company note"
                            : draft.skill === "chat"
                              ? "Save message"
                              : "Assign work"}
                    </span>
                  </button>
                </div>
              </div>
            </form>
          }
          {reply && !allowanceValue && (
            <p className="fe-composer-hint">
              Set a spend limit for this reply under +. You review it before anything is sent.
            </p>
          )}
        </div>
      ) : (
        <p className="co-muted" role="status">
          You have read-only access. An approver or owner can send messages, assign work and review results.
        </p>
      )}
    </section>
  );
}

function ReplyTurn({
  task,
  snapshot,
  busy,
  run,
  refresh,
}: {
  task: Work;
  snapshot: Snapshot;
  busy: boolean;
  run: Props["run"];
  refresh: Props["refresh"];
}) {
  const { canWork } = useMemberAccess();
  const entry = snapshot.data.measured?.find((a) => a.taskId === task.id),
    thread = snapshot.data.threads.find((t) => t.id === task.threadId),
    employee = snapshot.data.employees.find((e) => e.id === task.employeeId);
  const now = useNow(5_000);
  const active = entry && ["proposed", "dispatched"].includes(entry.job.state),
    // While the reply is on its way the employee is typing; a long one says so (docs/adr/0185).
    writing = entry?.job.state === "dispatched",
    started = snapshot.data.taskTimes?.[task.id]?.started,
    slow = writing && !!started && now - Date.parse(started) > 30_000,
    contents = (
      <MeasuredJob
        conversational
        task={task}
        entry={entry}
        available={!!snapshot.capabilities.conversationalReplies}
        cents={snapshot.capabilities.allowanceUnit === "usd-cents"}
        modelChoices={snapshot.capabilities.modelChoices}
        busy={busy}
        prepare={run}
        refresh={refresh}
      />
    );
  return (
    <>
      {writing && employee && (
        <EmployeeSays name={employee.name} roleId={employee.roleId} label={employee.name + " is replying"}>
          <Working>
            {slow ? "Still writing. Longer replies take a little while." : "Reading your message and writing back…"}
          </Working>
        </EmployeeSays>
      )}
      {/* A finished turn is one quiet line; a turn that waits on you is a card (UX round 7). */}
      <article
        className={"co-reply-turn" + (active && !writing ? "" : " finished")}
        data-reply-task={task.id}
        tabIndex={-1}
      >
        {active && !writing && (
          <small>
            Reply from {employee?.name} · {thread?.scope === "company" ? "company" : "private"} conversation
          </small>
        )}
        {active && !writing ? (
          contents
        ) : (
          <details>
            <summary>
              {/* One quiet line under the reply; what it used or cost is inside (owner, 2026-12-04). */}
              {writing || task.state === "completed"
                ? customerView()
                  ? "What this reply used"
                  : "Reply details · cost"
                : taskState(task.state) + " · details"}
            </summary>
            {contents}
          </details>
        )}
        {writing && (
          <p className="co-hidden-label" role="status">
            Reply pending. Nothing is shown until the whole reply and its usage are confirmed.
          </p>
        )}
        {canWork && ["queued", "blocked", "running", "unknown", "failed"].includes(task.state) && (
          <button
            disabled={busy}
            onClick={() => void run("task.cancel", { id: task.id, expectedVersion: task.version })}
          >
            {entry?.job.state === "dispatched" ? "Stop reply" : "Cancel reply"}
          </button>
        )}
        {entry?.error && <p role="alert">{stoppedReply(entry.error)}</p>}
      </article>
    </>
  );
}

function PrivateContext({
  employee,
  soul,
  detail,
  busy,
  run,
  snapshot,
}: {
  snapshot: Snapshot;
  employee: Employee;
  soul?: string | null;
  detail: ThreadDetail;
  busy: boolean;
  run: Props["run"];
}) {
  const { canManage, canWork } = useMemberAccess();
  const [notes, setNotes] = useState(detail.notes.body),
    [version, setVersion] = useState(detail.notes.version),
    [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (!dirty) {
      setNotes(detail.notes.body);
      setVersion(detail.notes.version);
    }
  }, [detail.notes.body, detail.notes.version, dirty]);
  return (
    <details className="co-private-context">
      <summary title="Context & settings">
        <SlidersHorizontal size={14} aria-hidden="true" />
        <span className="co-toolbar-text">Context & settings</span>
      </summary>
      <Personality employee={employee} soul={soul} busy={busy} canManage={canManage} run={run} />
      <AboutYou snapshot={snapshot} employeeName={employee.name} run={run} />
      <p>
        Replies use this conversation, your attached text, approved facts and selected evidence. Attachments stay
        reference material in this conversation. They do not become shared company knowledge.
      </p>
      {canWork ? (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const saved = await run("notes.save", { employeeId: employee.id, body: notes, expectedVersion: version });
            if (saved) setDirty(false);
          }}
        >
          <label>
            Private notes
            <textarea
              value={notes}
              disabled={busy || employee.state === "retired"}
              onChange={(e) => {
                setDirty(true);
                setNotes(e.target.value);
              }}
            />
          </label>
          <button disabled={busy || !dirty || employee.state === "retired"} type="submit">
            Save private notes
          </button>
        </form>
      ) : (
        <>
          <h4>Private notes</h4>
          <p>{detail.notes.body || "No private notes saved."}</p>
        </>
      )}
      <small>
        {employeeState(employee.state)} · {humanize(employee.roleId)}. Unsaved note edits stay only in this open view.
      </small>
      {canManage && employee.state !== "retired" && (
        <form
          key={employee.id + ":" + employee.version}
          onSubmit={async (e) => {
            e.preventDefault();
            const values = new FormData(e.currentTarget);
            await run("employee.update", {
              id: employee.id,
              expectedVersion: employee.version,
              name: String(values.get("name")),
              responsibility: String(values.get("responsibility")),
            });
          }}
        >
          <label>
            Name
            <input name="name" required defaultValue={employee.name} />
          </label>
          <label>
            Responsibility
            <textarea name="responsibility" required defaultValue={employee.responsibility} />
          </label>
          <button disabled={busy} type="submit">
            Update employee
          </button>
        </form>
      )}
      <div className="co-actions">
        {canManage && employee.state !== "retired" && (
          <>
            <button
              disabled={busy}
              onClick={() =>
                void run("employee.lifecycle", {
                  id: employee.id,
                  expectedVersion: employee.version,
                  decision: employee.state === "paused" ? "resume" : "pause",
                })
              }
            >
              {employee.state === "paused" ? "Resume" : "Pause"}
            </button>
            <button
              disabled={busy}
              onClick={() =>
                void run("employee.lifecycle", {
                  id: employee.id,
                  expectedVersion: employee.version,
                  decision: "retire",
                })
              }
            >
              Retire employee
            </button>
          </>
        )}
      </div>
    </details>
  );
}

// A conversation's name as the owner reads it. Recurring work keeps its own conversation; "Recurring: Morning
// round" read as a heading nobody understood (owner, 2026-12-04), so the kind follows the name.
export function threadLabel(title: string) {
  const recurring = /^recurring:\s*/i;
  return recurring.test(title) ? title.replace(recurring, "") + " (recurring)" : title;
}

// The conversation's ⋯ menu. It closes when an item is chosen or on a click elsewhere.
export function ConversationMenu({ children }: { children: ReactNode }) {
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (event: MouseEvent) => {
      if (menu.current?.open && !menu.current.contains(event.target as Node)) menu.current.open = false;
    };
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, []);
  return (
    <details className="co-conversation-menu" ref={menu}>
      <summary aria-label="Conversation options" title="Conversation options">
        <MoreHorizontal size={16} aria-hidden="true" />
      </summary>
      <div
        className="co-conversation-menu-list"
        onClick={(event) => {
          if ((event.target as HTMLElement).closest("button") && menu.current) menu.current.open = false;
        }}
      >
        {children}
      </div>
    </details>
  );
}

// Opens one of the conversation's panels (context and settings, how replies work) and brings it into view.
export function openPanel(root: HTMLElement | null, selector: string) {
  const panel = root?.querySelector<HTMLDetailsElement>(selector);
  if (!panel) return;
  panel.open = true;
  requestAnimationFrame(() => panel.scrollIntoView({ block: "nearest" }));
}
