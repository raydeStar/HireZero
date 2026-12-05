import { useState } from "react";
import { BarChart3, Check } from "lucide-react";
import type { StatsProposal } from "./api";

// A Stats change the employee suggested in its reply (docs/adr/0201). Nothing changes until someone who can work
// applies it; Apply makes every listed change in one save, to the page as it is then.
export function StatsCard({
  proposal,
  canWork,
  busy,
  run,
  onOpenStats,
}: {
  proposal: StatsProposal;
  canWork: boolean;
  busy: boolean;
  run: (action: string, fields: Record<string, unknown>) => Promise<unknown>;
  onOpenStats?: () => void;
}) {
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);
  if (proposal.state === "dismissed" || proposal.state === "replaced") return null;
  const decide = async (action: "stats.apply" | "stats.dismiss") => {
    setWorking(true);
    setError("");
    try {
      await run(action, { id: proposal.id, expectedVersion: proposal.version });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setWorking(false);
    }
  };
  if (proposal.state === "applied")
    return (
      <p className="co-stats-applied">
        <Check size={14} aria-hidden="true" /> Stats updated: {proposal.changes.map((c) => c.text).join("; ")}.
        {onOpenStats && (
          <button className="co-link" onClick={onOpenStats}>
            Open Stats
          </button>
        )}
      </p>
    );
  return (
    <section className="co-stats-card" aria-label="Suggested Stats change">
      <header>
        <BarChart3 size={16} aria-hidden="true" />
        <strong>Suggested change to Stats</strong>
      </header>
      <ul>
        {proposal.changes.map((change, i) => (
          <li key={i}>{change.text}</li>
        ))}
      </ul>
      {error && (
        <p className="co-error" role="alert">
          {error}
        </p>
      )}
      {canWork ? (
        <div className="co-stats-actions">
          <button className="co-primary" disabled={busy || working} onClick={() => void decide("stats.apply")}>
            Apply
          </button>
          <button disabled={busy || working} onClick={() => void decide("stats.dismiss")}>
            Not now
          </button>
          {onOpenStats && (
            <button className="co-link" onClick={onOpenStats}>
              Open Stats
            </button>
          )}
        </div>
      ) : (
        <p className="co-muted">An approver or owner can apply this.</p>
      )}
    </section>
  );
}
