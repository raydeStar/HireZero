import { useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import type { Employee, Snapshot, Work } from "./api";
import { workTitle } from "./Cockpit";
import { EmployeeAvatar } from "./EmployeeAvatar";
import { shortId } from "./labels";
import { Modal } from "./Modal";

export type ToolPlace = "home" | "company" | "work" | "dashboard" | "employees" | "plans" | "meetings";
type Tool = {
  id: string;
  group: string;
  label: string;
  hint?: string;
  words?: string;
  employee?: Employee;
  run: () => void;
};

// Words people may type for a section that its name does not contain.
const sectionWords: Record<string, string> = {
  inbox: "notices notifications bell messages",
  business: "wiki brief company knowledge about",
  documents: "wiki files uploads drive",
  memory: "wiki lessons vetoes feedback remembered",
  schedules: "recurring shifts schedule repeat rounds",
  today: "agenda day",
  departments: "teams org structure",
  budgets: "spend limits money allowance",
  usage: "tokens cost model spend",
  billing: "payment invoice plan subscription",
  progress: "goals outcomes cost reconciliation",
  members: "people access invitations invite users roles",
  integrations: "connections connect accounts apps",
  audit: "log history record",
  companies: "switch company administration",
};

// Workspace tools (docs/adr/0197, step 4): one panel that reaches every screen in the app, searchable, opened with
// Ctrl+K or the top bar. Typing also finds employees and work by title or short ID (HZ-104).
export function WorkspaceTools({
  snapshot,
  sections,
  onSection,
  onPlace,
  onEmployee,
  onWork,
  onShortcuts,
  extra = [],
  onClose,
}: {
  snapshot: Snapshot;
  sections: readonly (readonly [string, string])[];
  onSection: (section: string) => void;
  onPlace: (place: ToolPlace) => void;
  onEmployee: (employee: Employee, destination: "chat" | "dashboard" | "settings") => void;
  onWork: (task: Work) => void;
  onShortcuts: () => void;
  // Further entries the workspace offers here, such as switching the desk's layout.
  extra?: { id: string; label: string; words?: string; run: () => void }[];
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const d = snapshot.data;
  const tools = useMemo<Tool[]>(() => {
    const go = (id: ToolPlace, label: string, words = ""): Tool => ({
      id: "place:" + id,
      group: "Go to",
      label,
      words,
      run: () => onPlace(id),
    });
    return [
      go("home", "Company Desk", "home morning today brief"),
      go("company", "Company chat", "conversation company notes"),
      go("work", "Team work", "queue tasks board"),
      go("dashboard", "Dashboard", "scorecard numbers metrics kpi"),
      go("employees", "People", "team hire employee onboarding retire"),
      go("plans", "Plans", "delegation outcomes"),
      go("meetings", "Meetings", "board meeting"),
      ...sections.map(([key, label]): Tool => ({
        id: "section:" + key,
        group: "Workspace tools",
        label,
        words: sectionWords[key] ?? "",
        run: () => onSection(key),
      })),
      { id: "shortcuts", group: "Workspace tools", label: "Keyboard shortcuts", words: "keys help", run: onShortcuts },
      ...extra.map((tool): Tool => ({ ...tool, group: "Workspace tools" })),
      ...d.employees
        .filter((e) => e.state !== "retired")
        .flatMap((e): Tool[] => [
          {
            id: "employee:" + e.id,
            group: "Team",
            label: e.name,
            hint: "Conversation",
            employee: e,
            run: () => onEmployee(e, "chat"),
          },
          {
            id: "employee-dashboard:" + e.id,
            group: "Team",
            label: e.name + " · Dashboard",
            words: "numbers goal ladder",
            employee: e,
            run: () => onEmployee(e, "dashboard"),
          },
          {
            id: "employee-settings:" + e.id,
            group: "Team",
            label: e.name + " · My role",
            words: "model schedule retire",
            employee: e,
            run: () => onEmployee(e, "settings"),
          },
        ]),
    ];
  }, [d.employees, sections, onEmployee, onPlace, onSection, onShortcuts, extra]);
  const needle = query.trim().toLowerCase();
  const shown = needle
    ? [
        ...tools.filter((tool) => (tool.label + " " + (tool.words ?? "")).toLowerCase().includes(needle)),
        ...d.tasks
          .filter(
            (t) =>
              (t.kind ?? "work") === "work" &&
              (shortId(t).toLowerCase() === needle ||
                workTitle(snapshot, t).toLowerCase().includes(needle) ||
                (needle.startsWith("hz-") && shortId(t).toLowerCase().startsWith(needle))),
          )
          .slice(-8)
          .reverse()
          .map((t): Tool => ({
            id: "task:" + t.id,
            group: "Work",
            label: workTitle(snapshot, t),
            hint: shortId(t),
            run: () => onWork(t),
          })),
      ]
    : // Before typing, each employee shows once; their dashboard and settings appear when searched for.
      tools.filter((tool) => tool.group !== "Team" || tool.hint === "Conversation");
  const current = Math.min(active, Math.max(shown.length - 1, 0));
  const choose = (tool: Tool | undefined) => {
    if (!tool) return;
    onClose();
    tool.run();
  };
  const groups = [...new Set(shown.map((tool) => tool.group))];
  return (
    <Modal label="Workspace tools" className="co-dialog-layer co-tools-layer" onClose={onClose}>
      <section className="co-dialog co-tools">
        <header>
          <Search size={16} aria-hidden="true" />
          <input
            data-autofocus
            type="search"
            aria-label="Search the workspace"
            placeholder="Search screens, people and work"
            value={query}
            aria-controls="co-tools-list"
            aria-activedescendant={shown[current] ? "co-tool-" + current : undefined}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault();
                const next = (current + (event.key === "ArrowDown" ? 1 : -1) + shown.length) % (shown.length || 1);
                setActive(next);
                document.getElementById("co-tool-" + next)?.scrollIntoView({ block: "nearest" });
              } else if (event.key === "Enter") {
                event.preventDefault();
                choose(shown[current]);
              }
            }}
          />
          <kbd>Esc</kbd>
          <button className="fe-icon-button" aria-label="Close workspace tools" onClick={onClose}>
            <X size={16} />
          </button>
        </header>
        <div id="co-tools-list" className="co-tools-list" role="listbox" aria-label="Workspace tools">
          {!shown.length && <p className="co-muted">Nothing matches “{query.trim()}”.</p>}
          {groups.map((group) => (
            <div key={group} role="group" aria-label={group}>
              <h3>{group}</h3>
              {shown.map((tool, index) =>
                tool.group !== group ? null : (
                  <button
                    key={tool.id}
                    id={"co-tool-" + index}
                    role="option"
                    aria-selected={index === current}
                    className="co-tool"
                    data-tool={tool.id}
                    onMouseMove={() => index !== current && setActive(index)}
                    onClick={() => choose(tool)}
                  >
                    {tool.employee && <EmployeeAvatar name={tool.employee.name} roleId={tool.employee.roleId} />}
                    <span>{tool.label}</span>
                    {tool.hint && <small>{tool.hint}</small>}
                  </button>
                ),
              )}
            </div>
          ))}
        </div>
      </section>
    </Modal>
  );
}
