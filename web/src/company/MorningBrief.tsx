import { ChevronDown, ChevronUp } from "lucide-react";
import type { Employee, Event, SealedPlan, Snapshot, Work } from "./api";
import { latestStep, taskStateNote } from "./TaskStateNote";
import { PlanCard } from "./PlanCard";
import { RoleArt } from "./RoleArt";
import { workGroups, workState, workTitle, type Need } from "./Cockpit";
import { EmployeeAvatar } from "./EmployeeAvatar";
import { shortId } from "./labels";
import { ago, useNow } from "./time";
import { useWorkspacePreference } from "./workspacePreferences";

const day = 24 * 60 * 60_000;

function greeting(now: number) {
  const hour = new Date(now).getHours();
  return hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

// The latest weekly number per measure across the team, with the week before for comparison.
export function scorecard(snapshot: Snapshot) {
  const live = new Set(snapshot.data.employees.filter((e) => e.state !== "retired").map((e) => e.id));
  const byMeasure = new Map<string, { name: string; week: string; value: number; previous?: number }>();
  const readings = (snapshot.data.readings ?? [])
    .filter((reading) => live.has(reading.employeeId))
    .sort((a, b) => a.week.localeCompare(b.week));
  for (const reading of readings)
    for (const item of reading.values) {
      const key = item.name.toLowerCase();
      const known = byMeasure.get(key);
      byMeasure.set(key, {
        name: item.name,
        week: reading.week,
        value: item.value,
        previous: known && known.week !== reading.week ? known.value : known?.previous,
      });
    }
  return [...byMeasure.values()];
}

// What finished or was decided in the last day: results and decisions, not the queue again.
type Finished =
  | { id: string; title: string; outcome: string; at: string; task: Work; plan?: undefined }
  | { id: string; title: string; outcome: string; at: string; plan: SealedPlan; task?: undefined };

const planOutcomes: Record<string, string> = {
  completed: "Plan done",
  stopped: "Plan stopped",
  failed: "Plan stopped",
  declined: "Plan declined",
  checked: "Plan checked",
};

// What finished or was decided in the last day: results and decisions, not the queue again. Plans count too.
export function doneSince(snapshot: Snapshot, now: number): Finished[] {
  const times = snapshot.data.taskTimes ?? {};
  const recent = (at?: string | null): at is string => !!at && now - Date.parse(at) < day;
  const tasks = snapshot.data.tasks
    .filter((t) => (t.kind ?? "work") === "work" && ["completed", "cancelled", "canceled"].includes(t.state))
    .map((t) => ({
      id: t.id,
      title: workTitle(snapshot, t),
      outcome: t.state === "completed" ? "Done" : "Declined",
      at: times[t.id]?.updated ?? "",
      task: t,
    }));
  const plans = (snapshot.data.sealedPlans ?? [])
    .filter((p) => p.state in planOutcomes)
    .map((p) => ({ id: p.id, title: p.title, outcome: planOutcomes[p.state]!, at: p.finishedAt ?? "", plan: p }));
  return [...tasks, ...plans].filter((item) => recent(item.at)).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

// The morning desk (docs/adr/0197, step 3): the employee speaks first. A greeting and one summary line, a hero card
// for the decision that matters most, the company scorecard and what was done since yesterday. The conversation
// stays below it; the brief folds away and stays folded in this browser.
export function MorningBrief({
  snapshot,
  events,
  needs,
  needsError,
  needsLoading,
  onRetryNeeds,
  onNewOutcome,
  run,
  acting = false,
  lead,
  onOpenNeed,
  onOpenWork,
  onOpenPlan,
  onAsk,
  onDashboard,
}: {
  snapshot: Snapshot;
  events: Event[];
  needs: Need[];
  needsError?: string;
  needsLoading?: boolean;
  onRetryNeeds?: () => void;
  onNewOutcome?: () => void;
  run?: (action: string, fields: Record<string, unknown>) => Promise<unknown>;
  acting?: boolean;
  lead: Employee;
  onOpenNeed: (need: Need) => void;
  onOpenWork: (task: Work) => void;
  onOpenPlan?: (plan: SealedPlan) => void;
  onAsk: (employee: Employee) => void;
  onDashboard: () => void;
}) {
  const now = useNow(60_000);
  const [folded, setFolded] = useWorkspacePreference("morning-brief-folded", false);
  const d = snapshot.data;
  const hero = needs[0];
  // A plan waiting for its yes, or running after it, is the hero itself (docs/adr/0194): approve or watch it here.
  const plans = d.sealedPlans ?? [];
  const heroPlan =
    hero?.kind === "sealed-plan"
      ? plans.find((p) => p.id === hero.targetId)
      : !hero
        ? plans.filter((p) => p.state === "running").at(-1)
        : undefined;
  const heroEmployee = d.employees.find((e) => e.id === hero?.employeeId) ?? lead;
  const heroTask = hero?.taskId ? d.tasks.find((t) => t.id === hero.taskId) : undefined;
  const busy = d.tasks.filter((t) => (workGroups.progress as readonly string[]).includes(workState(snapshot, t)));
  const working = busy.length;
  // Without a decision waiting, the hero shows what went wrong in the last day, else what is running now.
  const times = d.taskTimes ?? {};
  const recent = (t: Work) => now - (Date.parse(times[t.id]?.updated ?? "") || 0) < day;
  const trouble = hero
    ? undefined
    : d.tasks
        .filter((t) => (t.kind ?? "work") === "work" && ["unknown", "failed"].includes(t.state) && recent(t))
        .at(-1);
  const running = hero || trouble ? undefined : busy.at(-1);
  const focus = trouble ?? running;
  const focusNote = focus && taskStateNote(snapshot, focus, events);
  const focusEmployee = focus && d.employees.find((e) => e.id === focus.employeeId);
  const noGoal = !lead.successMeasure && !d.business?.goal;
  const done = doneSince(snapshot, now);
  const numbers = scorecard(snapshot).slice(0, 4);
  const summary = [
    needsError
      ? "Decisions could not load"
      : needsLoading && !needs.length
        ? "Checking what needs you…"
        : needs.length
          ? count(needs.length, "decision waits for you", "decisions wait for you")
          : "Nothing waits for you",
    working ? count(working, "task in progress", "tasks in progress") : "",
    done.length ? count(done.length, "done since yesterday", "done since yesterday") : "",
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <section className={"co-morning" + (folded ? " co-morning-folded" : "")} aria-label="Today">
      <header className="co-morning-head">
        <div>
          <h2>{greeting(now)}.</h2>
          <p>
            {summary.endsWith("…") ? summary : summary + "."}
            {needsError && onRetryNeeds && (
              <>
                {" "}
                <button className="co-link" onClick={onRetryNeeds}>
                  Try again
                </button>
              </>
            )}
          </p>
        </div>
        <button
          className="co-ghost"
          aria-expanded={!folded}
          onClick={() => setFolded(!folded)}
          title={folded ? "Show today’s brief" : "Hide today’s brief"}
        >
          {folded ? <ChevronDown size={15} aria-hidden="true" /> : <ChevronUp size={15} aria-hidden="true" />}
          <span className="co-toolbar-text">{folded ? "Show" : "Hide"}</span>
        </button>
      </header>
      {!folded && (
        <div className="co-morning-body">
          {heroPlan && run ? (
            <PlanCard key={heroPlan.id} hero snapshot={snapshot} plan={heroPlan} busy={acting} run={run} />
          ) : hero ? (
            <article className="co-hero" aria-label="Most important now">
              <RoleArt roleId={heroEmployee.roleId} className="co-hero-art" />
              <div className="co-hero-who">
                <EmployeeAvatar name={heroEmployee.name} roleId={heroEmployee.roleId} />
                <span>
                  {heroEmployee.name}
                  {heroTask && shortId(heroTask) && <span className="co-short-id">{shortId(heroTask)}</span>}
                </span>
              </div>
              <h3>{hero.title}</h3>
              <p>{hero.detail}</p>
              <div className="co-actions">
                <button className="co-primary" onClick={() => onOpenNeed(hero)}>
                  Review
                </button>
                <button onClick={() => onAsk(heroEmployee)}>Ask {heroEmployee.name}</button>
              </div>
            </article>
          ) : focus && focusNote ? (
            <article
              className={"co-hero co-hero-quiet co-hero-" + focusNote.tone}
              aria-label={trouble ? "Needs a look" : "Working now"}
            >
              <div className="co-hero-who">
                <EmployeeAvatar name={focusEmployee?.name ?? "Former employee"} roleId={focusEmployee?.roleId} />
                <span>
                  {focusEmployee?.name ?? "Former employee"}
                  {shortId(focus) && <span className="co-short-id">{shortId(focus)}</span>}
                  <span className={"co-state-chip co-state-" + (trouble ? "stopped" : "progress")}>
                    {focusNote.title}
                  </span>
                </span>
              </div>
              <h3>{workTitle(snapshot, focus)}</h3>
              <p>{running ? (latestStep(snapshot, focus, events)?.text ?? focusNote.detail) : focusNote.detail}</p>
              {trouble && <p className="co-state-next">{focusNote.next}</p>}
              <div className="co-actions">
                <button className="co-primary" onClick={() => onOpenWork(focus)}>
                  {trouble ? "See what happened" : "Watch"}
                </button>
                {focusEmployee && <button onClick={() => onAsk(focusEmployee)}>Ask {focusEmployee.name}</button>}
              </div>
            </article>
          ) : (
            <article className="co-hero co-hero-quiet" aria-label="Most important now">
              <div className="co-hero-who">
                <EmployeeAvatar name={heroEmployee.name} roleId={heroEmployee.roleId} />
                <span>{heroEmployee.name}</span>
              </div>
              <h3>{noGoal ? `Give ${heroEmployee.name} a goal` : "Nothing needs your decision right now."}</h3>
              <p>
                {noGoal
                  ? `Set a goal or add your website, and ${heroEmployee.name} will say what to look at first.`
                  : `Ask ${heroEmployee.name} for something, or start a shift.`}
              </p>
              <div className="co-actions">
                {noGoal && onNewOutcome && (
                  <button className="co-primary" onClick={onNewOutcome}>
                    Set a goal
                  </button>
                )}
                <button onClick={() => onAsk(heroEmployee)}>Ask {heroEmployee.name}</button>
              </div>
            </article>
          )}
          <div className="co-morning-side">
            <section className="co-morning-panel" aria-label="Scorecard">
              <h3>
                Scorecard
                <button className="co-link" onClick={onDashboard}>
                  Dashboard
                </button>
              </h3>
              {numbers.length ? (
                <ul className="co-scorecard">
                  {numbers.map((item) => {
                    const change = item.previous === undefined ? undefined : item.value - item.previous;
                    return (
                      <li key={item.name}>
                        <small>{item.name}</small>
                        <b>{item.value.toLocaleString()}</b>
                        {change !== undefined && change !== 0 && (
                          <span className={change > 0 ? "co-up" : "co-down"}>
                            {change > 0 ? "▲" : "▼"} {Math.abs(change).toLocaleString()} vs last week
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="co-muted">No weekly numbers recorded yet.</p>
              )}
            </section>
            <section className="co-morning-panel" aria-label="Done since yesterday">
              <h3>Done since yesterday</h3>
              {done.length ? (
                <ul className="co-done-list">
                  {done.slice(0, 4).map((item) => (
                    <li key={item.id}>
                      <button onClick={() => (item.task ? onOpenWork(item.task) : onOpenPlan?.(item.plan))}>
                        <span>{item.title}</span>
                        <small>
                          {item.outcome} · {ago(item.at, now)}
                        </small>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="co-muted">Nothing finished in the last day.</p>
              )}
            </section>
          </div>
        </div>
      )}
    </section>
  );
}
