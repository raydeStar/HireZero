import type { ReactNode } from "react";
import { roleIdentity } from "../roles/company";
import { avatarStyle, initials } from "./avatar";

// An employee's face in the interface (docs/adr/0197): their role's glyph on their role's color, or their initials on a
// color from their name when the role declares no identity.
export function EmployeeAvatar({
  name,
  roleId,
  className,
  children,
}: {
  name: string;
  roleId?: string;
  className?: string;
  children?: ReactNode;
}) {
  const identity = roleIdentity(roleId);
  return (
    <span
      className={"co-avatar" + (identity ? " co-avatar-role" : "") + (className ? " " + className : "")}
      aria-hidden="true"
      style={identity ? avatarStyle("", identity.hue) : avatarStyle(name)}
    >
      {identity ? <identity.Glyph size={16} strokeWidth={1.9} /> : initials(name)}
      {children}
    </span>
  );
}
