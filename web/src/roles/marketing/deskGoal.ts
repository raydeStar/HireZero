import type { Employee, Snapshot } from "../../company/api";
import { valuesOf } from "../../company/contextDraft";

// The approved goal ladder's goal (docs/adr/0170-goal-ladder-and-weekly-numbers.md), which lives in the Marketing
// department's approved context. The desk shows it under the weekly numbers; a draft or a missing goal shows nothing.
export function ladderGoal(snapshot: Snapshot, employee: Employee): string | undefined {
  const d = snapshot.data;
  const department = d.departments.find((x) => x.id === employee.departmentId);
  const approved = d.knowledge.find((k) => k.id === department?.knowledge && k.state === "approved");
  return valuesOf(approved).goal?.trim() || undefined;
}
