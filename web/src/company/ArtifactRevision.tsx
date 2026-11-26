import { useEffect, useRef, useState, type ReactNode } from "react";
import { company, memberStorage } from "../lib/api";
import type { Artifact, Snapshot, Work } from "./api";
import { defaultAllowance } from "./allowance";
import "./artifact-revision.css";
import { lineDiff } from "./workRevision";

export function ArtifactRevision({
  artifact,
  canRevise,
  busy,
  run,
  onCreated,
  suggestedFeedback,
  label,
  inline = false,
  capabilities,
}: {
  artifact: Artifact;
  canRevise: boolean;
  busy: boolean;
  run: (action: string, fields: Record<string, unknown>) => Promise<unknown>;
  onCreated?: (task: Work) => void;
  suggestedFeedback?: string;
  label?: string;
  inline?: boolean;
  // When given, a saved revision request also prepares its run for review, so the owner only reviews and authorizes.
  capabilities?: Snapshot["capabilities"];
}) {
  const key = `hirezero-artifact-feedback-v1:${company() || "local-company"}:${artifact.id}:${artifact.version}`;
  const [open, setOpen] = useState(false);
  const [feedback, setFeedback] = useState(() => {
    try {
      return memberStorage.getItem(key) ?? artifact.reviewFeedback ?? "";
    } catch {
      return artifact.reviewFeedback ?? "";
    }
  });
  const lock = useRef(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open && !inline) {
      input.current?.focus();
      input.current?.scrollIntoView({ block: "nearest" });
    } else if (wasOpen.current) trigger.current?.focus();
    wasOpen.current = open;
  }, [open, inline]);
  function change(value: string) {
    setFeedback(value);
    try {
      memberStorage.setItem(key, value);
    } catch {
      /* The draft still works in memory. */
    }
  }
  async function save() {
    if (busy || lock.current || !feedback.trim()) return;
    lock.current = true;
    try {
      const result = (await run(canRevise ? "artifact.revise" : "artifact.review", {
        id: artifact.id,
        expectedVersion: artifact.version,
        digest: artifact.digest,
        decision: "changes",
        body: feedback.trim(),
      })) as Work | undefined;
      if (result?.id) {
        try {
          memberStorage.removeItem(key);
        } catch {
          /* Retaining a local draft is harmless. */
        }
        setOpen(false);
        if (canRevise && capabilities) await prepareRevisionRun(run, result, capabilities);
        if (canRevise) onCreated?.(result);
      }
    } finally {
      lock.current = false;
    }
  }
  return open || inline ? (
    <form
      className="co-revision-feedback"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <label>
        What should change?
        <textarea
          ref={input}
          className={inline ? "co-task-feedback-input" : undefined}
          required
          maxLength={4000}
          rows={inline ? 2 : 4}
          value={feedback}
          onChange={(event) => change(event.target.value)}
          placeholder="Tell them what to change, for example: make it ten existing customers and call it an intro call."
        />
      </label>
      {suggestedFeedback && !feedback.trim() && (
        <button type="button" disabled={busy} onClick={() => change(suggestedFeedback)}>
          Use draft check findings
        </button>
      )}
      <p className="co-muted">
        {canRevise
          ? inline
            ? "This draft is kept. The new version runs only after you authorize it."
            : "We save your notes and set up a new version. You confirm it before it runs, and this draft stays in your history."
          : "Saves your feedback with this result for review."}
      </p>
      <div className="co-actions">
        <button type="submit" disabled={busy || !feedback.trim()}>
          {canRevise ? "Create revision request" : "Save requested changes"}
        </button>
        {!inline && (
          <button type="button" disabled={busy} onClick={() => setOpen(false)}>
            Keep draft and close
          </button>
        )}
      </div>
    </form>
  ) : (
    <button ref={trigger} type="button" disabled={busy} onClick={() => setOpen(true)}>
      {feedback.trim() ? "Continue requested changes" : (label ?? "Ask for changes")}
    </button>
  );
}

// Prepares (never authorizes) the run of a new revision with the default limit and the source's model, as the
// Prepare button would. Nothing is sent or spent until the owner authorizes it. A failure leaves the button in place.
export async function prepareRevisionRun(
  run: (action: string, fields: Record<string, unknown>) => Promise<unknown>,
  revision: Work,
  capabilities: Snapshot["capabilities"],
) {
  if (!capabilities.measuredOneJob) return;
  const route = revision.requestedModelRoute ?? "";
  const cents =
    (capabilities.modelChoices?.find((option) => option.route === route)?.allowanceUnit ??
      capabilities.allowanceUnit) === "usd-cents";
  await run("measured.prepare", {
    id: revision.id,
    expectedVersion: revision.version,
    creditAllowance: Number(defaultAllowance(cents)),
    modelRoute: route,
  });
}

// What a revision changed, line by line, with unchanged runs folded so the edits stand out.
export function RevisionDiff({ before, after }: { before: string; after: string }) {
  const lines = lineDiff(before, after);
  if (!lines.some((line) => line.kind !== "same"))
    return <p className="co-muted">The revised draft is the same as the original.</p>;
  const near = (index: number) => lines.slice(Math.max(0, index - 1), index + 2).some((line) => line.kind !== "same");
  const shown: ReactNode[] = [];
  let folded = 0;
  lines.forEach((line, index) => {
    if (line.kind === "same" && !near(index)) {
      folded++;
      return;
    }
    if (folded)
      shown.push(
        <p key={"gap" + index} className="gap">
          ⋯ {folded} unchanged line{folded === 1 ? "" : "s"}
        </p>,
      );
    folded = 0;
    shown.push(
      <p key={index} className={line.kind}>
        <span className="co-hidden-label">
          {line.kind === "added" ? "Added: " : line.kind === "removed" ? "Removed: " : ""}
        </span>
        {line.text || " "}
      </p>,
    );
  });
  if (folded)
    shown.push(
      <p key="gap-end" className="gap">
        ⋯ {folded} unchanged line{folded === 1 ? "" : "s"}
      </p>,
    );
  return (
    <div className="co-revision-diff" role="group" aria-label="What changed">
      {shown}
    </div>
  );
}
