import { useEffect, useState } from "react";
import type { Employee, Snapshot } from "./api";
import { roleName } from "./labels";
import { Personality } from "./Personality";
import { useMemberAccess } from "./MemberAccess";

export function EmployeeRoleSettings({
  employee,
  snapshot,
  busy,
  run,
  onSchedules,
}: {
  employee: Employee;
  snapshot: Snapshot;
  busy: boolean;
  run: (action: string, fields: Record<string, unknown>) => Promise<unknown>;
  onSchedules: () => void;
}) {
  const { canManage } = useMemberAccess();
  const module = snapshot.data.roles.find((role) => role.id === employee.roleId);
  const [saved, setSaved] = useState(employee);
  const [name, setName] = useState(employee.name);
  const [title, setTitle] = useState(employee.roleTitle ?? "");
  const [responsibility, setResponsibility] = useState(employee.responsibility);
  const [measure, setMeasure] = useState(employee.successMeasure ?? "");
  const editable = canManage && employee.state !== "retired";
  const changed =
    name.trim() !== saved.name ||
    responsibility.trim() !== saved.responsibility ||
    title.trim() !== (saved.roleTitle ?? "") ||
    measure.trim() !== (saved.successMeasure ?? "");
  const conflict =
    employee.version > saved.version &&
    (employee.name !== saved.name ||
      employee.responsibility !== saved.responsibility ||
      employee.roleTitle !== saved.roleTitle ||
      employee.successMeasure !== saved.successMeasure);
  function loadSettings(current: Employee) {
    setSaved(current);
    setName(current.name);
    setTitle(current.roleTitle ?? "");
    setResponsibility(current.responsibility);
    setMeasure(current.successMeasure ?? "");
  }
  useEffect(() => {
    if (!changed && employee.version > saved.version) loadSettings(employee);
  }, [changed, employee, saved.version]);
  const department = snapshot.data.departments.find((entry) => entry.id === employee.departmentId);
  const context = snapshot.data.knowledge
    .filter((k) => k.departmentId === employee.departmentId && k.state === "approved")
    .at(-1);
  const brief = snapshot.data.businessProfiles?.find((p) => p.state === "approved");
  const confirmedOn = employee.roleConfirmedAt
    ? new Date(employee.roleConfirmedAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })
    : "";
  const [status, tone] = employee.roleConfirmed
    ? ["Confirmed " + confirmedOn, "ready"]
    : employee.roleConfirmedAt
      ? ["Changed since you confirmed", "waiting"]
      : ["Not confirmed yet", "review"];
  return (
    <section className="co-card co-role-settings">
      <h2>My role</h2>
      <p className="co-muted">
        {roleName(snapshot.data.roles, employee.roleId)} · {department?.name ?? "No department"}
      </p>
      {/* The role as the employee works to it, what informs it, and the owner's confirmation (docs/adr/0197). */}
      <section className="co-my-role" aria-label={employee.name + "'s role"}>
        <header>
          <b>{employee.roleTitle || roleName(snapshot.data.roles, employee.roleId)}</b>
          <span className={"co-state-chip co-state-" + tone}>{status}</span>
        </header>
        <p>{employee.responsibility}</p>
        {employee.successMeasure && (
          <p>
            <small>Success measure</small> {employee.successMeasure}
          </p>
        )}
        <h3>What informs it</h3>
        <ul>
          <li>
            HireZero's {roleName(snapshot.data.roles, employee.roleId)} role
            {module?.summary ? ": " + module.summary : ""}
          </li>
          <li>
            {context
              ? `${department?.name ?? "Department"} context, version ${context.version}, approved`
              : `${department?.name ?? "Department"} context is not approved yet`}
          </li>
          <li>
            {brief
              ? `Your business brief, version ${brief.version}, verified ${new Date(brief.updatedAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}`
              : "No verified business brief yet"}
          </li>
        </ul>
        {editable && !employee.roleConfirmed && (
          <div className="co-actions">
            <button
              className="co-primary"
              disabled={busy || changed}
              title={changed ? "Save or undo your edits first." : undefined}
              onClick={() => void run("employee.role-confirm", { id: employee.id, expectedVersion: employee.version })}
            >
              Confirm role
            </button>
            <span className="co-muted">
              {employee.name} works to this role. Confirming says you agree with it as written.
            </span>
          </div>
        )}
      </section>
      <h3 className="co-my-role-edit">Edit the role</h3>
      <form
        className="co-form"
        onSubmit={async (event) => {
          event.preventDefault();
          if (!editable || busy || !changed || conflict || !name.trim() || !responsibility.trim()) return;
          const result = (await run("employee.role-settings", {
            id: employee.id,
            expectedVersion: Math.max(employee.version, saved.version),
            name: name.trim(),
            roleTitle: title.trim(),
            responsibility: responsibility.trim(),
            successMeasure: measure.trim(),
          })) as Employee | undefined;
          if (result) loadSettings(result);
        }}
      >
        <label>
          Name
          <input
            required
            maxLength={100}
            value={name}
            readOnly={!editable}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <label>
          Role title
          <input
            maxLength={100}
            value={title}
            placeholder={roleName(snapshot.data.roles, employee.roleId)}
            readOnly={!editable}
            onChange={(event) => setTitle(event.target.value)}
          />
        </label>
        <label>
          Responsibility
          <textarea
            required
            maxLength={1000}
            value={responsibility}
            readOnly={!editable}
            onChange={(event) => setResponsibility(event.target.value)}
          />
        </label>
        <label>
          Success measure
          <input
            maxLength={300}
            value={measure}
            readOnly={!editable}
            onChange={(event) => setMeasure(event.target.value)}
          />
        </label>
        <p className="co-muted">
          New work uses these settings. Updating them can require reviewing an approved shift again.
        </p>
        {conflict && (
          <p role="status">
            These settings changed while you were editing.{" "}
            <button type="button" onClick={() => loadSettings(employee)}>
              Load latest settings
            </button>
          </p>
        )}
        {editable && (
          <div className="co-actions">
            <button
              className="co-primary"
              disabled={busy || !changed || conflict || !name.trim() || !responsibility.trim()}
            >
              Save role
            </button>
          </div>
        )}
      </form>
      <div className="co-actions">
        <button onClick={onSchedules}>Shift schedule</button>
        {editable && <Personality soul={module?.soul} employee={employee} busy={busy} canManage={editable} run={run} />}
      </div>
    </section>
  );
}
