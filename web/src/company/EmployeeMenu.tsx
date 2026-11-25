import {
  ArrowDown,
  ArrowUp,
  CalendarClock,
  Check,
  ClipboardList,
  LayoutDashboard,
  ListOrdered,
  MessageSquareText,
  Settings,
  SlidersHorizontal,
} from "lucide-react";
import type { Employee } from "./api";
import { Modal } from "./Modal";
import { useWorkspacePreference } from "./workspacePreferences";

const destinations = {
  work: { label: "My work", icon: ClipboardList, pinned: true },
  dashboard: { label: "Dashboard", icon: LayoutDashboard, pinned: true },
  settings: { label: "Role settings", icon: Settings, pinned: true },
  review: { label: "Needs review", icon: ClipboardList, pinned: false },
  next: { label: "Up next", icon: ListOrdered, pinned: false },
  done: { label: "Results", icon: Check, pinned: false },
  schedules: { label: "Shift schedule", icon: CalendarClock, pinned: false },
};
export type EmployeeDestination = keyof typeof destinations | "chat";
type Shortcut = { id: keyof typeof destinations; visible: boolean };
const defaults = (Object.keys(destinations) as (keyof typeof destinations)[]).map((id) => ({
  id,
  visible: destinations[id].pinned,
}));

export function EmployeeMenu({
  employee,
  active,
  hidden,
  onNavigate,
  customize,
  onCustomize,
}: {
  employee: Employee;
  active?: EmployeeDestination;
  hidden: boolean;
  onNavigate: (destination: EmployeeDestination) => void;
  customize: boolean;
  onCustomize: (open: boolean) => void;
}) {
  const [saved, save] = useWorkspacePreference<Shortcut[]>(`menu:${employee.id}`, defaults);
  const order = [
    ...saved.filter(({ id }) => Object.hasOwn(destinations, id)),
    ...defaults.filter(({ id }) => !saved.some((item) => item.id === id)),
  ];
  function move(index: number, step: number) {
    const next = [...order];
    next.splice(index + step, 0, ...next.splice(index, 1));
    save(next);
  }
  return (
    <>
      <nav
        className="co-employee-menu"
        id={`co-menu-${employee.id}`}
        aria-label={`${employee.name}’s workspace`}
        hidden={hidden}
      >
        <button type="button" aria-current={active === "chat" ? "page" : undefined} onClick={() => onNavigate("chat")}>
          <MessageSquareText size={14} /> Conversation
        </button>
        {order
          .filter(({ visible }) => visible)
          .map(({ id }) => {
            const { icon: Icon, label } = destinations[id];
            return (
              <button
                key={id}
                type="button"
                aria-current={active === id ? "page" : undefined}
                onClick={() => onNavigate(id)}
              >
                <Icon size={14} /> {label}
              </button>
            );
          })}
        <button type="button" className="co-employee-customize" onClick={() => onCustomize(true)}>
          <SlidersHorizontal size={14} /> Customize menu
        </button>
      </nav>
      {customize && (
        <Modal
          className="co-menu-dialog"
          label={`Customize ${employee.name}’s menu`}
          onClose={() => onCustomize(false)}
        >
          <section className="co-menu-settings">
            <h2>{employee.name}’s menu</h2>
            <p>Conversation stays first. Choose which shortcuts to show and in what order.</p>
            <ul>
              {order.map(({ id, visible }, index) => {
                const { label, icon: Icon } = destinations[id];
                return (
                  <li key={id}>
                    <label>
                      <input
                        type="checkbox"
                        checked={visible}
                        onChange={(event) =>
                          save(
                            order.map((item) => (item.id === id ? { ...item, visible: event.target.checked } : item)),
                          )
                        }
                      />
                      <Icon size={15} /> {label}
                    </label>
                    <button aria-label={`Move ${label} up`} disabled={index === 0} onClick={() => move(index, -1)}>
                      <ArrowUp size={14} />
                    </button>
                    <button
                      aria-label={`Move ${label} down`}
                      disabled={index === order.length - 1}
                      onClick={() => move(index, 1)}
                    >
                      <ArrowDown size={14} />
                    </button>
                    <button
                      onClick={() => {
                        onCustomize(false);
                        onNavigate(id);
                      }}
                    >
                      Open <span className="co-hidden-label">{label}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <footer>
              <button onClick={() => save(defaults)}>Restore defaults</button>
              <button className="co-primary" data-autofocus onClick={() => onCustomize(false)}>
                Done
              </button>
            </footer>
          </section>
        </Modal>
      )}
    </>
  );
}
