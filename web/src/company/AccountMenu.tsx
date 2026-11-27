import { useEffect, useRef, useState } from "react";
import { ChevronUp, Keyboard, LogOut, Monitor, Moon, Sun } from "lucide-react";
import type { ThemeChoice } from "../lib/api";
import { humanize } from "./labels";

const themes: [ThemeChoice, string, typeof Sun][] = [
  ["system", "System", Monitor],
  ["light", "Light", Sun],
  ["dark", "Dark", Moon],
];

// The account menu at the foot of the team list (docs/adr/0197): who is signed in, the theme, shortcuts and sign out.
export function AccountMenu({
  login,
  role,
  theme,
  onTheme,
  onShortcuts,
  onSignOut,
}: {
  login?: string;
  role?: string;
  theme: ThemeChoice;
  onTheme: (theme: ThemeChoice) => void;
  onShortcuts: () => void;
  onSignOut?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  const who = humanize(role || "owner");
  return (
    <div className="co-account" ref={root}>
      {open && (
        <div className="co-account-panel" role="group" aria-label="Account">
          <p className="co-account-who">
            <b>{who}</b>
            {login && <small>{login}</small>}
          </p>
          <div className="co-account-theme" role="group" aria-label="Theme">
            {themes.map(([value, label, Icon]) => (
              <button
                key={value}
                aria-label={"Theme: " + label}
                aria-pressed={theme === value}
                onClick={() => onTheme(value)}
              >
                <Icon size={14} aria-hidden="true" /> {label}
              </button>
            ))}
          </div>
          <button
            className="co-account-item"
            onClick={() => {
              setOpen(false);
              onShortcuts();
            }}
          >
            <Keyboard size={15} aria-hidden="true" /> Keyboard shortcuts
          </button>
          {onSignOut && (
            <button className="co-account-item" onClick={onSignOut}>
              <LogOut size={15} aria-hidden="true" /> Sign out
            </button>
          )}
        </div>
      )}
      <button
        ref={button}
        className="co-account-button"
        aria-expanded={open}
        aria-label={"Account: " + who}
        onClick={() => setOpen(!open)}
      >
        <span className="co-account-initial" aria-hidden="true">
          {(login || who).slice(0, 1).toUpperCase()}
        </span>
        <span className="co-account-text">
          <b>{who}</b>
          <small>Theme: {themes.find(([value]) => value === theme)?.[1]}</small>
        </span>
        <ChevronUp size={15} aria-hidden="true" />
      </button>
    </div>
  );
}
