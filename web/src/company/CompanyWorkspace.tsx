import { FreeAllowance } from "./allowance";
import { EmployeeAvatar } from "./EmployeeAvatar";
import { setCustomerView } from "./audience";
import { lazy, Suspense, useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import {
  api,
  ApiError,
  applyTheme,
  company,
  memberStorage,
  preference,
  savePreference,
  type ThemeChoice,
} from "../lib/api";
import { ShortcutHelp, useShortcuts } from "./Shortcuts";
import { WorkspaceTools, type ToolPlace } from "./WorkspaceTools";
import { AccountMenu } from "./AccountMenu";
import { Modal } from "./Modal";
import { BrandMark } from "../components/BrandMark";
import { hireable, homeActions, homeCards, onboardingFlow, panels, type HomeCardProps } from "../roles/company";
import { MemberAccess, useMemberAccess } from "./MemberAccess";
import { command, type Snapshot, type Employee, type ThreadDetail, type Event, type TaskSpec, type Work } from "./api";
import { Cockpit, useNeeds, workGroups, workState, type Need } from "./Cockpit";
import { optionalDraftReview } from "./readyDrafts";
import { readWorkPanel, WorkBoard, WorkWindow, type WorkPanel } from "./Work";
import { EmployeeMenu, type EmployeeDestination } from "./EmployeeMenu";
import { EmployeeRoleSettings } from "./EmployeeRoleSettings";
import { WorkspaceDashboard } from "./WorkspaceDashboard";
import { useWorkspacePreference } from "./workspacePreferences";
import { readWorkFilter, type WorkFilter, type WorkPriority } from "./workPriority";
import { CompanyConversation, type ConversationDraft } from "./CompanyConversation";
import {
  MessageSquareText,
  ChevronDown,
  PanelLeftClose,
  PanelLeftOpen,
  LibraryBig,
  Users,
  Building2,
  ClipboardList,
  MessagesSquare,
  PanelRightOpen,
  Settings,
  UserPlus,
  LayoutDashboard,
  LogOut,
  Search,
} from "lucide-react";
import { Home, isWorking, teamStatus } from "./Home";
import { LiveStrip } from "./LiveStrip";
import { Desk, deskReady, deskThread } from "./Desk";
import { StreamDesk } from "./StreamDesk";
import { employeeLabel } from "./voice";
import { goalStartUnfinished, startedWork } from "./GoalStart";
import { BusinessBrief } from "./BusinessBrief";
import { Documents } from "./Documents";
import { Memory } from "./Memory";
import { Schedules } from "./Schedules";
import { Inbox, InboxButton } from "./Inbox";
import { HireOnboarding } from "./HireOnboarding";
import { Integrations } from "./Integrations";
import { Today } from "./Today";
import { Budgets } from "./Budgets";
import { Usage } from "./Usage";
const Billing = lazy(() => import("./Billing").then((module) => ({ default: module.Billing })));
import { Progress } from "./Progress";
import { Members } from "./Members";
import { JoinedCompanyNotice } from "./FreeCompanyActions";
import { Companies } from "./Companies";
import { ContextEditor } from "./ContextEditor";
import { Audit } from "./Audit";
import "@fontsource-variable/inter/wght.css";
import "./company.css";
import "./refresh.css";
import "./studio.css";
import "./employeeWorkspace.css";
import "./desk.css";
import "./stream.css";
import { employeeState, humanize, roleName, taskState } from "./labels";
// A conversation's mode (Chat or Work) and its open work are part of the address (docs/adr/0040-the-muse-layout.md).
const hubSections = [
  ["inbox", "Inbox"],
  ["business", "Business brief"],
  ["documents", "Documents"],
  ["memory", "Memory"],
  ["schedules", "Recurring work"],
  ["today", "Today"],
  ["departments", "Departments"],
  ["budgets", "Budgets"],
  ["usage", "Usage"],
  ["billing", "Billing"],
  ["progress", "Progress"],
  ["members", "Members"],
  ["integrations", "Integrations"],
  ["audit", "Audit log"],
  ["companies", "Companies"],
] as const;
type HubSection = (typeof hubSections)[number][0];
const knowledgeSections: HubSection[] = ["business", "documents", "memory"];
// A free sign-up company has no shared connections, and no AI spend to read (docs/adr/0187).
const customerHidden: string[] = ["integrations", "billing", "budgets", "usage"];
const settingsSections: HubSection[] = [
  "integrations",
  "members",
  "billing",
  "budgets",
  "usage",
  "audit",
  "progress",
  "companies",
  "departments",
  "today",
];
const basicSettings: HubSection[] = ["integrations", "members", "billing"];
type ConversationRoute = {
  tab: string;
  selected: string;
  thread: string;
  mode?: "chat" | "work";
  work?: string;
  workPanel?: WorkPanel;
  filter?: WorkFilter;
  employeePanel?: "dashboard" | "settings";
  section?: HubSection;
  noticeTarget?: string;
  knowledgeId?: string;
  memoryId?: string;
  memoryWorkId?: string;
  memoryMeetingId?: string;
  repeatWorkId?: string;
  planId?: string;
  meetingId?: string;
};
function readRoute(): ConversationRoute {
  const query = new URLSearchParams(location.search),
    view = query.get("view") || "home",
    section = query.get("section"),
    panel = query.get("panel");
  return {
    tab: ["home", "company", "employee", "departments", "employees", "plans", "meetings", "dashboard"].includes(view)
      ? view
      : "home",
    selected: query.get("employee") || "",
    thread: query.get("thread") || "",
    mode: query.get("mode") === "work" ? "work" : "chat",
    work: query.get("work") || "",
    workPanel: readWorkPanel(query.get("workPanel")),
    filter: readWorkFilter(query.get("filter")),
    employeePanel: panel === "dashboard" || panel === "settings" ? panel : undefined,
    section: hubSections.find(([key]) => key === section)?.[0] ?? "business",
    noticeTarget: query.get("schedule") || undefined,
    knowledgeId: query.get("knowledge") || undefined,
    memoryId: query.get("memory") || undefined,
    memoryWorkId: query.get("memoryWork") || undefined,
    memoryMeetingId: query.get("memoryMeeting") || undefined,
    repeatWorkId: query.get("repeatWork") || undefined,
    planId: query.get("plan") || undefined,
    meetingId: query.get("meeting") || undefined,
  };
}
function useWide(query: string) {
  const [wide, setWide] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const media = matchMedia(query),
      change = () => setWide(media.matches);
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, [query]);
  return wide;
}
function Submit({ children = "Save", busy = false }: { children?: string; busy?: boolean }) {
  return (
    <button className="co-primary" disabled={busy} type="submit">
      {children}
    </button>
  );
}
export function CompanyWorkspace({
  memberRole,
  onSignOut,
  canSignup,
  accountName,
}: { memberRole?: string; onSignOut?: () => void; canSignup?: boolean; accountName?: string } = {}) {
  return (
    <MemberAccess role={memberRole}>
      <CompanyWorkspaceContent
        memberRole={memberRole}
        onSignOut={onSignOut}
        canSignup={canSignup}
        accountName={accountName}
      />
    </MemberAccess>
  );
}

function CompanyWorkspaceContent({
  memberRole,
  onSignOut,
  canSignup,
  accountName,
}: {
  memberRole?: string;
  onSignOut?: () => void;
  canSignup?: boolean;
  accountName?: string;
}) {
  const { canManage, canWork } = useMemberAccess();
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null),
    [events, setEvents] = useState<Event[]>([]),
    [error, setError] = useState(""),
    [loadError, setLoadError] = useState(""),
    [threadError, setThreadError] = useState(""),
    [busy, setBusy] = useState(false);
  const [route, setRoute] = useState<ConversationRoute>(readRoute),
    [detail, setDetail] = useState<ThreadDetail | null>(null),
    [showConversations, setShowConversations] = useState(false);
  const { tab, selected, thread, section = "today" } = route;
  const draftKey = `hirezero-conversation-drafts-v1:${company() || "local-company"}`;
  const [drafts, setDrafts] = useState(() => {
    try {
      return new Map<string, ConversationDraft>(JSON.parse(memberStorage.getItem(draftKey) ?? "[]"));
    } catch {
      return new Map<string, ConversationDraft>();
    }
  });
  useEffect(() => {
    try {
      const recent = [...drafts].filter(
        ([, draft]) => draft.body || draft.attachments?.length || Object.values(draft.brief ?? {}).some(Boolean),
      );
      if (recent.length) memberStorage.setItem(draftKey, JSON.stringify(recent.slice(-30)));
      else memberStorage.removeItem(draftKey);
    } catch {
      // Drafts still survive navigation in this session if browser storage is unavailable.
    }
  }, [drafts, draftKey]);
  const [lastEmployeeRoutes, setLastEmployeeRoutes] = useWorkspacePreference<Record<string, ConversationRoute>>(
    "employee-conversations",
    {},
  );
  const [menuFolded, setMenuFolded] = useWorkspacePreference<Record<string, boolean>>("employee-menu-folded", {});
  const [compactTeam, setCompactTeam] = useWorkspacePreference("team-compact", false);
  const [customizeMenu, setCustomizeMenu] = useState("");
  const [priority, setPriority] = useWorkspacePreference<WorkPriority>("work-priority", {});
  function updateDraft(scope: string, update: (current: ConversationDraft | undefined) => ConversationDraft) {
    setDrafts((previous) => {
      const next = new Map(previous);
      next.delete(scope);
      next.set(scope, update(previous.get(scope)));
      return next;
    });
  }
  const routeRef = useRef(route),
    threadRequest = useRef(0),
    snapshotRequest = useRef(0);
  routeRef.current = route;
  function navigate(next: ConversationRoute) {
    const previous = routeRef.current;
    routeRef.current = next;
    current.current = { selected: next.selected, thread: next.thread };
    // Changing only the mode or the open work keeps the conversation that is already loaded.
    if (previous.tab !== next.tab || previous.selected !== next.selected || previous.thread !== next.thread) {
      threadRequest.current++;
      setDetail(null);
    }
    setRoute(next);
    setShowConversations(false);
    const query = new URLSearchParams();
    if (company()) query.set("company", company());
    query.set("view", next.tab);
    if (next.tab === "employee") {
      query.set("employee", next.selected);
      if (next.thread) query.set("thread", next.thread);
      if (next.employeePanel) query.set("panel", next.employeePanel);
    }
    if (next.tab === "company" || next.tab === "employee") {
      if (next.mode === "work") query.set("mode", "work");
      if (next.work) query.set("work", next.work);
      if (next.work && next.workPanel && next.workPanel !== "proposal") query.set("workPanel", next.workPanel);
      if (next.filter) query.set("filter", next.filter);
    }
    if (next.tab === "departments") query.set("section", next.section ?? "today");
    if (next.tab === "departments" && next.section === "departments" && next.knowledgeId)
      query.set("knowledge", next.knowledgeId);
    if (next.tab === "departments" && next.section === "schedules" && next.noticeTarget)
      query.set("schedule", next.noticeTarget);
    if (next.tab === "departments" && next.section === "schedules" && next.repeatWorkId)
      query.set("repeatWork", next.repeatWorkId);
    if (next.tab === "departments" && next.section === "memory" && next.memoryId) query.set("memory", next.memoryId);
    if (next.tab === "departments" && next.section === "memory" && next.memoryWorkId)
      query.set("memoryWork", next.memoryWorkId);
    if (next.tab === "departments" && next.section === "memory" && next.memoryMeetingId)
      query.set("memoryMeeting", next.memoryMeetingId);
    if (next.tab === "plans" && next.planId) query.set("plan", next.planId);
    if (next.tab === "meetings" && next.meetingId) query.set("meeting", next.meetingId);
    history.pushState(null, "", "?" + query);
  }
  function setTab(tab: string) {
    navigate({ tab, selected: "", thread: "" });
  }
  // One address, one visible section: Back should retrace our steps, not rearrange the furniture.
  function openHub(section: HubSection) {
    if (snapshot?.capabilities.signupCompany && customerHidden.includes(section)) section = "members";
    navigate({
      ...routeRef.current,
      tab: "departments",
      section,
      work: "",
      noticeTarget: undefined,
      knowledgeId: undefined,
      memoryId: undefined,
      memoryWorkId: undefined,
      memoryMeetingId: undefined,
      repeatWorkId: undefined,
      planId: undefined,
      meetingId: undefined,
    });
  }
  function openConversation(employeeId: string, threadId: string, mode = routeRef.current.mode) {
    navigate({ tab: "employee", selected: employeeId, thread: threadId, mode, work: "" });
  }
  const rememberResult =
    !memberRole || memberRole === "owner"
      ? (artifactId: string) =>
          navigate({
            ...routeRef.current,
            tab: "departments",
            section: "memory",
            work: "",
            memoryId: undefined,
            memoryWorkId: artifactId,
            memoryMeetingId: undefined,
          })
      : undefined;
  const repeatWork =
    !memberRole || memberRole === "owner"
      ? (taskId: string) =>
          navigate({
            ...routeRef.current,
            tab: "departments",
            section: "schedules",
            work: "",
            noticeTarget: undefined,
            repeatWorkId: taskId,
          })
      : undefined;
  function setMode(mode: "chat" | "work") {
    navigate({ ...routeRef.current, mode, filter: undefined, ...(mode === "chat" && !splitWide ? { work: "" } : {}) });
  }
  function closeWork() {
    navigate({ ...routeRef.current, work: "", workPanel: undefined });
  }
  // The cockpit: docked on wide screens, resizable and hideable, otherwise a sheet (docs/adr/0040-the-muse-layout.md).
  // Docked from laptop widths up: what the team is doing should never hide behind a button (2026-11-06).
  const roomy = useWide("(min-width: 1024px)"),
    // Chat and work side by side only when both get a readable column beside the cockpit (UX round 10).
    splitWide = useWide("(min-width: 1600px)"),
    compactHub = useWide("(max-width: 640px)");
  const visibleMode =
    !splitWide && snapshot?.data.tasks.some((task) => task.id === route.work && task.kind !== "conversation")
      ? "work"
      : (route.mode ?? "chat");
  const hubNavigation = useRef<HTMLElement>(null);
  const knowledgeNavigation = useRef<HTMLElement>(null);
  const advancedNavigation = useRef<HTMLElement>(null);
  const loaded = !!snapshot;
  useEffect(() => {
    if (compactHub && tab === "departments")
      for (const navigation of [hubNavigation, knowledgeNavigation, advancedNavigation])
        navigation.current
          ?.querySelector('[aria-current="page"]')
          ?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [tab, section, compactHub, loaded]);
  const [cockpitOpen, setCockpitOpen] = useWorkspacePreference("queue-open", preference("cockpit-open", true));
  const [cockpitWidth, setCockpitWidth] = useWorkspacePreference(
    "queue-width",
    Math.max(240, Math.min(480, preference("cockpit-width", 320))),
  );
  const [sheet, setSheet] = useState(false);
  useEffect(() => {
    if (roomy) setSheet(false);
  }, [roomy]);
  const drag = useRef<{ x: number; width: number } | null>(null);
  function resizeCockpit(width: number) {
    const next = Math.max(240, Math.min(480, Math.round(width)));
    setCockpitWidth(next);
  }
  function showCockpit(open: boolean) {
    setCockpitOpen(open);
    if (!open) requestAnimationFrame(() => queueToggle.current?.focus());
  }
  const queueToggle = useRef<HTMLButtonElement>(null);
  // The stream shell (docs/adr/0199): one sidebar, the desk as a stream, and the queue opened on request instead of
  // docked. Off until its item reader lands; Workspace tools switch it, and the choice stays with this browser.
  const [deskStyle, setDeskStyle] = useState(() => preference<"classic" | "stream">("desk-style", "classic"));
  const stream = deskStyle === "stream";
  const docked = roomy && cockpitOpen && !stream;
  const [outcomeRequest, setOutcomeRequest] = useState(0);
  // Home opens on the lead employee's conversation (the desk) once work has begun; the overview is one click away.
  // The view is chosen on arrival, never while the owner is on Home: a goal started from the overview creates its
  // task partway through, and its form must not be swapped out mid-run.
  const [homeView, setHomeView] = useState<"chat" | "overview">("chat");
  const arriving = useRef<"chat" | "overview" | undefined>(undefined);
  const deskAvailable = !!snapshot && deskReady(snapshot);
  const [deskLatched, setDeskLatched] = useState(false);
  // A new company with no team starts in chat with HireZero (docs/adr/0186), unless the owner chose the form.
  const freshCompany = (s: NonNullable<typeof snapshot>) =>
    !!onboardingFlow(s.data.roles) &&
    !s.data.employees.some((e) => {
      const role = s.data.roles.find((r) => r.id === e.roleId);
      return e.state !== "retired" && (!role || hireable(role));
    }) &&
    !s.data.tasks.some(startedWork) &&
    preference<string>("onboarding", "chat") !== "form";
  const [onboardLatched, setOnboardLatched] = useState(false);
  useEffect(() => {
    if (!snapshot || route.tab !== "home") return;
    // An unfinished goal start (mid-run, or a lost reply to check) keeps its form in view. ?home=overview, or the
    // home-start preference, opens the overview first.
    const overviewFirst =
      new URLSearchParams(location.search).get("home") === "overview" ||
      preference<string>("home-start", "chat") === "overview" ||
      goalStartUnfinished();
    setHomeView(arriving.current ?? (overviewFirst ? "overview" : "chat"));
    setDeskLatched(deskAvailable);
    setOnboardLatched(freshCompany(snapshot));
    arriving.current = undefined;
  }, [route.tab, !!snapshot]);
  function showHomeView(view: "chat" | "overview") {
    if (routeRef.current.tab !== "home") {
      arriving.current = view;
      return;
    }
    setHomeView(view);
    if (view === "chat") setDeskLatched(true);
  }
  const { needs, error: needsError, loading: needsLoading, retry: retryNeeds } = useNeeds(snapshot?.data.cursor ?? 0);
  // Theme: System follows the operating system, and changes with it (UX round 3).
  const [theme, setTheme] = useState<ThemeChoice>(() => preference<ThemeChoice>("theme", "system"));
  useEffect(() => {
    applyTheme(theme);
    savePreference("theme", theme);
    if (theme !== "system") return;
    const media = matchMedia("(prefers-color-scheme: dark)"),
      change = () => applyTheme("system");
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, [theme]);
  const [help, setHelp] = useState(false);
  const [tools, setTools] = useState(false);
  useShortcuts({
    tools: () => setTools(true),
    go: (place) => (place === "settings" ? openHub("integrations") : setTab(place)),
    toggleMode: () => {
      const r = routeRef.current;
      if (r.tab === "company" || (r.tab === "employee" && !r.employeePanel))
        setMode(visibleMode === "chat" ? "work" : "chat");
    },
    toggleCockpit: () => (roomy ? showCockpit(!cockpitOpen) : setSheet((open) => !open)),
    focusMessage: () => document.querySelector<HTMLTextAreaElement>(".fe-composer textarea")?.focus(),
    escape: () => {
      if (help) setHelp(false);
      else if (sheet) setSheet(false);
      else if (showConversations) setShowConversations(false);
      else if (routeRef.current.work) closeWork();
      else return false;
      return true;
    },
    help: () => setHelp((open) => !open),
  });
  function openWork(task: Work, mode?: "chat" | "work") {
    const previous = routeRef.current;
    const where = snapshot?.data.threads.find((record) => record.id === task.threadId);
    const isCompanyThread = !!where && (where.scope ?? "employee") !== "employee";
    // Work opened from a board keeps that board and its filter as the return destination.
    if (
      task.kind !== "conversation" &&
      (previous.tab === "company" ||
        (previous.tab === "employee" && previous.selected === task.employeeId && !previous.employeePanel))
    ) {
      navigate({ ...previous, mode: mode ?? previous.mode ?? "chat", work: task.id, workPanel: undefined });
    } else {
      navigate({
        tab: isCompanyThread ? "company" : "employee",
        selected: isCompanyThread ? "" : task.employeeId,
        thread: isCompanyThread ? "" : task.threadId,
        mode: task.kind === "conversation" ? "chat" : (mode ?? "chat"),
        work: task.id,
      });
    }
    setSheet(false);
  }
  function openNeed(need: Need) {
    const task = need.taskId ? snapshot?.data.tasks.find((t) => t.id === need.taskId) : undefined;
    setSheet(false);
    if (task) openWork(task, "work");
    // A Connect card opens the conversation it lives in (docs/adr/0046-connect-cards.md).
    else if (need.kind === "connection" && need.employeeId && need.threadId)
      openConversation(need.employeeId, need.threadId);
    // An assistant's request has no conversation; its card waits on the Integrations page.
    else if (need.kind === "connection") openHub("integrations");
    else if (need.kind === "business-freshness") openHub("business");
    else if (need.kind === "schedule")
      navigate({
        ...routeRef.current,
        tab: "departments",
        section: "schedules",
        noticeTarget: need.targetId,
        work: "",
      });
    else if (need.kind === "memory")
      navigate({ ...routeRef.current, tab: "departments", section: "memory", memoryId: need.taskId, work: "" });
    // A sealed plan opens its conversation at its card (docs/adr/0194).
    else if (need.kind === "sealed-plan" && need.employeeId && need.threadId) {
      openConversation(need.employeeId, need.threadId);
      window.setTimeout(
        () =>
          document
            .querySelector(`[data-plan-id="${CSS.escape(need.targetId ?? "")}"]`)
            ?.scrollIntoView({ block: "center", behavior: "smooth" }),
        600,
      );
    } else if (need.kind === "plan") navigate({ tab: "plans", selected: "", thread: "", planId: need.targetId });
    else if (need.kind === "meeting") navigate({ tab: "meetings", selected: "", thread: "", meetingId: need.targetId });
    else if ((need.kind === "onboarding" || need.kind === "knowledge") && need.employeeId) {
      // An unfinished hire, or the context draft that finishes it, resumes in the hiring guide (UX round 6).
      setResumeHire(need.employeeId);
      setTab("employees");
    } else if (need.kind === "knowledge" && need.targetId)
      navigate({
        ...routeRef.current,
        tab: "departments",
        section: "departments",
        knowledgeId: need.targetId,
        work: "",
      });
    else openHub(need.kind === "knowledge" ? "departments" : "today");
  }
  useEffect(() => {
    const pop = () => {
      const next = readRoute(),
        previous = routeRef.current;
      routeRef.current = next;
      current.current = { selected: next.selected, thread: next.thread };
      if (previous.tab !== next.tab || previous.selected !== next.selected || previous.thread !== next.thread) {
        threadRequest.current++;
        setDetail(null);
      }
      setRoute(next);
      setShowConversations(false);
    };
    window.addEventListener("popstate", pop);
    return () => window.removeEventListener("popstate", pop);
  }, []);
  const [resumeHire, setResumeHire] = useState("");
  const hasSnapshot = snapshot !== null;
  useEffect(() => {
    const target = route.tab === "plans" ? route.planId : route.tab === "meetings" ? route.meetingId : undefined;
    if (!target || !hasSnapshot) return;
    const card = document.getElementById(`co-${route.tab}-${target}`);
    card?.focus({ preventScroll: true });
    card?.scrollIntoView({ block: "start" });
  }, [route.tab, route.planId, route.meetingId, hasSnapshot]);
  const [requestedHireRole, setRequestedHireRole] = useState("");
  const [hireActive, setHireActive] = useState(false);
  const [evidence, setEvidence] = useState<string[]>([]);
  const [newName, setNewName] = useState(""),
    [role, setRole] = useState(""),
    [department, setDepartment] = useState(""),
    [responsibility, setResponsibility] = useState("");
  const [departmentName, setDepartmentName] = useState("");
  useEffect(() => {
    if (route.tab === "departments" && route.section === "departments" && route.knowledgeId) {
      const target = snapshot?.data.knowledge.find((k) => k.id === route.knowledgeId);
      if (target) setDepartment(target.departmentId || "");
    }
  }, [route.tab, route.section, route.knowledgeId, hasSnapshot]);
  useEffect(() => {
    if (route.tab !== "departments" || route.section !== "departments" || !route.knowledgeId) return;
    const card = document.getElementById("co-knowledge-" + route.knowledgeId);
    card?.focus({ preventScroll: true });
    card?.scrollIntoView({ block: "start" });
  }, [route.tab, route.section, route.knowledgeId, department, hasSnapshot]);
  const [planText, setPlanText] = useState(""),
    [planTasks, setPlanTasks] = useState<TaskSpec[]>([]),
    [meetingTitle, setMeetingTitle] = useState(""),
    [agenda, setAgenda] = useState(""),
    [participants, setParticipants] = useState<string[]>([]),
    [chair, setChair] = useState(""),
    [outcome, setOutcome] = useState<Record<string, string>>({});
  const current = useRef({ selected, thread });
  current.current = { selected, thread };
  const locked = useRef(false),
    alive = useRef(true),
    feedCursor = useRef(0);
  async function refresh() {
    const request = ++snapshotRequest.current;
    try {
      const next = await api<Snapshot>("/company");
      if (!alive.current || request !== snapshotRequest.current) return;
      setSnapshot(next);
      let cursor = feedCursor.current;
      const found: Event[] = [];
      while (cursor < next.data.cursor) {
        const page = await api<Event[]>("/company/feed?after=" + cursor + "&limit=100");
        if (!alive.current || request !== snapshotRequest.current) return;
        if (!page.length) break;
        found.push(...page);
        cursor = page[page.length - 1].sequence;
      }
      feedCursor.current = Math.max(feedCursor.current, cursor);
      setEvents((previous) =>
        Array.from(new Map([...previous, ...found].map((event) => [event.sequence, event])).values())
          .sort((a, b) => a.sequence - b.sequence)
          .slice(-300),
      );
      setLoadError("");
    } catch (e) {
      if (alive.current && request === snapshotRequest.current) setLoadError((e as Error).message);
      throw e;
    }
    const target = current.current;
    if (routeRef.current.tab === "employee" && target.selected && target.thread)
      await refreshThread(target.selected, target.thread);
  }
  async function refreshThread(employee: string, id: string) {
    const request = ++threadRequest.current;
    const stillCurrent = () =>
      alive.current &&
      request === threadRequest.current &&
      current.current.selected === employee &&
      current.current.thread === id;
    try {
      const next = await api<ThreadDetail>("/company/employees/" + employee + "/threads/" + id);
      if (stillCurrent()) {
        setDetail(next);
        setThreadError("");
      }
    } catch (e) {
      if (stillCurrent()) setThreadError((e as Error).message);
      throw e;
    }
  }
  useEffect(() => {
    alive.current = true;
    void refresh().catch(() => {}); // The read owns its recoverable notice; commands keep their own receipts.
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void refresh().catch(() => {});
    }, 3000);
    return () => {
      alive.current = false;
      clearInterval(timer);
    };
  }, []);
  useEffect(() => {
    setDetail(null);
    setThreadError("");
    if (selected && thread && tab === "employee") void refreshThread(selected, thread).catch(() => {});
  }, [selected, thread, tab]);
  useEffect(() => {
    if (route.tab !== "employee" || route.employeePanel || !route.selected || !route.thread) return;
    const previous = lastEmployeeRoutes[route.selected];
    if (
      previous?.thread === route.thread &&
      previous.work === route.work &&
      previous.mode === route.mode &&
      previous.filter === route.filter &&
      previous.workPanel === route.workPanel
    )
      return;
    setLastEmployeeRoutes({ ...lastEmployeeRoutes, [route.selected]: route });
  }, [route, lastEmployeeRoutes]);
  const replyTarget = snapshot?.data.tasks.find((task) => task.id === route.work && task.kind === "conversation");
  useEffect(() => {
    if (tab !== "company" || !replyTarget) return;
    updateDraft("company", (previous) => ({
      ...(previous ?? { body: "", skill: "chat", brief: {}, evidence: [], recipient: "" }),
      recipient: replyTarget.employeeId,
    }));
  }, [tab, replyTarget?.id, replyTarget?.employeeId]);
  async function run(action: string, fields: Record<string, unknown> = {}) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await command(action, fields);
      try {
        await refresh();
      } catch (e) {
        setError("Saved. The view could not refresh: " + (e as Error).message);
      }
      return result;
    } catch (e) {
      const message = (e as Error).message;
      if (e instanceof ApiError && e.status === 409) {
        try {
          await refresh();
          setError(message + " Latest details loaded. Review them before trying again.");
        } catch {
          setError(message + " The latest details could not load; refresh this page before trying again.");
        }
      } else setError(message);
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  function form(fn: () => void | Promise<void>) {
    return (e: FormEvent) => {
      e.preventDefault();
      void fn();
    };
  }
  if (!snapshot)
    return (
      <main className="co-loading">
        <BrandMark className="co-brand" />
        <p>{loadError || error || "Opening company workspace…"}</p>
        <button onClick={() => void refresh().catch(() => {})}>Retry</button>
      </main>
    );
  // A free sign-up company is a customer of this install: no AI spend in dollars anywhere below (docs/adr/0187).
  setCustomerView(!!snapshot.capabilities.signupCompany);
  const d = snapshot.data,
    employee = d.employees.find((e) => e.id === selected),
    dept = d.departments.find((x) => x.id === department),
    guide = d.employees.find((e) => e.id === dept?.guide),
    deptRole = d.roles.find((r) => r.id === guide?.roleId);
  const attentionCount = needs.filter((need) => !optionalDraftReview(snapshot, need)).length;
  const readyCount = needs.length - attentionCount;
  const approved = d.artifacts.filter((a) => a.state === "approved"),
    ceos = d.employees.filter(
      (e) => e.state === "active" && d.roles.find((r) => r.id === e.roleId)?.skills.includes("company-plan"),
    );
  function chooseEmployee(e: Employee, mode?: "chat" | "work") {
    const prior = lastEmployeeRoutes[e.id];
    const savedThread =
      prior &&
      d.threads.some(
        (entry) => entry.id === prior.thread && entry.employeeId === e.id && (entry.scope ?? "employee") === "employee",
      );
    const savedWork = prior?.work && d.tasks.some((task) => task.id === prior.work && task.employeeId === e.id);
    if (!mode && savedThread && prior) {
      navigate({ ...prior, work: savedWork ? prior.work : "" });
      return;
    }
    openConversation(e.id, savedThread && prior ? prior.thread : (deskThread(snapshot!, e) ?? ""), mode ?? "chat");
  }
  function employeeDestination(e: Employee, destination: EmployeeDestination) {
    if (destination === "schedules") {
      openHub("schedules");
      return;
    }
    const target = lastEmployeeRoutes[e.id]?.thread || deskThread(snapshot!, e) || "";
    navigate({
      tab: "employee",
      selected: e.id,
      thread: target,
      mode: destination === "chat" ? "chat" : "work",
      employeePanel: destination === "dashboard" || destination === "settings" ? destination : undefined,
      filter: destination === "review" || destination === "next" || destination === "done" ? destination : undefined,
    });
  }
  const chooseEvidence = (
    <fieldset disabled={busy}>
      <legend>Selected approved evidence</legend>
      {approved.length === 0 ? (
        <p className="co-muted">No approved artifacts yet.</p>
      ) : (
        approved.map((a) => (
          <label className="co-check" key={a.id}>
            <input
              type="checkbox"
              checked={evidence.includes(a.id)}
              onChange={(e) =>
                setEvidence(e.target.checked ? [...evidence, a.id] : evidence.filter((id) => id !== a.id))
              }
            />
            {d.employees.find((e) => e.id === a.employeeId)?.name}: {a.body.slice(0, 80)}
          </label>
        ))
      )}
    </fieldset>
  );
  // An employee the owner left unnamed is called by the role, so the role is not said twice (docs/adr/0199).
  const roleOf = (e: Employee) => e.roleTitle || roleName(d.roles, e.roleId);
  const roleUnlessNamed = (e: Employee) => employeeLabel(e.name, roleOf(e)).also && roleOf(e);
  const namedAs = (e: Employee) => {
    const { lead, also } = employeeLabel(e.name, roleOf(e));
    return also ? also + " · " + lead : lead;
  };
  // The guide keeps one place in the page so a hire in progress is never remounted; the team moves around it.
  const teamCards = d.employees.length > 0 && (
    <section className="co-team" aria-label="Your team">
      <h2>Your team</h2>
      <div className="co-team-grid">
        {d.employees.map((e) => (
          <article className="co-team-card" key={e.id}>
            <header>
              <EmployeeAvatar name={e.name} roleId={e.roleId}>
                <i className={"co-presence " + e.state} />
              </EmployeeAvatar>
              <span className="co-person-text">
                <b>{stream ? employeeLabel(e.name, roleOf(e)).lead : e.name}</b>
                <small>
                  {[stream ? employeeLabel(e.name, roleOf(e)).also : roleUnlessNamed(e), employeeState(e.state)]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
              </span>
            </header>
            <p>{e.responsibility}</p>
            <small className="co-muted">
              {d.departments.find((x) => x.id === e.departmentId)?.name ?? "No department"}
            </small>
            <div className="co-actions">
              {e.state === "onboarding" && canManage ? (
                <button className="co-primary" onClick={() => setResumeHire(e.id)}>
                  Continue onboarding {e.name}
                </button>
              ) : (
                <>
                  <button className="co-list" onClick={() => chooseEmployee(e, "chat")}>
                    Open chat with {e.name}
                  </button>
                  <button className="co-list" onClick={() => employeeDestination(e, "settings")}>
                    My role
                  </button>
                </>
              )}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
  const hiring = hireActive || d.employees.some((e) => e.state === "onboarding");
  const hireGuide = canManage ? (
    <HireOnboarding
      snapshot={snapshot}
      refresh={refresh}
      open={openConversation}
      openWork={openWork}
      resumeId={resumeHire}
      onResumeHandled={() => setResumeHire("")}
      requestedRole={requestedHireRole}
      onRoleHandled={() => setRequestedHireRole("")}
      onActive={setHireActive}
    />
  ) : (
    <p role="status">
      An owner manages hiring and onboarding. Open an employee below to read their conversations and work.
    </p>
  );
  const needsCeo = (what: string) => (
    <div className="co-home-empty co-needs-ceo">
      <p>{what}</p>
      {canManage ? (
        <button
          className="co-primary"
          onClick={() => {
            // Hire the chair we asked for; a marketing detour belongs in a different meeting.
            setRequestedHireRole(d.roles.find((role) => role.skills.includes("company-plan"))?.id ?? "");
            setResumeHire("");
            setTab("employees");
          }}
        >
          <UserPlus size={15} /> Hire a CEO
        </button>
      ) : (
        <p className="co-muted">Ask a company owner to hire and onboard a CEO.</p>
      )}
    </div>
  );
  const chat = tab === "company" || (tab === "employee" && !route.employeePanel);
  const Onboard = snapshot ? onboardingFlow(snapshot.data.roles) : undefined;
  const onboard = tab === "home" && onboardLatched && canManage && !!Onboard;
  const desk = tab === "home" && homeView === "chat" && deskLatched && deskAvailable && !onboard;
  const mode = route.mode ?? "chat";
  const boardTasks = tab === "employee" ? d.tasks.filter((t) => t.employeeId === selected) : d.tasks;
  const activeWork = boardTasks.filter(
    (t) =>
      t.kind !== "conversation" &&
      ([...workGroups.review, ...workGroups.progress, ...workGroups.next] as string[]).includes(t.state),
  ).length;
  const workTask =
    chat && route.work ? d.tasks.find((t) => t.id === route.work && t.kind !== "conversation") : undefined;
  const workWindow = workTask && (
    <WorkWindow
      key={workTask.id}
      snapshot={snapshot}
      task={workTask}
      busy={busy}
      run={run}
      refresh={refresh}
      open={openConversation}
      onChat={
        mode === "work" || !splitWide
          ? () =>
              navigate({
                tab: "employee",
                selected: workTask.employeeId,
                thread: workTask.threadId,
                mode: "chat",
                work: matchMedia("(min-width: 1600px)").matches ? workTask.id : "",
              })
          : undefined
      }
      onExpand={
        mode === "chat" && splitWide
          ? () => {
              setMode("work");
              requestAnimationFrame(() => document.querySelector<HTMLElement>(".co-work-window")?.focus());
            }
          : undefined
      }
      onClose={closeWork}
      onOpenResult={(task) => openWork(task, "work")}
      onOpenPlans={() => setTab("plans")}
      onRememberResult={rememberResult}
      onRepeatWork={repeatWork}
      events={events}
      panel={route.workPanel}
      onPanel={(workPanel) => navigate({ ...routeRef.current, workPanel })}
      onOpenWiki={() => openHub("business")}
      onConnect={() => openHub("integrations")}
    />
  );
  const cockpit = (
    <Cockpit
      key={tab === "employee" ? selected : "company"}
      snapshot={snapshot}
      needs={needs}
      needsError={needsError}
      needsLoading={needsLoading}
      onRetryNeeds={retryNeeds}
      scope={tab === "employee" ? selected : undefined}
      priority={priority}
      onPriority={setPriority}
      onSchedules={() => {
        setSheet(false);
        openHub("schedules");
      }}
      busy={busy}
      run={run}
      onOpenWork={openWork}
      onOpenNeed={openNeed}
      onClose={() => (sheet ? setSheet(false) : showCockpit(false))}
      onNewOutcome={
        canManage
          ? () => {
              setSheet(false);
              showHomeView("overview");
              setTab("home");
              setOutcomeRequest((n) => n + 1);
            }
          : undefined
      }
    />
  );
  const focusedRole = employee ? d.roles.filter((entry) => entry.id === employee.roleId) : [];
  const employeeCards: HomeCardProps | undefined = employee
    ? {
        snapshot,
        refresh,
        openWork,
        openChat: (person) => chooseEmployee(person, "chat"),
        placement: "chat",
        threadId: thread,
        employeeId: employee.id,
        openOverview: () => {
          showHomeView("overview");
          setTab("home");
        },
        onAnswer: (question) => {
          updateDraft(`${employee.id}:${thread}`, (prior) => ({
            ...(prior ?? { skill: "chat", brief: {}, evidence: [], recipient: "" }),
            asMessage: true,
            reviseTaskId: undefined,
            pinned: undefined,
            body: `About your question ("${question}"): `,
          }));
          requestAnimationFrame(() => {
            const box = document.querySelector<HTMLTextAreaElement>(".co-conversation .fe-composer textarea");
            box?.focus();
            box?.setSelectionRange(box.value.length, box.value.length);
          });
        },
        onRevise: (taskId, lead) => {
          updateDraft(`${employee.id}:${thread}`, (prior) => ({
            ...(prior ?? { skill: "chat", brief: {}, evidence: [], recipient: "" }),
            asMessage: undefined,
            reviseTaskId: taskId,
            pinned: undefined,
            body: lead,
          }));
          requestAnimationFrame(() => {
            const box = document.querySelector<HTMLTextAreaElement>(".co-conversation .fe-composer textarea");
            box?.focus();
            box?.setSelectionRange(box.value.length, box.value.length);
          });
        },
      }
    : undefined;
  const initiatingRoute = route;
  function openFromConversation(employeeId: string, threadId: string) {
    if (routeRef.current === initiatingRoute) openConversation(employeeId, threadId);
  }
  const teamWorkspace =
    d.employees.filter((person) => person.state !== "retired").length > 1 ||
    d.employees.some((person) => d.roles.find((role) => role.id === person.roleId)?.skills.includes("company-plan"));
  const inSettings = tab === "departments" && settingsSections.includes(section);
  const navigation = [
    ["home", "Home", LayoutDashboard],
    ["employees", "People", Users],
    ["departments", "Company wiki", LibraryBig],
    ["plans", "Plans", ClipboardList],
    ["meetings", "Meetings", MessagesSquare],
  ] as const;
  return (
    <div
      className={
        "fe-app dev-app co-app co-workspace" +
        (docked ? " with-cockpit" : "") +
        (compactTeam ? " co-team-compact" : "") +
        (stream ? " hz-stream" : "")
      }
      style={{ "--fe-cockpit-w": cockpitWidth + "px" } as CSSProperties}
    >
      <aside className="fe-rail co-navigation" aria-label="Navigation">
        <BrandMark className="fe-rail-mark" />
        <nav className="fe-rail-nav">
          {navigation
            .filter(([view]) => !["plans", "meetings"].includes(view) || teamWorkspace || tab === view)
            .map(([view, label, Icon]) => (
              <button
                className="fe-rail-button"
                aria-label={label}
                title={label}
                aria-current={tab === view && !inSettings ? "page" : undefined}
                onClick={() => (view === "departments" ? openHub("business") : setTab(view))}
                key={view}
              >
                <Icon size={21} />
                <span className="fe-rail-caption">{view === "departments" ? "Wiki" : label}</span>
              </button>
            ))}
        </nav>
        <button
          className="fe-rail-button co-settings-link"
          aria-label="Company settings"
          title="Settings"
          aria-current={inSettings ? "page" : undefined}
          onClick={() => openHub("integrations")}
        >
          <Settings size={21} />
          <span className="fe-rail-caption">Settings</span>
        </button>
        <small className="co-owner-label">{humanize(memberRole || "owner")}</small>
      </aside>
      {showConversations && (
        <button
          className="co-team-scrim"
          aria-label="Dismiss team"
          tabIndex={-1}
          onClick={() => setShowConversations(false)}
        />
      )}
      <aside
        id="co-team-sidebar"
        className={"co-conversations" + (showConversations ? " is-open" : "")}
        aria-label="Team navigation"
      >
        <div className="co-team-heading">
          <h2>{d.business?.name || "HireZero"}</h2>
          <button
            className="fe-icon-button co-team-collapse"
            aria-label={compactTeam ? "Expand team sidebar" : "Collapse team sidebar"}
            title={compactTeam ? "Expand team sidebar" : "Collapse team sidebar"}
            onClick={() => setCompactTeam(!compactTeam)}
          >
            {compactTeam ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
          </button>
        </div>
        <button
          className="co-list co-person"
          aria-current={tab === "home" ? "page" : undefined}
          aria-label="Company Desk"
          title="Company Desk"
          onClick={() => {
            if (tab === "home" && deskAvailable) showHomeView("chat");
            else setTab("home");
          }}
        >
          <span className="co-avatar co-avatar-company" aria-hidden="true">
            <Building2 size={15} />
          </span>
          <span className="co-person-text">
            <b>{stream ? "Desk" : "Company Desk"}</b>
          </span>
          {stream && !needsError && needs.length > 0 && <span className="hz-nav-count">{needs.length}</span>}
        </button>
        {/* In the stream shell these three sit in the Company group below the team. */}
        {!stream && (
          <>
            <button
              className="co-list co-person"
              aria-current={tab === "company" && mode === "chat" ? "page" : undefined}
              aria-label="Company conversation"
              title="Company conversation"
              onClick={() => setTab("company")}
            >
              <span className="co-avatar co-avatar-company" aria-hidden="true">
                <MessageSquareText size={14} />
              </span>
              <span className="co-person-text">
                <b>Company conversation</b>
                <small>Notes and company updates</small>
              </span>
            </button>
            <button
              className="co-list co-person"
              aria-current={tab === "company" && mode === "work" ? "page" : undefined}
              aria-label="Team work"
              title="Team work"
              onClick={() => navigate({ tab: "company", selected: "", thread: "", mode: "work" })}
            >
              <span className="co-avatar co-avatar-company" aria-hidden="true">
                <ClipboardList size={15} />
              </span>
              <span className="co-person-text">
                <b>Team work</b>
              </span>
            </button>
            <button
              className="co-list co-person"
              aria-current={tab === "dashboard" ? "page" : undefined}
              aria-label="Company dashboard"
              title="Company dashboard"
              onClick={() => setTab("dashboard")}
            >
              <span className="co-avatar co-avatar-company" aria-hidden="true">
                <LayoutDashboard size={15} />
              </span>
              <span className="co-person-text">
                <b>Dashboard</b>
              </span>
            </button>
          </>
        )}
        <div className="co-team-label">
          <h3>Your team</h3>
          {canManage && (
            <button
              className="fe-icon-button"
              title="Hire employee"
              aria-label="Hire employee"
              onClick={() => setTab("employees")}
            >
              <UserPlus size={16} />
            </button>
          )}
        </div>
        {d.employees.map((person) => (
          <div key={person.id}>
            <div className="co-team-person-row">
              <button
                className="co-list co-person"
                aria-current={tab === "employee" && person.id === selected ? "page" : undefined}
                title={namedAs(person)}
                aria-label={namedAs(person)}
                onClick={() => chooseEmployee(person)}
              >
                <EmployeeAvatar name={person.name} roleId={person.roleId}>
                  <i className={"co-presence " + person.state + (isWorking(snapshot, person) ? " working" : "")} />
                </EmployeeAvatar>
                {stream ? (
                  // The role leads; the name follows only when the owner gave one (docs/adr/0199).
                  <span className="co-person-text">
                    <b>{employeeLabel(person.name, person.roleTitle || roleName(d.roles, person.roleId)).lead}</b>
                    <small>
                      {[
                        employeeLabel(person.name, person.roleTitle || roleName(d.roles, person.roleId)).also,
                        teamStatus(snapshot, needs, person, canWork),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </small>
                  </span>
                ) : (
                  <span className="co-person-text">
                    <b>{person.name}</b>
                    {/* What they are doing now, not only whether they are active (UX round 10). */}
                    <small>
                      {[roleUnlessNamed(person), teamStatus(snapshot, needs, person, canWork)]
                        .filter(Boolean)
                        .join(" · ")}
                    </small>
                  </span>
                )}
              </button>
              {tab === "employee" && person.id === selected && (
                <button
                  className="fe-icon-button co-team-subnav-toggle"
                  aria-label={`Toggle ${person.name}’s menu`}
                  aria-expanded={!menuFolded[person.id]}
                  aria-controls={`co-menu-${person.id}`}
                  onClick={() => setMenuFolded({ ...menuFolded, [person.id]: !menuFolded[person.id] })}
                >
                  <ChevronDown size={15} />
                </button>
              )}
            </div>
            {tab === "employee" && person.id === selected && (
              <EmployeeMenu
                employee={person}
                active={
                  route.employeePanel ||
                  (workTask
                    ? undefined
                    : mode === "chat"
                      ? "chat"
                      : route.filter === "progress" || route.filter === "declined"
                        ? "work"
                        : (route.filter ?? "work"))
                }
                hidden={!!menuFolded[person.id]}
                onNavigate={(destination) => employeeDestination(person, destination)}
                customize={customizeMenu === person.id}
                onCustomize={(open) => setCustomizeMenu(open ? person.id : "")}
              />
            )}
          </div>
        ))}
        {!d.employees.length && (
          <p>
            {canManage
              ? "Your team shows up here after your first request."
              : "Your team shows up here once an owner adds the first employee."}
          </p>
        )}
        {stream && (
          // The stream shell has one navigation. Everything the icon rail and the old sidebar rows opened is listed
          // here by name, so nothing is reachable only by search (docs/adr/0199).
          <nav className="hz-nav-group" aria-label="Company">
            <h3 className="hz-nav-label">Company</h3>
            <button
              className="hz-nav"
              title="Company conversation"
              aria-current={tab === "company" && mode === "chat" ? "page" : undefined}
              onClick={() => setTab("company")}
            >
              <MessageSquareText size={17} aria-hidden="true" />
              Company conversation
            </button>
            <button
              className="hz-nav"
              title="Team work"
              aria-current={tab === "company" && mode === "work" ? "page" : undefined}
              onClick={() => navigate({ tab: "company", selected: "", thread: "", mode: "work" })}
            >
              <ClipboardList size={17} aria-hidden="true" />
              Team work
            </button>
            <button
              className="hz-nav"
              title="Dashboard"
              aria-current={tab === "dashboard" ? "page" : undefined}
              onClick={() => setTab("dashboard")}
            >
              <LayoutDashboard size={17} aria-hidden="true" />
              Dashboard
            </button>
            {navigation
              .filter(([view]) => view !== "home")
              .filter(([view]) => !["plans", "meetings"].includes(view) || teamWorkspace || tab === view)
              .map(([view, label, Icon]) => (
                <button
                  className="hz-nav"
                  title={view === "departments" ? "Wiki" : label}
                  aria-current={tab === view && !inSettings ? "page" : undefined}
                  onClick={() => (view === "departments" ? openHub("business") : setTab(view))}
                  key={view}
                >
                  <Icon size={17} aria-hidden="true" />
                  {view === "departments" ? "Wiki" : label}
                </button>
              ))}
            <button
              className="hz-nav"
              title="Settings"
              aria-current={inSettings ? "page" : undefined}
              onClick={() => openHub("integrations")}
            >
              <Settings size={17} aria-hidden="true" />
              Settings
            </button>
            <button
              className="hz-nav hz-nav-more"
              title="Find anything (Ctrl K)"
              aria-haspopup="dialog"
              onClick={() => setTools(true)}
            >
              <Search size={17} aria-hidden="true" />
              <span className="hz-nav-text">Find anything</span>
              <kbd>Ctrl K</kbd>
            </button>
          </nav>
        )}
        {/* Clear actions at the foot of the sidebar (UX audit, 2026-10-20). */}
        <div className="co-sidebar-foot">
          {canManage && (
            <button className="co-sidebar-action" onClick={() => setTab("employees")}>
              <UserPlus size={15} />
              {d.employees.length ? "Hire an employee" : "Hire your first employee"}
            </button>
          )}
          <AccountMenu
            login={accountName}
            role={memberRole}
            theme={theme}
            onTheme={setTheme}
            onShortcuts={() => setHelp(true)}
            onSignOut={onSignOut}
          />
        </div>
      </aside>
      <main className={"co-main fe-main" + (chat ? " co-chat-main" : "") + (desk && stream ? " hz-home" : "")}>
        {snapshot.capabilities.signupCompany && <JoinedCompanyNotice role={memberRole} />}
        {snapshot.capabilities.freeAllowance && <FreeAllowance {...snapshot.capabilities.freeAllowance} />}
        <header className="fe-topbar">
          <button
            className="co-conversation-toggle"
            aria-expanded={showConversations}
            aria-controls="co-team-sidebar"
            onClick={() => setShowConversations(!showConversations)}
          >
            Team
          </button>
          {tab === "employee" && employee && (
            <EmployeeAvatar name={employee.name} roleId={employee.roleId} className="co-topbar-avatar" />
          )}
          <div>
            <h1>
              {tab === "home"
                ? "Company Desk"
                : tab === "company"
                  ? mode === "work"
                    ? "Team work"
                    : "Company conversation"
                  : tab === "employee"
                    ? employee?.name || "Conversation unavailable"
                    : tab === "meetings"
                      ? "Meetings"
                      : tab === "departments"
                        ? inSettings
                          ? "Settings"
                          : "Company wiki"
                        : tab === "employees"
                          ? "People"
                          : tab[0].toUpperCase() + tab.slice(1)}
            </h1>
            {/* The role, and the department only when it says something new ("Marketing · Marketing" did not). */}
            {chat && (
              <small title={tab === "employee" ? employee?.responsibility : undefined}>
                {tab === "company"
                  ? "Company context · owner control"
                  : employee
                    ? [
                        employee.roleTitle || roleName(d.roles, employee.roleId),
                        d.departments.find((x) => x.id === employee.departmentId)?.name,
                      ]
                        .filter((name, i, all) => name && name !== employee.name && all.indexOf(name) === i)
                        .join(" · ")
                    : ""}
              </small>
            )}
          </div>
          {chat && (
            <nav className="fe-tabs fe-mode co-mode" aria-label="Conversation mode">
              <button aria-current={visibleMode === "chat" ? "page" : undefined} onClick={() => setMode("chat")}>
                Chat
              </button>
              <button aria-current={visibleMode === "work" ? "page" : undefined} onClick={() => setMode("work")}>
                Work <span className="fe-count">{activeWork}</span>
              </button>
            </nav>
          )}
          <span className="fe-topbar-spacer" />
          {tab === "employee" && employee && route.employeePanel !== "settings" && (
            <button
              className="fe-icon-button co-employee-settings"
              aria-label={"Settings for " + employee.name}
              title="My role"
              onClick={() => employeeDestination(employee, "settings")}
            >
              <Settings size={17} />
            </button>
          )}
          <button
            className="co-tools-button"
            aria-label="Workspace tools"
            title="Workspace tools (Ctrl+K)"
            aria-haspopup="dialog"
            onClick={() => setTools(true)}
          >
            <Search size={16} aria-hidden="true" />
            <span className="co-tools-button-text">Search</span>
            <kbd className="co-tools-button-text">Ctrl K</kbd>
          </button>
          <InboxButton version={d.cursor ?? 0} open={() => openHub("inbox")} />
          {onSignOut && (
            <button
              className="fe-icon-button co-signout"
              aria-label="Sign out of HireZero"
              title="Sign out of HireZero"
              onClick={onSignOut}
            >
              <LogOut size={17} />
            </button>
          )}
          {/* A badge only when something is unusual (owner walkthrough, 2026-10-19). */}
          {(snapshot.capabilities.modelExecution || !snapshot.capabilities.measuredOneJob) && (
            <span className="co-status">
              {snapshot.capabilities.modelExecution ? "Synthetic test provider" : "Replies unavailable"}
            </span>
          )}
          {!docked && (
            <button
              className="fe-icon-button co-cockpit-toggle"
              ref={queueToggle}
              aria-expanded={sheet}
              aria-label={
                "Open work queue" +
                (needsError ? ", needs unavailable" : attentionCount ? ", " + attentionCount + " need you" : "") +
                (readyCount ? ", " + readyCount + " drafts ready" : "")
              }
              title="Work queue"
              onClick={() => (roomy && !stream ? showCockpit(true) : setSheet(true))}
            >
              <PanelRightOpen size={17} />
              <span className="co-queue-button-text">Queue</span>
              {(needsError || attentionCount > 0) && (
                <span className="fe-count attn">{needsError ? "?" : attentionCount}</span>
              )}
            </button>
          )}
        </header>
        <LiveStrip
          snapshot={snapshot}
          // On People the hiring guide is the onboarding item itself; the strip does not repeat it (2026-11-06).
          needs={needs.filter(
            (need) =>
              !optionalDraftReview(snapshot, need) &&
              !(tab === "employees" && ["onboarding", "knowledge"].includes(need.kind)),
          )}
          showNeeds={!docked && !needsError && tab !== "home" && !workTask}
          onOpenWork={(task) => openWork(task)}
          onOpenNeed={openNeed}
        />
        {(loadError || threadError) && (
          <div className="co-error co-refresh-error" role="status">
            {loadError ? "Workspace updates are unavailable. " : "This conversation could not refresh. "}
            {loadError || threadError} Your saved work is kept.
            <button onClick={() => void refresh().catch(() => {})}>Refresh workspace</button>
          </div>
        )}
        {error && (
          <div className="co-error" role="alert">
            {error}
            <button onClick={() => setError("")}>Dismiss</button>
          </div>
        )}
        <div className={chat || desk || onboard ? "co-conversation-body" : "co-management"}>
          {d.workControl?.paused && (
            <div className="co-work-paused" role="status">
              <strong>New work is paused for this company.</strong> Previously admitted work may still finish.
              {memberRole === "owner" && (
                <button type="button" onClick={() => openHub("companies")}>
                  Manage work pause
                </button>
              )}
            </div>
          )}
          {desk && stream && (
            <StreamDesk
              snapshot={snapshot}
              events={events}
              needs={needs}
              needsError={needsError}
              needsLoading={needsLoading}
              onRetryNeeds={retryNeeds}
              busy={busy}
              updateDraft={updateDraft}
              run={run}
              refresh={refresh}
              onOpenWork={(task) => openWork(task)}
              onOpenNeed={openNeed}
              onOpenConversation={openConversation}
              onOverview={() => showHomeView("overview")}
              onNewOutcome={
                canManage
                  ? () => {
                      showHomeView("overview");
                      setOutcomeRequest((n) => n + 1);
                    }
                  : undefined
              }
              onDashboard={() => setTab("dashboard")}
            />
          )}
          {desk && !stream && (
            <Desk
              snapshot={snapshot}
              events={events}
              needs={needs}
              needsError={needsError}
              needsLoading={needsLoading}
              onRetryNeeds={retryNeeds}
              busy={busy}
              memberRole={memberRole}
              drafts={drafts}
              updateDraft={updateDraft}
              run={run}
              refresh={refresh}
              onOpenWork={(task) => openWork(task)}
              onOpenNeed={openNeed}
              onOpenConversation={openConversation}
              onOverview={() => showHomeView("overview")}
              onNewOutcome={
                canManage
                  ? () => {
                      showHomeView("overview");
                      setOutcomeRequest((n) => n + 1);
                    }
                  : undefined
              }
              onOpenPlans={() => setTab("plans")}
              onRememberResult={rememberResult}
              onRepeatWork={repeatWork}
              onOpenSetup={() => openHub("integrations")}
              onDashboard={() => setTab("dashboard")}
            />
          )}
          {onboard && Onboard && (
            <Onboard
              snapshot={snapshot}
              events={events}
              busy={busy}
              memberRole={memberRole}
              drafts={drafts}
              updateDraft={updateDraft}
              run={run}
              refresh={refresh}
              onOpenWork={(task) => openWork(task)}
              onDone={() => {
                setOnboardLatched(false);
                showHomeView("chat");
              }}
              onUseForm={() => {
                savePreference("onboarding", "form");
                setOnboardLatched(false);
                showHomeView("overview");
              }}
            />
          )}
          {tab === "home" && !desk && !onboard && (
            <Home
              onDesk={deskAvailable ? () => showHomeView("chat") : undefined}
              snapshot={snapshot}
              needs={needs}
              needsError={needsError}
              needsLoading={needsLoading}
              onRetryNeeds={retryNeeds}
              onOpenWork={(task) => openWork(task, "work")}
              onOpenNeed={openNeed}
              onChat={(employee) => chooseEmployee(employee, "chat")}
              onWork={(e) =>
                navigate({
                  tab: "employee",
                  selected: e.id,
                  thread:
                    d.threads.find((t) => t.employeeId === e.id && (t.scope ?? "employee") === "employee")?.id || "",
                  mode: "work",
                  work: "",
                })
              }
              onHire={() => setTab("employees")}
              onBusiness={() => openHub("business")}
              refresh={refresh}
              onOpenConversation={openConversation}
              canPrepare={!memberRole || memberRole === "owner" || memberRole === "approver"}
              outcomeRequest={outcomeRequest}
              onResumeHire={(employee) => {
                setResumeHire(employee.id);
                setTab("employees");
              }}
            />
          )}
          {(tab === "dashboard" || (route.employeePanel === "dashboard" && employee)) && (
            <WorkspaceDashboard
              key={tab === "dashboard" ? "company" : selected}
              snapshot={snapshot}
              employee={tab === "employee" ? employee : undefined}
              onBusiness={() => openHub("business")}
              onOpenWork={openWork}
            />
          )}
          {tab === "employee" && route.employeePanel === "settings" && employee && (
            <EmployeeRoleSettings
              key={employee.id}
              employee={employee}
              snapshot={snapshot}
              busy={busy}
              run={run}
              onSchedules={() => openHub("schedules")}
            />
          )}
          {tab === "company" && !d.employees.length && canManage && (
            <div className="co-first-hire">
              <h2>Start with your first employee</h2>
              <p>
                Choose an editable role and responsibility, review your department’s shared context, then open a private
                chat.
              </p>
              <button className="co-primary" onClick={() => setTab("employees")}>
                Hire your first employee
              </button>
            </div>
          )}
          {chat && mode === "work" && !workTask && (
            <WorkBoard
              snapshot={snapshot}
              tasks={boardTasks}
              everyone={tab === "company"}
              open={route.work ?? ""}
              onOpen={openWork}
              filter={route.filter}
              onFilter={(filter) => navigate({ ...routeRef.current, filter })}
              priority={priority}
            />
          )}
          {chat && workTask && (mode === "work" || !splitWide) && workWindow}
          {chat && mode === "chat" && (!workTask || splitWide) && (
            <div className={workTask ? "co-chat-and-work" : "co-chat-only"}>
              <CompanyConversation
                key={tab === "company" ? "company" : selected + ":" + thread}
                memberRole={memberRole}
                snapshot={snapshot}
                company={tab === "company"}
                events={events}
                employee={tab === "employee" ? employee : undefined}
                thread={thread}
                detail={detail}
                busy={busy}
                drafts={drafts}
                updateDraft={updateDraft}
                run={run}
                refresh={refresh}
                open={openFromConversation}
                openWork={workTask && splitWide ? workTask.id : undefined}
                focusReply={replyTarget?.id}
                onShowWork={(task) => {
                  openWork(task);
                  requestAnimationFrame(() => document.querySelector<HTMLElement>(".co-work-window")?.focus());
                }}
                onOpenPlans={() => setTab("plans")}
                onRememberResult={rememberResult}
                onRepeatWork={repeatWork}
                onOpenSetup={() => openHub("integrations")}
                toolbar={
                  employeeCards &&
                  homeActions(focusedRole).map(({ roleId, Action }) => <Action key={roleId} {...employeeCards} />)
                }
                trailing={
                  employeeCards &&
                  homeCards(focusedRole, "home-lead").map(({ roleId, Card }) => (
                    <Card key={roleId} {...employeeCards} />
                  ))
                }
                createThread={async () => {
                  if (!employee) return;
                  const before = routeRef.current;
                  const result = (await run("thread.create", {
                    employeeId: employee.id,
                    name: "Private conversation",
                  })) as { id: string } | undefined;
                  if (result && routeRef.current === before) openConversation(employee.id, result.id);
                }}
              />
              {workTask && workWindow}
            </div>
          )}
          {tab === "departments" && (
            <>
              <nav
                ref={hubNavigation}
                className="co-hub-tabs"
                aria-label={inSettings ? "Settings sections" : "Company sections"}
              >
                {(inSettings
                  ? hubSections.filter(
                      ([key]) =>
                        basicSettings.includes(key) &&
                        !(snapshot.capabilities.signupCompany && customerHidden.includes(key)),
                    )
                  : ([
                      ["business", "Company knowledge"],
                      ["schedules", "Recurring work"],
                      ["inbox", "Inbox"],
                    ] as const)
                ).map(([key, label]) => (
                  <button
                    key={key}
                    aria-current={
                      section === key || (key === "business" && knowledgeSections.includes(section))
                        ? "page"
                        : undefined
                    }
                    onClick={() => openHub(key)}
                  >
                    {label}
                  </button>
                ))}
              </nav>
              {knowledgeSections.includes(section) && (
                <nav ref={knowledgeNavigation} className="co-hub-tabs co-knowledge-tabs" aria-label="Company knowledge">
                  {hubSections
                    .filter(([key]) => knowledgeSections.includes(key))
                    .map(([key, label]) => (
                      <button
                        key={key}
                        aria-current={section === key ? "page" : undefined}
                        onClick={() => openHub(key)}
                      >
                        {label}
                      </button>
                    ))}
                </nav>
              )}
              {inSettings && (
                <details className="co-advanced-settings" open={!basicSettings.includes(section)}>
                  <summary>Advanced settings</summary>
                  <nav ref={advancedNavigation} className="co-hub-tabs" aria-label="Advanced settings">
                    {hubSections
                      .filter(
                        ([key]) =>
                          settingsSections.includes(key) &&
                          !basicSettings.includes(key) &&
                          !(snapshot.capabilities.signupCompany && customerHidden.includes(key)),
                      )
                      .map(([key, label]) => (
                        <button
                          key={key}
                          aria-current={section === key ? "page" : undefined}
                          onClick={() => openHub(key)}
                        >
                          {label}
                        </button>
                      ))}
                    {!teamWorkspace && (
                      <>
                        <button onClick={() => setTab("plans")}>Plans</button>
                        <button onClick={() => setTab("meetings")}>Meetings</button>
                      </>
                    )}
                  </nav>
                </details>
              )}
            </>
          )}
          {tab === "departments" && section === "today" && (
            <Today snapshot={snapshot} open version={d.cursor ?? 0} busy={busy} run={run} onOpenNeed={openNeed} />
          )}
          {tab === "departments" && section === "inbox" && (
            <Inbox
              role={memberRole}
              refresh={refresh}
              onOpenWork={openWork}
              onSources={() => openHub("business")}
              onSchedule={(id) =>
                navigate({ ...routeRef.current, tab: "departments", section: "schedules", noticeTarget: id, work: "" })
              }
              onMemory={(id) =>
                navigate({ ...routeRef.current, tab: "departments", section: "memory", memoryId: id, work: "" })
              }
              onPlan={(id) => navigate({ tab: "plans", selected: "", thread: "", planId: id })}
              onSealedPlan={(id) => {
                const plan = snapshot.data.sealedPlans?.find((item) => item.id === id);
                if (!plan) setTab("home");
                else
                  openNeed({
                    kind: "sealed-plan",
                    title: plan.title,
                    detail: "",
                    employeeId: plan.employeeId,
                    threadId: plan.threadId,
                    targetId: plan.id,
                    key: "sealed-plan:" + plan.id,
                    priority: "normal",
                  });
              }}
              onMeeting={(id) => navigate({ tab: "meetings", selected: "", thread: "", meetingId: id })}
            />
          )}
          {tab === "departments" && section === "business" && (
            <BusinessBrief
              snapshot={snapshot}
              refresh={refresh}
              role={memberRole}
              onWork={(task) => openWork(task, "work")}
              onHire={(role) => {
                setRequestedHireRole(role ?? "");
                setTab("employees");
              }}
              onEmployee={(employee) => {
                if (employee.state === "onboarding") {
                  setResumeHire(employee.id);
                  setTab("employees");
                } else {
                  const thread = d.threads.find(
                    (t) => t.employeeId === employee.id && (t.scope ?? "employee") === "employee",
                  );
                  if (thread) openConversation(employee.id, thread.id);
                }
              }}
            />
          )}
          {tab === "departments" && section === "budgets" && !snapshot.capabilities.signupCompany && (
            <Budgets
              open
              budgets={d.budgets}
              labels={d.budgetLabels}
              departments={d.departments}
              employees={d.employees}
              spend={d.spend}
              busy={busy}
              run={run}
            />
          )}
          {tab === "departments" && section === "usage" && !snapshot.capabilities.signupCompany && (
            <Usage
              role={memberRole}
              onBilling={() => openHub("billing")}
              employees={d.employees}
              onOpenWork={async (id) => {
                const result = await api<{ task: Work }>(`/company/tasks/${id}`);
                await refresh();
                openWork(result.task);
              }}
            />
          )}
          {tab === "departments" && section === "documents" && <Documents snapshot={snapshot} role={memberRole} />}
          {tab === "departments" && section === "billing" && !snapshot.capabilities.signupCompany && (
            <Suspense fallback={<p role="status">Loading billing…</p>}>
              <Billing role={memberRole} onUsage={() => openHub("usage")} />
            </Suspense>
          )}
          {tab === "departments" && section === "progress" && (
            <Progress
              onBusiness={() => openHub("business")}
              onUsage={() => openHub("usage")}
              onOpenWork={async (id) => {
                const result = await api<{ task: Work }>(`/company/tasks/${id}`);
                await refresh();
                openWork(result.task, "work");
              }}
            />
          )}
          {tab === "departments" && section === "memory" && (
            <Memory
              snapshot={snapshot}
              role={memberRole}
              initialId={route.memoryId}
              initialWorkId={route.memoryWorkId}
              initialMeetingId={route.memoryMeetingId}
              refresh={refresh}
              onOpenWork={openWork}
              onOpenMeeting={(id) => navigate({ tab: "meetings", selected: "", thread: "", meetingId: id })}
            />
          )}
          {tab === "departments" && section === "schedules" && (
            <Schedules
              key={route.repeatWorkId || "schedules"}
              initialTaskId={route.repeatWorkId}
              onReviewSchedule={(id) => navigate({ ...routeRef.current, repeatWorkId: undefined, noticeTarget: id })}
              initialId={route.noticeTarget}
              snapshot={snapshot}
              role={memberRole}
              refresh={refresh}
              onOpenWork={openWork}
              onSources={() => openHub("business")}
            />
          )}
          {tab === "departments" && section === "members" && (
            <Members
              open
              role={memberRole}
              version={d.cursor ?? 0}
              busy={busy}
              run={run}
              signupCompany={snapshot.capabilities.signupCompany}
              signupInvites={snapshot.capabilities.signupInvites}
            />
          )}
          {tab === "departments" && section === "integrations" && !snapshot.capabilities.signupCompany && (
            <Integrations
              role={memberRole}
              open
              integrations={snapshot.capabilities.integrations ?? []}
              refresh={refresh}
              snapshot={snapshot}
              run={run}
            />
          )}
          {tab === "departments" && section === "audit" && <Audit open role={memberRole} version={d.cursor ?? 0} />}
          {tab === "departments" && section === "companies" && (
            <Companies
              canCreate={!snapshot.capabilities.signupCompany}
              canSignup={canSignup}
              expanded
              role={memberRole}
              version={d.cursor ?? 0}
              workControl={d.workControl}
              onWorkControl={(control) => {
                snapshotRequest.current++;
                setSnapshot((previous) =>
                  previous && (!previous.data.workControl || control.version >= previous.data.workControl.version)
                    ? { ...previous, data: { ...previous.data, workControl: control } }
                    : previous,
                );
              }}
            />
          )}
          {tab === "departments" && section === "departments" && (
            <>
              <p className="co-muted">
                Department context is shared by that department’s employees. Employee responsibilities, private notes
                and chats stay with each employee. Use People for guided hiring; the controls below manage saved
                departments and exact context versions.
              </p>
              <div className="co-columns">
                <section>
                  <h2>Departments</h2>
                  {d.departments.map((x) => (
                    <button
                      className="co-list"
                      key={x.id}
                      onClick={() => {
                        setDepartment(x.id);
                      }}
                    >
                      <b>{x.name}</b>
                      <span>{x.knowledge ? "Approved knowledge" : "Onboarding needed"}</span>
                    </button>
                  ))}
                  {canManage ? (
                    <form
                      onSubmit={form(async () => {
                        await run("department.create", { name: departmentName });
                        setDepartmentName("");
                      })}
                    >
                      <label>
                        New department
                        <input required value={departmentName} onChange={(e) => setDepartmentName(e.target.value)} />
                      </label>
                      <Submit busy={busy}>Create department</Submit>
                    </form>
                  ) : (
                    <p className="co-muted">An owner creates departments and edits shared facts.</p>
                  )}
                </section>
                <section>
                  <h2>{dept?.name || "Select a department"}</h2>
                  {dept && !guide && (
                    <p>
                      {canManage ? "Hire its first employee" : "Ask an owner to hire its first employee"} to begin
                      department onboarding.
                    </p>
                  )}
                  {dept && deptRole && (
                    <>
                      <p className="co-muted">
                        {guide?.name} guides onboarding. {canWork ? "You can approve" : "An approver or owner approves"}{" "}
                        the knowledge inherited by later hires.
                      </p>
                      <ContextEditor
                        snapshot={snapshot}
                        departmentId={dept.id}
                        fields={deptRole.onboardingFields.map((id) => ({
                          id,
                          help: deptRole.onboarding?.help[id],
                          optional: deptRole.onboarding?.optional?.includes(id),
                        }))}
                        drafter={guide}
                        busy={busy}
                        run={run}
                        refresh={refresh}
                      />
                    </>
                  )}
                </section>
              </div>
              {/* Company-wide facts every employee inherits, whatever their role (real-use batch, 2026-10-20). */}
              <section className="co-company-facts" aria-label="Company facts">
                <h2>Company facts</h2>
                <p className="co-muted">
                  What every employee may rely on, whatever their department. Approved facts go into every employee’s
                  context; drafts change nothing until an approver or owner approves them.
                </p>
                <ContextEditor
                  snapshot={snapshot}
                  departmentId={null}
                  fields={d.companyFields ?? []}
                  drafter={d.employees.find((e) => e.state === "active") ?? d.employees[0]}
                  busy={busy}
                  run={run}
                  refresh={refresh}
                />
              </section>
            </>
          )}
          {tab === "employees" && (
            <>
              {/* The team first, hiring below it; while a hire is unfinished, finishing it comes first (UX audit,
                  2026-10-20). */}
              {!hiring && teamCards}
              {hireGuide}
              {hiring && teamCards}
              {canManage && (
                <section>
                  <details>
                    <summary>Advanced: hire without the guide</summary>
                    <form
                      onSubmit={form(async () => {
                        await run("employee.hire", {
                          name: newName,
                          roleId: role || d.roles.filter(hireable).find((r) => !r.unavailableReason)?.id,
                          departmentId: department,
                          responsibility,
                        });
                        setNewName("");
                        setResponsibility("");
                      })}
                    >
                      <label>
                        Name
                        <input required value={newName} onChange={(e) => setNewName(e.target.value)} />
                      </label>
                      <label>
                        Role
                        <select
                          value={role || d.roles.filter(hireable).find((r) => !r.unavailableReason)?.id}
                          onChange={(e) => setRole(e.target.value)}
                        >
                          {d.roles.filter(hireable).map((r) => (
                            <option value={r.id} key={r.id} disabled={!!r.unavailableReason}>
                              {r.name}
                              {r.unavailableReason ? " - unavailable on this install" : ""}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Department
                        <select required value={department} onChange={(e) => setDepartment(e.target.value)}>
                          <option value="">Choose department</option>
                          {d.departments.map((x) => (
                            <option value={x.id} key={x.id}>
                              {x.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Responsibility
                        <textarea
                          required
                          value={responsibility}
                          onChange={(e) => setResponsibility(e.target.value)}
                          placeholder="What should this employee focus on?"
                        />
                      </label>
                      <Submit busy={busy}>Hire employee</Submit>
                    </form>
                  </details>
                </section>
              )}
            </>
          )}
          {tab === "plans" && (
            <div className="co-columns">
              <section>
                <h2>CEO delegation</h2>
                {panels(d.roles, "plan-guidance").map(({ roleId, Panel }) => (
                  <Panel key={roleId} />
                ))}
                {!canWork ? (
                  <p className="co-muted">
                    An approver or owner prepares and approves plans. You can read company plans below.
                  </p>
                ) : ceos.length === 0 ? (
                  needsCeo("A CEO proposes company work for your approval. Hire and onboard one to start.")
                ) : (
                  <form
                    aria-label="Propose company plan"
                    onSubmit={form(async () => {
                      const created = (await run("plan.create", {
                        employeeId: ceos[0].id,
                        body: planText,
                        tasks: planTasks,
                        budget: Math.max(22000, planTasks.length * 22000),
                      })) as { id: string } | undefined;
                      // An unanswered knock is not a receipt. Keep the draft until its save is confirmed.
                      if (!created?.id) return;
                      setPlanTasks([]);
                      setPlanText("");
                    })}
                  >
                    <label>
                      Objective
                      <textarea
                        required
                        disabled={busy}
                        value={planText}
                        onChange={(e) => setPlanText(e.target.value)}
                      />
                    </label>
                    {planTasks.length === 0 && (
                      <button
                        type="button"
                        className="co-primary"
                        disabled={busy || !planText.trim()}
                        onClick={() =>
                          void (async () => {
                            const target = d.threads.find(
                              (t) => t.employeeId === ceos[0].id && (t.scope ?? "employee") === "employee",
                            );
                            if (!target) return;
                            const work = (await run("task.create", {
                              employeeId: ceos[0].id,
                              threadId: target.id,
                              skill: "company-plan",
                              body: planText,
                            })) as Work | undefined;
                            if (work?.id) openWork(work);
                          })()
                        }
                      >
                        Ask CEO to draft tasks
                      </button>
                    )}
                    {planTasks.map((task, index) => (
                      <fieldset key={index} disabled={busy}>
                        <legend>Task {index + 1}</legend>
                        <label>
                          Assignee
                          <select
                            required
                            value={task.employeeId}
                            onChange={(e) => {
                              const tasks = [...planTasks];
                              tasks[index] = {
                                ...task,
                                employeeId: e.target.value,
                                threadId:
                                  d.threads.find(
                                    (t) => t.employeeId === e.target.value && (t.scope ?? "employee") === "employee",
                                  )?.id || "",
                                skill: "chat",
                              };
                              setPlanTasks(tasks);
                            }}
                          >
                            <option value="">Choose employee</option>
                            {d.employees
                              .filter((e) => e.state === "active" && e.id !== ceos[0].id)
                              .map((e) => (
                                <option key={e.id} value={e.id}>
                                  {e.name}
                                </option>
                              ))}
                          </select>
                        </label>
                        <label>
                          Task and acceptance criteria
                          <textarea
                            required
                            value={task.input}
                            onChange={(e) =>
                              setPlanTasks(planTasks.map((t, i) => (i === index ? { ...t, input: e.target.value } : t)))
                            }
                          />
                        </label>
                        {index > 0 && (
                          <label className="co-check">
                            <input
                              type="checkbox"
                              checked={task.dependsOn.includes(index - 1)}
                              onChange={(e) =>
                                setPlanTasks(
                                  planTasks.map((t, i) =>
                                    i === index ? { ...t, dependsOn: e.target.checked ? [index - 1] : [] } : t,
                                  ),
                                )
                              }
                            />
                            Wait for previous task
                          </label>
                        )}
                        <button
                          type="button"
                          aria-label={"Remove task " + (index + 1)}
                          onClick={() =>
                            setPlanTasks((tasks) =>
                              tasks
                                .filter((_, taskIndex) => taskIndex !== index)
                                .map((remaining) => ({
                                  ...remaining,
                                  dependsOn: remaining.dependsOn
                                    .filter((dependency) => dependency !== index)
                                    .map((dependency) => (dependency > index ? dependency - 1 : dependency)),
                                })),
                            )
                          }
                        >
                          Remove task
                        </button>
                      </fieldset>
                    ))}
                    {planTasks.length === 0 && (
                      <p className="co-muted">
                        Ask the coordinator for a draft, or add tasks yourself. Drafting starts only after you review
                        and authorize its model job.
                      </p>
                    )}
                    {planTasks.length > 0 && (
                      <p className="co-muted">
                        Shared ceiling: {(planTasks.length * 22000).toLocaleString()} planning tokens. Approval allows
                        seven days for this work. Each measured job needs separate authorization.
                      </p>
                    )}
                    <button
                      type="button"
                      disabled={busy || planTasks.length >= 4}
                      onClick={() =>
                        setPlanTasks([
                          ...planTasks,
                          { employeeId: "", threadId: "", skill: "chat", input: "", evidence: [], dependsOn: [] },
                        ])
                      }
                    >
                      Add task
                    </button>
                    <Submit busy={busy || planTasks.length === 0 || !planText.trim()}>Propose plan</Submit>
                  </form>
                )}
              </section>
              <section>
                <h2>Company plans</h2>
                {route.planId && !d.plans.some((p) => p.id === route.planId) && (
                  <p role="alert">This plan is unavailable in this company. Choose a current plan below.</p>
                )}
                {d.plans.map((p) => (
                  <article
                    key={p.id}
                    id={`co-plans-${p.id}`}
                    tabIndex={-1}
                    className={`co-card${route.planId === p.id ? " co-notice-target" : ""}`}
                    data-plan-id={p.id}
                  >
                    <b>{p.objective}</b>
                    <p>
                      {humanize(p.state)} · shared ceiling {p.budget.toLocaleString()} tokens
                    </p>
                    <p className="co-muted">
                      {p.state === "proposed"
                        ? "Approval expires"
                        : p.state === "completed"
                          ? "Original deadline"
                          : "Execution deadline"}
                      : {new Date(p.deadline).toLocaleString()}
                      {p.state === "proposed" && p.executionHours
                        ? ` · ${p.executionHours / 24} days to perform the approved work`
                        : ""}
                      .
                    </p>
                    {p.source && (
                      <p className="co-muted">
                        Based on an approved coordinator proposal.
                        {p.state !== "completed" &&
                          p.state !== "canceled" &&
                          " Revoking that proposal stops new or pending execution."}
                      </p>
                    )}
                    {p.tasks.map((t, i) => {
                      const work = d.tasks.find((task) => task.id === p.taskIds[i]);
                      return (
                        <div key={i} className="co-plan-task">
                          <p>
                            <b>
                              {i + 1}. {d.employees.find((e) => e.id === t.employeeId)?.name}
                            </b>
                            : {t.input}
                          </p>
                          {t.dependsOn.length > 0 && (
                            <small>
                              After approved completion of {t.dependsOn.map((n) => `task ${n + 1}`).join(", ")}. Its
                              approved results will be included.
                            </small>
                          )}
                          {work && (
                            <button onClick={() => openWork(work)}>
                              Open task {i + 1} · {taskState(workState(snapshot, work))}
                            </button>
                          )}
                        </div>
                      );
                    })}
                    {canWork && p.state === "proposed" && (
                      <button
                        disabled={busy || Date.parse(p.deadline) <= Date.now()}
                        onClick={() =>
                          void run("plan.approve", { id: p.id, expectedVersion: p.version, digest: p.digest })
                        }
                      >
                        Approve exact plan
                      </button>
                    )}
                    {canWork && !["completed", "canceled"].includes(p.state) && (
                      <button onClick={() => void run("plan.cancel", { id: p.id, expectedVersion: p.version })}>
                        Cancel plan and pending work
                      </button>
                    )}
                  </article>
                ))}
              </section>
            </div>
          )}
          {tab === "meetings" && (
            <div className="co-columns">
              <section>
                <h2>New meeting</h2>
                <p className="co-muted">
                  Only selected approved evidence and the shared meeting transcript reach participants.
                </p>
                {!canWork ? (
                  <p className="co-muted">
                    An approver or owner manages meetings. You can read saved meeting records below.
                  </p>
                ) : ceos.length === 0 ? (
                  needsCeo("A CEO chairs every meeting. Hire and onboard one to hold the first.")
                ) : (
                  <form
                    aria-label="Prepare company meeting"
                    onSubmit={form(async () => {
                      const created = (await run("meeting.create", {
                        name: meetingTitle,
                        body: agenda,
                        participants,
                        chairId: chair,
                        evidence,
                        budget: 50000,
                      })) as { id: string } | undefined;
                      if (!created?.id) return;
                      setMeetingTitle("");
                      setAgenda("");
                    })}
                  >
                    <label>
                      Title
                      <input
                        required
                        disabled={busy}
                        value={meetingTitle}
                        onChange={(e) => setMeetingTitle(e.target.value)}
                      />
                    </label>
                    <label>
                      Agenda
                      <textarea required disabled={busy} value={agenda} onChange={(e) => setAgenda(e.target.value)} />
                    </label>
                    <fieldset disabled={busy}>
                      <legend>Participants</legend>
                      {d.employees
                        .filter((e) => e.state === "active")
                        .map((e) => (
                          <label className="co-check" key={e.id}>
                            <input
                              type="checkbox"
                              checked={participants.includes(e.id)}
                              onChange={(event) =>
                                setParticipants(
                                  event.target.checked
                                    ? [...participants, e.id]
                                    : participants.filter((id) => id !== e.id),
                                )
                              }
                            />
                            {e.name}
                          </label>
                        ))}
                    </fieldset>
                    <label>
                      Chair
                      <select
                        required
                        disabled={busy || ceos.length === 0}
                        value={chair}
                        onChange={(e) => setChair(e.target.value)}
                      >
                        <option value="">{ceos.length ? "Choose the CEO who chairs" : "No CEO hired yet"}</option>
                        {ceos
                          .filter((e) => participants.includes(e.id))
                          .map((e) => (
                            <option key={e.id} value={e.id}>
                              {e.name}
                            </option>
                          ))}
                      </select>
                    </label>
                    {chooseEvidence}
                    <Submit busy={busy}>Prepare meeting</Submit>
                  </form>
                )}
              </section>
              <section>
                <h2>Meeting record</h2>
                {route.meetingId && !d.meetings.some((m) => m.id === route.meetingId) && (
                  <p role="alert">This meeting is unavailable in this company. Choose a current meeting below.</p>
                )}
                {d.meetings.length === 0 && <p className="co-muted">No meetings yet.</p>}
                {d.meetings.map((m) => (
                  <article
                    className={`co-card${route.meetingId === m.id ? " co-notice-target" : ""}`}
                    key={m.id}
                    id={`co-meetings-${m.id}`}
                    data-meeting-id={m.id}
                    tabIndex={-1}
                  >
                    <h3>{m.title}</h3>
                    <p>{m.agenda}</p>
                    <p>
                      {m.state === "outcome_proposed"
                        ? "Ready for minutes"
                        : m.state === "awaiting_owner"
                          ? "Minutes need approval"
                          : m.state === "closed"
                            ? "Minutes accepted"
                            : humanize(m.state)}{" "}
                      · {m.turns.length}/{m.participants.length * 2} turns
                    </p>
                    {m.turns.map((t) => (
                      <details key={t.taskId}>
                        <summary>{d.employees.find((e) => e.id === t.employeeId)?.name}</summary>
                        <pre>{t.body}</pre>
                      </details>
                    ))}
                    {canWork && (
                      <div className="co-actions">
                        {m.state === "draft" && (
                          <button onClick={() => void run("meeting.start", { id: m.id, expectedVersion: m.version })}>
                            Approve discussion and start
                          </button>
                        )}
                        {m.state === "in_progress" && (
                          <button onClick={() => void run("meeting.pause", { id: m.id, expectedVersion: m.version })}>
                            Pause
                          </button>
                        )}
                        {m.state === "paused" && (
                          <button onClick={() => void run("meeting.next", { id: m.id, expectedVersion: m.version })}>
                            Resume
                          </button>
                        )}
                        {!["closed", "canceled"].includes(m.state) && (
                          <button onClick={() => void run("meeting.cancel", { id: m.id, expectedVersion: m.version })}>
                            Cancel meeting
                          </button>
                        )}
                      </div>
                    )}
                    {canWork && m.state === "outcome_proposed" && (
                      <form
                        onSubmit={form(async () => {
                          await run("meeting.outcome", { id: m.id, expectedVersion: m.version, body: outcome[m.id] });
                        })}
                      >
                        <label>
                          Decisions, dissent and proposed follow-up
                          <textarea
                            required
                            value={outcome[m.id] || ""}
                            onChange={(e) => setOutcome({ ...outcome, [m.id]: e.target.value })}
                          />
                        </label>
                        <Submit busy={busy}>Propose minutes</Submit>
                      </form>
                    )}
                    {m.outcome && <pre>{m.outcome}</pre>}
                    {canManage && m.state === "closed" && (
                      <button
                        onClick={() =>
                          navigate({
                            tab: "departments",
                            section: "memory",
                            selected: "",
                            thread: "",
                            memoryMeetingId: m.id,
                          })
                        }
                      >
                        Remember a decision
                      </button>
                    )}
                    {canWork && m.state === "awaiting_owner" && (
                      <button
                        onClick={() =>
                          void run("meeting.close", { id: m.id, expectedVersion: m.version, digest: m.outcomeDigest })
                        }
                      >
                        Accept minutes and close
                      </button>
                    )}
                  </article>
                ))}
              </section>
            </div>
          )}
        </div>
      </main>
      {docked && (
        <div className="fe-cockpit-dock">
          <div
            className="fe-cockpit-resize"
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize work queue"
            aria-valuemin={240}
            aria-valuemax={480}
            aria-valuenow={cockpitWidth}
            tabIndex={0}
            title="Drag to resize · double-click to reset"
            onPointerDown={(event) => {
              if (event.button !== 0) return;
              drag.current = { x: event.clientX, width: cockpitWidth };
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={(event) => {
              if (drag.current) resizeCockpit(drag.current.width + drag.current.x - event.clientX);
            }}
            onPointerUp={() => {
              drag.current = null;
            }}
            onPointerCancel={() => {
              drag.current = null;
            }}
            onDoubleClick={() => resizeCockpit(320)}
            onKeyDown={(event) => {
              const next =
                event.key === "ArrowLeft"
                  ? cockpitWidth + 24
                  : event.key === "ArrowRight"
                    ? cockpitWidth - 24
                    : event.key === "Home"
                      ? 240
                      : event.key === "End"
                        ? 480
                        : null;
              if (next === null) return;
              event.preventDefault();
              resizeCockpit(next);
            }}
          />
          {cockpit}
        </div>
      )}
      {help && <ShortcutHelp onClose={() => setHelp(false)} />}
      {tools && (
        <WorkspaceTools
          snapshot={snapshot}
          sections={hubSections.filter(
            ([key]) => !(snapshot.capabilities.signupCompany && customerHidden.includes(key)),
          )}
          onSection={(key) => openHub(key as HubSection)}
          onPlace={(place: ToolPlace) =>
            place === "work"
              ? navigate({ tab: "company", selected: "", thread: "", mode: "work" })
              : place === "home" && tab === "home" && deskAvailable
                ? showHomeView("chat")
                : setTab(place)
          }
          onEmployee={(person, destination) => employeeDestination(person, destination)}
          onWork={(task) => openWork(task)}
          onShortcuts={() => setHelp(true)}
          extra={[
            {
              id: "desk-style",
              label: stream ? "Use the classic desk" : "Try the new desk",
              words: "layout redesign stream classic look appearance sidebar",
              run: () => {
                const next = stream ? "classic" : "stream";
                savePreference("desk-style", next);
                setDeskStyle(next);
              },
            },
            {
              id: "queue",
              label: "Work queue",
              words: "queue up next needs you drafts reorder",
              run: () => (roomy && !stream ? showCockpit(true) : setSheet(true)),
            },
          ]}
          onClose={() => setTools(false)}
        />
      )}
      {!docked && sheet && (
        <Modal label="Work queue" className="co-queue-drawer" onClose={() => setSheet(false)}>
          {cockpit}
        </Modal>
      )}
    </div>
  );
}
