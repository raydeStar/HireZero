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
