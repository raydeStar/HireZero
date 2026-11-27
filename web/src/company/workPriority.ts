export type PriorityGroup = "next" | "review";
export type WorkFilter = PriorityGroup | "progress" | "done" | "declined";
export type WorkPriority = Partial<Record<PriorityGroup, string[]>>;
export type PriorityItem = { id: string; employeeId?: string };

export function readWorkFilter(value: string | null): WorkFilter | undefined {
  return value === "review" || value === "next" || value === "progress" || value === "done" || value === "declined"
    ? value
    : undefined;
}

// Saved positions win, followed by arrivals in the order provided by the workspace.
export function priorityItems<T extends PriorityItem>(items: T[], order: string[] = []): T[] {
  const remaining = new Map(items.map((item) => [item.id, item]));
  const result: T[] = [];
  for (const id of order) {
    const item = remaining.get(id);
    if (item) result.push(item);
    remaining.delete(id);
  }
  return result.concat([...remaining.values()]);
}

export function movePriority(
  items: PriorityItem[],
  order: string[] | undefined,
  scope: string | undefined,
  from: string,
  to: string,
): string[] | undefined {
  const all = priorityItems(items, order);
  const visible = (item: PriorityItem) => !scope || item.employeeId === scope;
  const own = all.filter(visible);
  const start = own.findIndex((item) => item.id === from);
  const end = own.findIndex((item) => item.id === to);
  if (start < 0 || end < 0 || start === end) return undefined;
  own.splice(end, 0, ...own.splice(start, 1));
  let index = 0;
  return all.map((item) => (visible(item) ? own[index++]!.id : item.id));
}
