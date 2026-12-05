import { ChevronDown, ChevronUp } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

const foldEvent = "hirezero:fold";

// Long output stays readable without taking over the conversation (owner feedback, 2026-11-06): a long reply shows its
// first lines and Show all; Collapse all and Expand all in the desk reach every fold at once.
export function Fold({
  children,
  long,
  initiallyOpen = !long,
}: {
  children: ReactNode;
  long: boolean;
  initiallyOpen?: boolean;
}) {
  const [open, setOpen] = useState(initiallyOpen);
  useFoldAll(long, setOpen);
  if (!long) return <>{children}</>;
  return (
    <div className={"co-fold" + (open ? " open" : "")}>
      <div className="co-fold-body">{children}</div>
      <button type="button" className="co-fold-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? <ChevronUp size={15} aria-hidden="true" /> : <ChevronDown size={15} aria-hidden="true" />}
        {open ? "Show less" : "Show all"}
      </button>
    </div>
  );
}

// Lets other long blocks in the thread (a job's draft) follow Collapse all and Expand all.
export function useFoldAll(enabled: boolean, setOpen: (open: boolean) => void) {
  useEffect(() => {
    if (!enabled) return;
    const all = (event: Event) => setOpen((event as CustomEvent<boolean>).detail);
    window.addEventListener(foldEvent, all);
    return () => window.removeEventListener(foldEvent, all);
  }, [enabled, setOpen]);
}

export function isLong(body: string) {
  return body.length > 700 || body.split(/\r?\n/).length > 14;
}

// Collapse closes every fold and disclosure in the thread; expand opens folds and results, not receipts or settings.
export function foldAll(open: boolean, root: HTMLElement | null) {
  window.dispatchEvent(new CustomEvent(foldEvent, { detail: open }));
  root
    ?.querySelectorAll<HTMLDetailsElement>(
      // A result whose heading is hidden stays open; collapsing folds its draft to the preview instead.
      open ? "details.co-artifact, details.co-desk-fold" : "details:not([data-keep-open])",
    )
    .forEach((details) => (details.open = open));
}
