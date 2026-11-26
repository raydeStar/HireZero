import type { Artifact, Role, Work } from "./api";

export function canRequestRevision(task: Work, role?: Role) {
  return (
    task.kind === "work" &&
    task.state === "awaiting_review" &&
    !task.planId &&
    !task.meetingId &&
    (!task.scheduleRunId || !!role?.shiftSkills?.includes(task.skill)) &&
    !task.resource &&
    !task.dependencies?.length &&
    !!role?.measuredSkills?.includes(task.skill)
  );
}

export function pendingDraft(task: Work, artifacts: Artifact[]) {
  return artifacts.filter((item) => item.taskId === task.id).at(-1);
}

// A chat message that reads as an instruction to change a draft ("Make it ten existing customers and call it an intro
// call"), not a question or a new request. Only phrasing decides this; no model call is made.
const revisionLead =
  /^(?:(?:please|ok(?:ay)?|actually|now|and|also|then|can you|could you|would you|let'?s)[,\s]+)*(?:make|change|call|rename|shorten|lengthen|tighten|use|replace|swap|drop|remove|cut|add|turn|switch|rewrite|reword|tweak|target|focus|aim|say|mention|keep|move|limit|reduce|increase|instead)\b/i;
export function looksLikeRevision(text: string) {
  const line = text.trim();
  return line.length > 0 && line.length <= 4000 && (revisionLead.test(line) || /\binstead of\b/i.test(line));
}

export type RevisionCandidate = { task: Work; artifact: Artifact };

// Which proposal a revision message is about: the one open beside the chat, or the only one waiting. Otherwise the
// owner chooses; the app never guesses between two drafts.
export function revisionTarget(
  candidates: RevisionCandidate[],
  openTaskId?: string,
): { clear: RevisionCandidate } | { choices: RevisionCandidate[] } | undefined {
  const open = candidates.find(({ task }) => task.id === openTaskId);
  if (open) return { clear: open };
  if (candidates.length === 1) return { clear: candidates[0]! };
  return candidates.length ? { choices: candidates } : undefined;
}

export type DiffLine = { kind: "same" | "added" | "removed"; text: string };

// A line diff (longest common subsequence) between the original and revised draft. Drafts are bounded at 12,000
// characters by the revision command, so the table stays small.
export function lineDiff(before: string, after: string): DiffLine[] {
  const a = before.replace(/\r\n/g, "\n").split("\n"),
    b = after.replace(/\r\n/g, "\n").split("\n");
  const table = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      table[i]![j] = a[i] === b[j] ? table[i + 1]![j + 1]! + 1 : Math.max(table[i + 1]![j]!, table[i]![j + 1]!);
  const lines: DiffLine[] = [];
  let i = 0,
    j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      lines.push({ kind: "same", text: a[i]! });
      i++;
      j++;
    } else if (i < a.length && (j >= b.length || table[i + 1]![j]! >= table[i]![j + 1]!)) {
      lines.push({ kind: "removed", text: a[i++]! });
    } else lines.push({ kind: "added", text: b[j++]! });
  }
  return lines;
}
