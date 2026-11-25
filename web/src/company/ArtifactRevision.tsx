import { useEffect, useRef, useState } from "react";
import { company, memberStorage } from "../lib/api";
import type { Artifact, Work } from "./api";
import "./artifact-revision.css";

export function ArtifactRevision({
  artifact,
  canRevise,
  busy,
  run,
  onCreated,
  suggestedFeedback,
  label,
  inline = false,
}: {
  artifact: Artifact;
  canRevise: boolean;
  busy: boolean;
  run: (action: string, fields: Record<string, unknown>) => Promise<unknown>;
  onCreated?: (task: Work) => void;
  suggestedFeedback?: string;
  label?: string;
  inline?: boolean;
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
          rows={4}
          value={feedback}
          onChange={(event) => change(event.target.value)}
          placeholder="Make the opening shorter, use a warmer tone, and keep the service details unchanged."
        />
      </label>
      {suggestedFeedback && !feedback.trim() && (
        <button type="button" disabled={busy} onClick={() => change(suggestedFeedback)}>
          Use draft check findings
        </button>
      )}
      <p className="co-muted">
        {canRevise
          ? "We save your notes and set up a new version. You confirm it before it runs, and this draft stays in your history."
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
