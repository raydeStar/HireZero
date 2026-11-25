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
  return (
    <section className="co-card co-role-settings">
      <h2>Role settings</h2>
      <p className="co-muted">
        {roleName(snapshot.data.roles, employee.roleId)} ·{" "}
        {snapshot.data.departments.find((department) => department.id === employee.departmentId)?.name ??
          "No department"}
      </p>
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
              Save role settings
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
